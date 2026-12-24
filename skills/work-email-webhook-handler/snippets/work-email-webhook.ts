// Synchronous work-email service for the Enrich Layer v3 REST API.
//
// v3 has no async work-email endpoint and no callback_url, so there is nothing for a webhook to
// receive: the answer either has the email or it does not. This module:
//   - canonicalizes profile URLs (scheme/host/country subdomain, case, query, hash and trailing
//     slash variants all collapse to one key) and keeps one record per canonical URL,
//   - returns a stored "found" record without any call, and reuses "unconfirmed" / "not_found"
//     records for 24h, so a retry never pays twice,
//   - shares one in-flight lookup between concurrent calls for the same profile,
//   - looks up GET /v3/person?profile=<url>&workEmail=include (1 base + 1 per work email returned;
//     +9 when fetched live; 404 free) and reads contactInformation.emails[] with type "work",
//   - falls back to GET /v3/email/prospect with the full name + employer domain (1 credit, 0 when
//     the person is not found) and keeps every candidate with its validity: only "valid" is
//     confirmed ("found"); "catchall" and other verdicts are stored as "unconfirmed",
//   - resolves the employer domain for free with GET /v3/company/logo when none is supplied,
//   - sums the charged credits from the X-EnrichLayer-Credit-Cost header (errors are free) and
//     keeps every X-Request-Id, and retries 429 (3 attempts) and 5xx (2 attempts).
//
// Zero dependencies. Runs on Node 22.18+ (runs .ts directly; Node 26 also accepts --strip-types);
// importing it has no side effects. Requires ENRICHLAYER_API_KEY (or ENRICH_LAYER_API_KEY).
// Swap InMemoryWorkEmailStore for Redis or your DB in multi-instance deployments.

import { pathToFileURL } from "node:url";

const API_BASE = "https://api.enrichlayer.com";
const MAX_ATTEMPTS_429 = 3;
const MAX_ATTEMPTS_5XX = 2;
const PROSPECT_LIMIT = 3;
const UNRESOLVED_TTL_MS = 24 * 3600 * 1000; // reuse "unconfirmed" / "not_found" for a day

export type WorkEmailStatus = "found" | "unconfirmed" | "not_found";

export interface WorkEmailCandidate {
  email: string;
  validity: string | null; // "valid", "catchall", "invalid", ... Only "valid" is confirmed deliverable.
  isDomainCatchall: boolean | null;
  validatedAt: string | null;
}

export interface WorkEmailJob {
  profileUrl: string; // canonical profile URL (the store key)
  status: WorkEmailStatus;
  email: string | null; // set for "found", and for "unconfirmed" as the best unconfirmed candidate
  source: "profile" | "enrichlayer_work_contact_find" | null;
  validity: string | null;
  isDomainCatchall: boolean | null;
  validatedAt: string | null;
  candidates: WorkEmailCandidate[]; // every address seen, with its verdict
  fullName: string | null;
  company: { name: string | null; url: string | null; domain: string | null } | null; // current employer
  reason: string | null; // why nothing was found, e.g. "profile not found", "no employer domain"
  profileUpdatedAt: string | null; // meta.updatedAt of the person profile
  creditCost: number; // sum of X-EnrichLayer-Credit-Cost for this person's calls
  requestIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkEmailJobStore {
  get(profileUrl: string): WorkEmailJob | undefined;
  set(job: WorkEmailJob): void;
  list(): WorkEmailJob[];
}

export class InMemoryWorkEmailStore implements WorkEmailJobStore {
  private byProfileUrl = new Map<string, WorkEmailJob>();

  get(profileUrl: string): WorkEmailJob | undefined {
    return this.byProfileUrl.get(profileUrl);
  }

  set(job: WorkEmailJob): void {
    this.byProfileUrl.set(job.profileUrl, job);
  }

  list(): WorkEmailJob[] {
    return [...this.byProfileUrl.values()];
  }
}

export const defaultWorkEmailStore = new InMemoryWorkEmailStore();

// Missing credentials are a deployment bug: always thrown, never downgraded to a soft failure.
export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export class WorkEmailRequestError extends Error {
  status: number;
  cachedProfileAgeSeconds: number | null; // set on 409: repeat with maxAgeSeconds >= this to accept the stored copy
  constructor(status: number, message: string, cachedProfileAgeSeconds: number | null = null) {
    super(message);
    this.name = "WorkEmailRequestError";
    this.status = status;
    this.cachedProfileAgeSeconds = cachedProfileAgeSeconds;
  }
}

// Canonical LinkedIn profile URL: "http://uk.LinkedIn.com/in/Example-Founder/?trk=x#a" ->
// "https://www.linkedin.com/in/example-founder". Non-/in/ URLs keep their path, minus query/hash.
export function normalizeProfileUrl(profileUrl: string): string {
  const raw = profileUrl.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, "");
  const slug = path.match(/^\/in\/([^/]+)$/i)?.[1];
  if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && slug) {
    return `https://www.linkedin.com/in/${decodeURIComponent(slug).toLowerCase()}`;
  }
  url.hostname = host;
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

