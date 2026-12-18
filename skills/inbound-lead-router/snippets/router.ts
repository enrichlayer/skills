// Inbound lead router backed by the Enrich Layer v3 REST API.
// Usage: node --strip-types router.ts rules.json lead1@acme.example lead2@globex.example
// Runs directly on Node 26 `--strip-types`; importing it has no side effects.
// Requires ENRICHLAYER_API_KEY in the environment (read at call time).
// Cost per unique corporate domain (stored copies): domain -> company URL via GET /v3/company/logo
// (free), firmographics via GET /v3/company (1 credit). Funding is fetched lazily: a second
// GET /v3/company with funding=include&extra=include (1 base + 1 per section that returns data) runs
// only when no earlier rule matched and the first still-undecided rule inspects funding. Domains with
// no company match get GET /v3/email/validate (1 credit) when verifyUnmatched is on. Free and
// disposable emails are classified locally for 0 credits. Charged credits are read from the
// X-EnrichLayer-Credit-Cost header; errors and 404s are free.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API_BASE = "https://api.enrichlayer.com";
export type Conditions = {
  employees_min?: number;
  employees_max?: number;
  industries_any?: string[];
  countries_any?: string[];
  total_funding_min_usd?: number;
  last_round_within_days?: number;
};
export type Rules = {
  default_segment: string;
  segments: { id: string; segment: string; when: Conditions }[];
  owners: Record<string, { mode: "round_robin"; list: string[] } | { mode: "by_country"; map: Record<string, string> }>;
};
type Firmo = {
  name: string | null;
  url: string | null;
  headcount: number | null; // companySize.employeeCount, else companySize.range[0]
  headcountRange: [number | null, number | null] | null; // companySize.range
  industry: string | null; // the industries[] entry with primary: true
  country: string | null; // HQ location.country
  totalFundingUsd: number | null; // funding.summary.totalFundingAmountUsd, else the sum of known rounds
  fundingIsPartialSum: boolean; // true when totalFundingUsd is a sum of rounds[].moneyRaisedUsd
  lastRoundDate: string | null; // as precise as given: YYYY, YYYY-MM or YYYY-MM-DD
  fundingLoaded: boolean; // true once GET /v3/company with funding + extra was fetched for this domain
  ambiguousMatch: boolean; // several logo-search matches carried the domain
  asOf: string | null; // meta.updatedAt
};
export type Routed = {
  email: string;
  segment: string;
  owner: string;
  matchedRule: string;
  company: Firmo | null;
  status: "routed" | "enrichment_error";
  creditCost: number; // credits charged while routing this lead (a shared company is charged on its first lead)
  checkSkipped?: boolean; // email validation was rate limited (429) and failed open
  error?: string; // set when status is "enrichment_error"
};

// Missing credentials are a deployment bug: always thrown, never routed around.
export class ConfigurationError extends Error {}

// Non-retryable HTTP error (401/403/4xx/5xx after retries are handled separately).
export class EnrichLayerHttpError extends Error {
  readonly path: string;
  readonly status: number;
  constructor(path: string, status: number, message?: string) {
    super(message ?? `${path} -> HTTP ${status}`);
    this.name = "EnrichLayerHttpError";
    this.path = path;
    this.status = status;
  }
}

// Raised when 429/503 retries are exhausted, so callers can report an enrichment
// error instead of silently routing the lead as "no_match".
export class EnrichmentRetryError extends Error {
  readonly path: string;
  readonly status: number;
  constructor(path: string, status: number) {
    super(`${path} -> HTTP ${status} after retries`);
    this.name = "EnrichmentRetryError";
    this.path = path;
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

// Charged credits come from the X-EnrichLayer-Credit-Cost header; errors are never charged.
type CostMeter = { total: number };

function creditCostOf(res: Response): number {
  const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

async function callApi<T>(path: string, params: Record<string, string>, meter: CostMeter, maxAttempts = 4): Promise<T | null> {
  const apiKey = getApiKey();
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  let serverRetried = false;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (res.status >= 500 && res.status !== 503 && !serverRetried) {
      serverRetried = true; // other 5xx: one retry after 5s
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    if (res.status === 429 || res.status === 503) {
      if (attempt >= maxAttempts - 1) throw new EnrichmentRetryError(path, res.status);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new EnrichLayerHttpError(path, res.status);
    let body: T;
    try {
      body = (await res.json()) as T;
    } catch {
      throw new EnrichLayerHttpError(path, res.status, `${path} -> invalid JSON`);
    }
    meter.total += creditCostOf(res);
    return body;
  }
  throw new EnrichmentRetryError(path, 0);
}

// Zero-API fast path: common consumer webmail and disposable providers.
// Kept identical across the signup-guard, router, autofill, and KYB snippets.
export const LOCAL_FREE_DOMAINS: Set<string> = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com",
  "yandex.com", "zoho.com", "fastmail.com",
]);
export const LOCAL_DISPOSABLE_DOMAINS: Set<string> = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "throwawaymail.com",
  "maildrop.cc",
]);