// "https://uk.linkedin.com/company/Acme/?x" -> "linkedin.com/company/acme"
function companyKey(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.trim().toLowerCase().match(/linkedin\.com\/company\/([^/?#]+)/);
  return m?.[1] ? `linkedin.com/company/${m[1]}` : null;
}

function hostOf(value?: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export interface RequestWorkEmailOptions {
  profileUrl: string;
  companyDomain?: string; // current employer's domain (e.g. from the CRM) for the fallback
  store?: WorkEmailJobStore;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  maxAgeSeconds?: number; // oldest stored profile accepted; a small value forces a live fetch (+9, slow)
  refresh?: boolean; // ignore a stored record and look up again (paid)
}

export interface RequestWorkEmailResult {
  job: WorkEmailJob;
  deduplicated: boolean; // true when no new lookup was made for this call
}

// In-flight lookups per store, keyed by canonical profile URL: concurrent calls for the same
// profile share one lookup. WeakMap keeps independent stores isolated.
const inFlightByStore = new WeakMap<WorkEmailJobStore, Map<string, Promise<RequestWorkEmailResult>>>();

function isReusable(job: WorkEmailJob | undefined, now: number): job is WorkEmailJob {
  if (!job) return false;
  if (job.status === "found") return true;
  return now - job.updatedAt < UNRESOLVED_TTL_MS;
}

export async function requestWorkEmail(options: RequestWorkEmailOptions): Promise<RequestWorkEmailResult> {
  const apiKey = (options.apiKey ?? process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY)?.trim();
  if (!apiKey) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  const store = options.store ?? defaultWorkEmailStore;
  const profileUrl = normalizeProfileUrl(options.profileUrl);

  const existing = store.get(profileUrl);
  if (!options.refresh && isReusable(existing, Date.now())) return { job: existing, deduplicated: true };

  let inFlight = inFlightByStore.get(store);
  if (!inFlight) {
    inFlight = new Map();
    inFlightByStore.set(store, inFlight);
  }
  const pending = inFlight.get(profileUrl);
  if (pending) return pending.then((result) => ({ job: result.job, deduplicated: true }));

  const inFlightMap = inFlight;
  const request = lookUp(profileUrl, options, store, apiKey).finally(() => {
    inFlightMap.delete(profileUrl);
  });
  inFlightMap.set(profileUrl, request);
  return request;
}

interface Meter { creditCost: number; requestIds: string[] }

async function callApi<T>(
  path: string,
  params: Record<string, string>,
  apiKey: string,
  fetchImpl: typeof fetch,
  meter: Meter,
): Promise<T | null> {
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  let rateLimited = 0;
  let serverErrors = 0;
  for (;;) {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(300_000) });
    const requestId = res.headers.get("X-Request-Id");
    if (requestId) meter.requestIds.push(requestId);
    if (res.ok) {
      const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
      meter.creditCost += Number.isFinite(n) && n > 0 ? n : 0;
      return (await res.json()) as T;
    }
    if (res.status === 404) return null; // free
    if (res.status === 429 && ++rateLimited < MAX_ATTEMPTS_429) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (rateLimited - 1)));
      continue;
    }
    if (res.status >= 500 && ++serverErrors < MAX_ATTEMPTS_5XX) {
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    if (res.status === 409) {
      const body = (await res.json().catch(() => null)) as { cachedProfileAgeSeconds?: number } | null;
      const age = typeof body?.cachedProfileAgeSeconds === "number" ? body.cachedProfileAgeSeconds : null;
      throw new WorkEmailRequestError(409, `${path} -> HTTP 409 (stored copy is ${age ?? "?"}s old)`, age);
    }
    const hint = res.status === 401 || res.status === 403 ? " (check API key, plan, and credits)" : "";
    throw new WorkEmailRequestError(res.status, `${path} -> HTTP ${res.status}${hint}`);
  }
}

interface PersonProfile {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
  experience?: { endDate?: string | null; company?: { name?: string | null; url?: string | null; websiteUrl?: string | null } | null }[] | null;
  contactInformation?: {
    emails?: { email?: string; type?: string | null; isDomainCatchall?: boolean | null; validatedAt?: string | null }[] | null;
  } | null;
  meta?: { updatedAt?: string | null } | null;
}

interface LogoHit { domain?: { resolved?: string | null } | null; linkedinUrl?: string | null }

interface ProspectAnswer {
  name?: string | null;
  emails?: { email?: string; validity?: string | null; isDomainCatchall?: boolean | null; validatedAt?: string | null }[] | null;
}