// "sub.mailinator.com" matches "mailinator.com".
function inDomainSet(set: Set<string>, domain: string): boolean {
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) if (set.has(labels.slice(i).join("."))) return true;
  return false;
}

const hostMatches = (host: string, domain: string): boolean => host === domain || host.endsWith("." + domain);

function hostOf(value?: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const EMAIL_RE = /^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

// Verdict for a domain with no company match, from GET /v3/email/validate (1 credit), cached 24h.
type Triage = { isDisposable: boolean; isConsumer: boolean; checkSkipped?: boolean };
const VALIDATE_CACHE_TTL_MS = 24 * 3600 * 1000;
const validateCache = new Map<string, { triage: Triage; expires: number }>();

async function validateUnmatched(email: string, domain: string, meter: CostMeter): Promise<Triage | null> {
  const cached = validateCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.triage;
  try {
    // One short retry, then fail open so the lead is still routed.
    const v = await callApi<{ isDisposable?: boolean | null; isConsumer?: boolean | null }>("/v3/email/validate", { email }, meter, 2);
    if (!v || typeof v.isDisposable !== "boolean" || typeof v.isConsumer !== "boolean") return null;
    const triage = { isDisposable: v.isDisposable, isConsumer: v.isConsumer };
    validateCache.set(domain, { triage, expires: Date.now() + VALIDATE_CACHE_TTL_MS });
    return triage;
  } catch (err) {
    if (err instanceof EnrichmentRetryError && err.status === 429) return { isDisposable: false, isConsumer: false, checkSkipped: true };
    throw err;
  }
}

type LogoHit = { companyName?: string | null; domain?: { resolved?: string | null } | null; employeeCount?: number | null; linkedinUrl?: string | null };

// Free. Keeps matches whose domain.resolved is the domain (or a subdomain of it); several -> the
// one with the most employees, flagged ambiguous.
async function resolveDomain(domain: string, meter: CostMeter): Promise<{ url: string; ambiguous: boolean } | null> {
  const hits = (await callApi<LogoHit[]>("/v3/company/logo", { q: domain }, meter)) ?? [];
  const matches = hits.filter((h) => {
    const host = hostOf(h.domain?.resolved);
    return Boolean(h.linkedinUrl) && host !== null && hostMatches(host, domain);
  });
  if (!matches.length) return null;
  const best = [...matches].sort((a, b) => (b.employeeCount ?? -1) - (a.employeeCount ?? -1))[0];
  return best?.linkedinUrl ? { url: best.linkedinUrl, ambiguous: matches.length > 1 } : null;
}

const isFundingCondition = (c: Conditions) => c.total_funding_min_usd != null || c.last_round_within_days != null;

// Throws a descriptive error for malformed rules before any API call is made.
export function validateRules(rules: unknown): asserts rules is Rules {
  const r = rules as Partial<Rules> | null;
  if (!r || typeof r !== "object") throw new Error("rules: expected an object");
  if (typeof r.default_segment !== "string" || !r.default_segment) throw new Error("rules.default_segment: expected a non-empty string");
  if (!Array.isArray(r.segments)) throw new Error("rules.segments: expected an array");
  const numeric = ["employees_min", "employees_max", "total_funding_min_usd", "last_round_within_days"] as const;
  r.segments.forEach((seg, i) => {
    if (!seg || typeof seg.id !== "string" || typeof seg.segment !== "string" || !seg.when || typeof seg.when !== "object") {
      throw new Error(`rules.segments[${i}]: expected { id, segment, when }`);
    }
    for (const k of numeric) {
      const v = seg.when[k];
      if (v != null && typeof v !== "number") throw new Error(`rules.segments[${i}].when.${k}: expected a number`);
    }
    for (const k of ["industries_any", "countries_any"] as const) {
      const v = seg.when[k];
      if (v != null && !Array.isArray(v)) throw new Error(`rules.segments[${i}].when.${k}: expected an array`);
    }
  });
  if (!r.owners || typeof r.owners !== "object") throw new Error("rules.owners: expected an object");
  for (const [name, o] of Object.entries(r.owners)) {
    if (o?.mode === "round_robin" ? !Array.isArray(o.list) : o?.mode === "by_country" ? !o.map || typeof o.map !== "object" : true) {
      throw new Error(`rules.owners.${name}: expected { mode: "round_robin", list } or { mode: "by_country", map }`);
    }
  }
}

type CompanyProfile = {
  name?: string | null;
  industries?: { value?: string | null; primary?: boolean | null }[] | null;
  location?: { country?: string | null } | null;
  companySize?: { range?: [number | null, number | null] | null; employeeCount?: number | null } | null;
  funding?: {
    summary?: { totalFundingAmountUsd?: number | null; lastRoundDate?: string | null } | null;
    rounds?: { moneyRaisedUsd?: number | null; announcedDate?: string | null }[] | null;
  } | null;
  meta?: { updatedAt?: string | null } | null;
};

function applyFunding(firmo: Firmo, p: CompanyProfile | null): void {
  const f = p?.funding;
  const rounds = f?.rounds ?? [];
  const total = f?.summary?.totalFundingAmountUsd;
  if (typeof total === "number") {
    firmo.totalFundingUsd = total;
    firmo.fundingIsPartialSum = false;
  } else {
    // Individual round amounts are often missing: the sum of the known ones is a lower bound.
    const known = rounds.map((r) => r.moneyRaisedUsd).filter((n): n is number => typeof n === "number");
    firmo.totalFundingUsd = known.length ? known.reduce((a, b) => a + b, 0) : null;
    firmo.fundingIsPartialSum = known.length > 0;
  }
  const dates = rounds.map((r) => r.announcedDate).filter((d): d is string => typeof d === "string" && /^\d{4}/.test(d)).sort();
  firmo.lastRoundDate = f?.summary?.lastRoundDate ?? dates.at(-1) ?? null;
  firmo.fundingLoaded = true;
}

async function firmographics(url: string, ambiguous: boolean, withFunding: boolean, meter: CostMeter, maxAgeSeconds?: number): Promise<Firmo | null> {
  const params: Record<string, string> = { url };
  if (withFunding) Object.assign(params, { funding: "include", extra: "include" });
  if (maxAgeSeconds != null) params.maxAgeSeconds = String(maxAgeSeconds);
  const p = await callApi<CompanyProfile>("/v3/company", params, meter); // 1 credit, 404 free
  if (!p) return null;
  const size = p.companySize ?? null;
  const firmo: Firmo = {
    name: p.name ?? null,
    url,
    headcount: typeof size?.employeeCount === "number" ? size.employeeCount : typeof size?.range?.[0] === "number" ? size.range[0] : null,
    headcountRange: size?.range ?? null,
    industry: p.industries?.find((i) => i.primary === true)?.value ?? null,
    country: p.location?.country ?? null,
    totalFundingUsd: null,
    fundingIsPartialSum: false,
    lastRoundDate: null,
    fundingLoaded: false,
    ambiguousMatch: ambiguous,
    asOf: p.meta?.updatedAt?.slice(0, 10) ?? null,
  };
  if (withFunding) applyFunding(firmo, p);
  return firmo;
}

async function loadFunding(firmo: Firmo, meter: CostMeter, maxAgeSeconds?: number): Promise<void> {
  if (firmo.fundingLoaded || !firmo.url) return;
  // 1 base + 1 per section that returns data (<= 3). Reads the copy stored by the first call.
  const params: Record<string, string> = { url: firmo.url, funding: "include", extra: "include" };
  if (maxAgeSeconds != null) params.maxAgeSeconds = String(maxAgeSeconds);
  applyFunding(firmo, await callApi<CompanyProfile>("/v3/company", params, meter));
}

// Earliest and latest instant a YYYY / YYYY-MM / YYYY-MM-DD date can stand for.
function dateRange(d: string): [number, number] | null {
  const m = d.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/);
  if (!m) return null;
  const y = Number(m[1]);
  if (m[3]) {
    const t = Date.UTC(y, Number(m[2]) - 1, Number(m[3]));
    return [t, t];
  }
  if (m[2]) return [Date.UTC(y, Number(m[2]) - 1, 1), Date.UTC(y, Number(m[2]), 0)];
  return [Date.UTC(y, 0, 1), Date.UTC(y, 11, 31)];
}

// Each condition is true / false / null (unknown). A segment matches only when every condition is true.
function nonFundingTests(c: Conditions, f: Firmo): (boolean | null)[] {
  const tests: (boolean | null)[] = [];
  if (c.employees_min != null) tests.push(f.headcount == null ? null : f.headcount >= c.employees_min);
  if (c.employees_max != null) tests.push(f.headcount == null ? null : f.headcount <= c.employees_max);
  if (c.industries_any) tests.push(f.industry == null ? null : c.industries_any.includes(f.industry));
  if (c.countries_any) tests.push(f.country == null ? null : c.countries_any.includes(f.country));
  return tests;
}
function fundingTests(c: Conditions, f: Firmo): (boolean | null)[] {
  const tests: (boolean | null)[] = [];
  if (c.total_funding_min_usd != null)
    tests.push(f.totalFundingUsd == null ? null : f.totalFundingUsd >= c.total_funding_min_usd);
  if (c.last_round_within_days != null) {
    // Imprecise dates: true only if even the earliest possible date is within range, false only if
    // even the latest is not; unknown when the two disagree.
    const range = f.lastRoundDate ? dateRange(f.lastRoundDate) : null;
    if (!range) tests.push(null);
    else {
      const maxDays = (Date.now() - range[0]) / 86_400_000;
      const minDays = (Date.now() - range[1]) / 86_400_000;
      tests.push(maxDays <= c.last_round_within_days ? true : minDays > c.last_round_within_days ? false : null);
    }
  }
  return tests;
}