async function lookUp(
  profileUrl: string,
  options: RequestWorkEmailOptions,
  store: WorkEmailJobStore,
  apiKey: string,
): Promise<RequestWorkEmailResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const meter: Meter = { creditCost: 0, requestIds: [] };
  const now = Date.now();
  const previous = store.get(profileUrl);
  const job: WorkEmailJob = {
    profileUrl, status: "not_found", email: null, source: null, validity: null, isDomainCatchall: null,
    validatedAt: null, candidates: [], fullName: null, company: null, reason: null, profileUpdatedAt: null,
    creditCost: 0, requestIds: [], createdAt: previous?.createdAt ?? now, updatedAt: now,
  };
  const finish = (): RequestWorkEmailResult => {
    job.creditCost = meter.creditCost;
    job.requestIds = meter.requestIds;
    job.updatedAt = Date.now();
    store.set(job);
    return { job, deduplicated: false };
  };

  const params: Record<string, string> = { profile: profileUrl, workEmail: "include" };
  if (options.maxAgeSeconds != null) params.maxAgeSeconds = String(options.maxAgeSeconds);
  const person = await callApi<PersonProfile>("/v3/person", params, apiKey, fetchImpl, meter);
  if (!person) {
    job.reason = "profile not found";
    return finish();
  }
  job.fullName = person.fullName ?? ([person.firstName, person.lastName].filter(Boolean).join(" ") || null);
  job.profileUpdatedAt = person.meta?.updatedAt ?? null;
  const current = (person.experience ?? []).find((e) => !e.endDate && e.company);
  job.company = current?.company
    ? { name: current.company.name ?? null, url: current.company.url ?? null, domain: null }
    : null;

  // 1. Work addresses on the profile (returned only after they passed validation).
  const work = (person.contactInformation?.emails ?? []).filter((e) => e.type === "work" && typeof e.email === "string");
  if (work.length) {
    job.candidates = work.map((e) => ({
      email: e.email ?? "",
      // A passed validation on a catch-all domain does not prove the mailbox exists.
      validity: e.isDomainCatchall === true ? "catchall" : "valid",
      isDomainCatchall: e.isDomainCatchall ?? null,
      validatedAt: e.validatedAt ?? null,
    }));
    pick(job, "profile");
    return finish();
  }

  // 2. Fallback: name + employer domain.
  let domain = options.companyDomain ? hostOf(options.companyDomain) : null;
  if (!domain && job.company?.name) {
    const hits = (await callApi<LogoHit[]>("/v3/company/logo", { q: job.company.name }, apiKey, fetchImpl, meter)) ?? [];
    const wanted = companyKey(job.company.url);
    const matches = hits.filter((h) => wanted !== null && companyKey(h.linkedinUrl) === wanted && hostOf(h.domain?.resolved));
    const domains = [...new Set(matches.map((h) => hostOf(h.domain?.resolved)))];
    if (domains.length === 1) domain = domains[0] ?? null;
    else if (domains.length > 1) job.reason = "ambiguous employer domain";
  }
  if (job.company) job.company.domain = domain;
  if (!domain) {
    job.reason = job.reason ?? (job.company ? "no employer domain" : "no current employer");
    return finish();
  }
  if (!job.fullName) {
    job.reason = "no name on profile";
    return finish();
  }
  const prospect = await callApi<ProspectAnswer>(
    "/v3/email/prospect",
    { full_name: job.fullName, domain, limit: String(PROSPECT_LIMIT) },
    apiKey, fetchImpl, meter,
  );
  job.candidates = (prospect?.emails ?? [])
    .filter((e) => typeof e.email === "string")
    .map((e) => ({ email: e.email ?? "", validity: e.validity ?? null, isDomainCatchall: e.isDomainCatchall ?? null, validatedAt: e.validatedAt ?? null }));
  if (!job.candidates.length) {
    job.reason = "no work email found";
    return finish();
  }
  pick(job, "enrichlayer_work_contact_find");
  return finish();
}

// "found" only for a "valid" candidate; otherwise the best other candidate is kept as "unconfirmed".
function pick(job: WorkEmailJob, source: "profile" | "enrichlayer_work_contact_find"): void {
  const best = job.candidates.find((c) => c.validity === "valid")
    ?? job.candidates.find((c) => c.validity === "catchall")
    ?? job.candidates.find((c) => c.validity !== "invalid" && c.validity !== "malformed");
  if (!best) {
    job.reason = "no deliverable candidate";
    return;
  }
  job.status = best.validity === "valid" ? "found" : "unconfirmed";
  job.email = best.email;
  job.source = source;
  job.validity = best.validity;
  job.isDomainCatchall = best.isDomainCatchall;
  job.validatedAt = best.validatedAt;
}

// Example (Node 22.18+): node work-email-webhook.ts https://www.linkedin.com/in/example-founder [acme.example]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [profileUrl, companyDomain] = process.argv.slice(2);
  if (profileUrl) {
    requestWorkEmail({ profileUrl, companyDomain })
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