// Top-down; funding is fetched only for the first rule whose non-funding conditions all pass.
async function matchSegment(rules: Rules, firmo: Firmo, fetchFunding: FetchFunding, meter: CostMeter, maxAgeSeconds?: number): Promise<Rules["segments"][number] | undefined> {
  if (fetchFunding === "always") await loadFunding(firmo, meter, maxAgeSeconds);
  for (const seg of rules.segments) {
    const base = nonFundingTests(seg.when, firmo);
    if (!base.every((t) => t === true)) continue;
    if (isFundingCondition(seg.when)) {
      if (fetchFunding === "never") continue;
      await loadFunding(firmo, meter, maxAgeSeconds);
    }
    const all = [...base, ...fundingTests(seg.when, firmo)];
    if (all.length > 0 && all.every((t) => t === true)) return seg;
  }
  return undefined;
}

const defaultRoundRobinState: Record<string, number> = {};
function pickOwner(rules: Rules, segment: string, country: string | null, rrState: Record<string, number>): string {
  if (segment === "Rejected") return "—";
  const o = rules.owners[segment];
  if (!o) return "unassigned";
  if (o.mode === "by_country") return o.map[country ?? ""] ?? o.map["*"] ?? "unassigned";
  if (o.list.length === 0) return "unassigned";
  const i = rrState[segment] ?? 0;
  rrState[segment] = i + 1;
  return o.list[i % o.list.length] ?? "unassigned";
}

export type FetchFunding = "never" | "borderline" | "always";
export interface RouteOptions {
  // Per-segment round-robin cursor. Pass a persisted object (e.g. loaded from Redis) so serverless
  // instances rotate fairly; it is mutated in place. Defaults to a module-level map.
  roundRobinState?: Record<string, number>;
  fetchFunding?: FetchFunding; // default "borderline" (lazy)
  verifyUnmatched?: boolean; // default true: GET /v3/email/validate (1 credit) for domains with no company match
  companyUrls?: Record<string, string>; // domain -> company profile URL overrides (e.g. from a CRM export)
  maxAgeSeconds?: number; // oldest stored company copy accepted; default 30 days server-side
}

const errorReason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// What a corporate domain turned into; cached per routeLeads call so each domain is paid once.
type DomainOutcome =
  | { kind: "company"; firmo: Firmo }
  | { kind: "disposable" }
  | { kind: "free" }
  | { kind: "no_match"; checkSkipped?: boolean };

async function classifyDomain(email: string, domain: string, opts: RouteOptions, fetchFunding: FetchFunding, meter: CostMeter): Promise<DomainOutcome> {
  const override = opts.companyUrls?.[domain];
  const resolved = override ? { url: override, ambiguous: false } : await resolveDomain(domain, meter);
  if (resolved) {
    const firmo = await firmographics(resolved.url, resolved.ambiguous, fetchFunding === "always", meter, opts.maxAgeSeconds);
    if (firmo) return { kind: "company", firmo };
    return { kind: "no_match" };
  }
  if (opts.verifyUnmatched === false) return { kind: "no_match" };
  const triage = await validateUnmatched(email, domain, meter);
  if (triage?.isDisposable) return { kind: "disposable" };
  if (triage?.isConsumer) return { kind: "free" };
  return { kind: "no_match", checkSkipped: triage?.checkSkipped };
}

export async function routeLeads(emails: string[], rules: Rules, opts: RouteOptions = {}): Promise<Routed[]> {
  validateRules(rules);
  const rrState = opts.roundRobinState ?? defaultRoundRobinState;
  const fetchFunding = opts.fetchFunding ?? "borderline";
  const cache = new Map<string, DomainOutcome>();
  const out: Routed[] = [];
  let stopReason: string | null = null; // set on HTTP 403 (out of credits): remaining leads are not enriched

  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    const domain = email.split("@")[1] ?? "";
    const meter: CostMeter = { total: 0 };
    const routed = (segment: string, matchedRule: string, company: Firmo | null = null, extra: Partial<Routed> = {}): Routed => ({
      email,
      segment,
      owner: pickOwner(rules, segment, company?.country ?? null, rrState),
      matchedRule,
      company,
      status: "routed",
      creditCost: meter.total,
      ...extra,
    });
    const enrichmentError = (error: string): Routed => ({
      ...routed(rules.default_segment, "enrichment_error"),
      status: "enrichment_error",
      error,
    });

    if (!EMAIL_RE.test(email)) {
      out.push(routed("Rejected", "invalid_email"));
      continue;
    }
    // Local triage: 0 credits, never blocked by an earlier 403.
    if (inDomainSet(LOCAL_DISPOSABLE_DOMAINS, domain)) {
      out.push(routed("Rejected", "disposable_email"));
      continue;
    }
    if (inDomainSet(LOCAL_FREE_DOMAINS, domain)) {
      out.push(routed(rules.default_segment, "free_email"));
      continue;
    }
    if (stopReason) {
      out.push(enrichmentError(stopReason));
      continue;
    }

    try {
      // Not cached on error: a later lead on the same domain may retry once the rate limit clears.
      let outcome = cache.get(domain);
      if (!outcome) {
        outcome = await classifyDomain(email, domain, opts, fetchFunding, meter);
        cache.set(domain, outcome);
      }
      if (outcome.kind === "disposable") {
        out.push(routed("Rejected", "disposable_email"));
        continue;
      }
      if (outcome.kind === "free") {
        out.push(routed(rules.default_segment, "free_email"));
        continue;
      }
      if (outcome.kind === "no_match") {
        out.push(routed(rules.default_segment, "no_match", null, outcome.checkSkipped ? { checkSkipped: true } : {}));
        continue;
      }
      const firmo = outcome.firmo;
      const hit = await matchSegment(rules, firmo, fetchFunding, meter, opts.maxAgeSeconds);
      out.push(routed(hit?.segment ?? rules.default_segment, hit?.id ?? "default", firmo));
    } catch (err) {
      // Bad/revoked keys stop the batch loudly; everything else keeps already-paid rows.
      if (err instanceof ConfigurationError) throw err;
      if (err instanceof EnrichLayerHttpError && err.status === 401) throw err;
      if (err instanceof EnrichLayerHttpError && err.status === 403) stopReason = `out_of_credits: ${err.message}`;
      out.push(enrichmentError(stopReason ?? errorReason(err)));
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rulesPath, ...emails] = process.argv.slice(2);
  if (rulesPath && emails.length) {
    const rules: unknown = JSON.parse(readFileSync(rulesPath, "utf8"));
    validateRules(rules);
    routeLeads(emails, rules)
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(errorReason(err));
        process.exitCode = 1;
      });
  }
}
