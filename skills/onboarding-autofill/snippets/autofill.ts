// Server-side signup autofill using the Enrich Layer v3 REST API.
// Run on your backend only — never expose the API key to the browser.
// Runs directly on Node 26 `node --strip-types`; importing it has no side effects.
// Industry comes from ONE source (GET /v3/company, primary industries[] entry) so repeated runs stay consistent.
//
// Cost (stored copies): free/disposable email 0; corporate email 1 (company) before mailbox
// verification, 2 (company + person) after it; +1 for GET /v3/email/validate on a domain with no
// company match. +9 per profile that has to be fetched live. Charged credits are read from the
// X-EnrichLayer-Credit-Cost header; errors and 404s are free.
//
// ABUSE GUARDRAIL: a typed email is not proof of identity. Run the person (PII) lookup only after
// the user verified mailbox control (OTP / magic link / OAuth) — pass { mailboxVerified: true }.
// Before verification this returns company fields only. Also rate-limit calls by IP and session,
// and cache results per email so repeated submits never re-pay.

import { pathToFileURL } from "node:url";

const API_BASE = "https://api.enrichlayer.com";
const MAX_AGE_SECONDS = 2_592_000; // 30 days: answered from the stored copy when there is one

export interface AutofillResult {
  email: string;
  status: "enriched" | "partial" | "no_match" | "skipped_free" | "skipped_disposable" | "invalid_email" | "error";
  prefill: {
    name: string | null;
    title: string | null;
    company: string | null;
    size: string | null;
    industry: string | null;
    logo: string | null;
    logoSource: "profile" | "logo_search" | null; // mirror either to your own storage/CDN before persisting
  };
  confidence: "high" | "medium" | "low";
  sources: { personLastUpdated: string | null; companyLastUpdated: string | null }; // meta.updatedAt
  creditsSpent: number; // sum of X-EnrichLayer-Credit-Cost for this call
  asOf: string;
  personSkipped?: "mailbox_unverified"; // person lookup withheld until mailbox control is verified
  checkSkipped?: boolean; // email validation was rate limited (429) and failed open
  error?: string;
}

export interface AutofillOptions {
  mailboxVerified?: boolean; // default false: company fields only, no person PII
  allowFreeEmail?: boolean; // default false: free-provider addresses are skipped; true runs the person lookup only
  companyLocation?: string; // ISO 3166-1 alpha-2 hint to pick among several logo-search matches
}

// Missing credentials are a deployment bug: always thrown, never downgraded to status "error".
export class ConfigurationError extends Error {}

export class EnrichLayerError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

const isFatal = (err: unknown): boolean =>
  err instanceof ConfigurationError || (err instanceof EnrichLayerError && (err.status === 401 || err.status === 403));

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

type CostMeter = { total: number };

function creditCostOf(res: Response): number {
  const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 429 backs off 1s/2s/4s (maxAttempts 4); 5xx is retried once. 404 returns null (free).
async function callApi<T>(path: string, params: Record<string, string>, meter: CostMeter, maxAttempts = 4): Promise<T | null> {
  const apiKey = getApiKey();
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    const retryable = res.status === 429 || (res.status >= 500 && attempt === 0);
    if (retryable && attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, res.status === 429 ? 1000 * 2 ** attempt : 5000));
      continue;
    }
    if (!res.ok) throw new EnrichLayerError(res.status, `${path} -> HTTP ${res.status}`);
    let body: T;
    try {
      body = (await res.json()) as T;
    } catch {
      throw new EnrichLayerError(res.status, `${path} -> invalid JSON`);
    }
    meter.total += creditCostOf(res);
    return body;
  }
  throw new EnrichLayerError(429, `${path} -> rate limited`);
}

interface LogoHit {
  companyName?: string | null;
  logoUrl?: string | null;
  domain?: { resolved?: string | null } | null;
  location?: { country?: string | null } | null;
  linkedinUrl?: string | null;
}

// What a domain resolved to; cached 24h so repeat signups from one domain never re-pay validation.
type DomainInfo =
  | { kind: "company"; url: string; logoUrl: string | null }
  | { kind: "disposable" }
  | { kind: "free" }
  | { kind: "unmatched"; checkSkipped?: boolean };
const DOMAIN_CACHE_TTL_MS = 24 * 3600 * 1000;
const domainCache = new Map<string, { info: DomainInfo; expires: number }>();

export function clearAutofillCaches(): void {
  domainCache.clear();
}

async function classifyDomain(email: string, domain: string, opts: AutofillOptions, meter: CostMeter): Promise<DomainInfo> {
  if (inDomainSet(LOCAL_DISPOSABLE_DOMAINS, domain)) return { kind: "disposable" };
  if (inDomainSet(LOCAL_FREE_DOMAINS, domain)) return { kind: "free" };
  const cached = domainCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.info;

  // Free: keep matches whose domain.resolved is the domain; prefer the requested country.
  const hits = (await callApi<LogoHit[]>("/v3/company/logo", { q: domain }, meter)) ?? [];
  const matches = hits.filter((h) => {
    const host = hostOf(h.domain?.resolved);
    return Boolean(h.linkedinUrl) && host !== null && hostMatches(host, domain);
  });
  const wanted = opts.companyLocation?.trim().toUpperCase();
  const pick = (wanted ? matches.find((m) => m.location?.country?.toUpperCase() === wanted) : undefined) ?? matches[0];
  let info: DomainInfo;
  if (pick?.linkedinUrl) {
    info = { kind: "company", url: pick.linkedinUrl, logoUrl: pick.logoUrl ?? null };
  } else {
    // No company match and not on the local lists: 1 credit, once per domain.
    try {
      const v = await callApi<{ isDisposable?: boolean | null; isConsumer?: boolean | null }>("/v3/email/validate", { email }, meter, 1);
      info = v?.isDisposable === true ? { kind: "disposable" } : v?.isConsumer === true ? { kind: "free" } : { kind: "unmatched" };
    } catch (err) {
      // Fail open on rate limit so valid corporate signups still autofill (not cached).
      if (err instanceof EnrichLayerError && err.status === 429) return { kind: "unmatched", checkSkipped: true };
      throw err;
    }
  }
  domainCache.set(domain, { info, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
  return info;
}

// "https://uk.linkedin.com/company/Acme/?x" -> "linkedin.com/company/acme"
function companyKey(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = url.trim().toLowerCase().match(/linkedin\.com\/company\/([^/?#]+)/);
  return m?.[1] ? `linkedin.com/company/${m[1]}` : null;
}

function formatSize(size?: [number | null, number | null] | null): string | null {
  if (!size || size[0] == null) return null;
  return size[1] == null ? `${size[0]}+` : `${size[0]}-${size[1]}`;
}

interface CompanyProfile {
  name?: string | null;
  industries?: { value?: string | null; primary?: boolean | null }[] | null;
  companySize?: { range?: [number | null, number | null] | null } | null;
  profileImageUrl?: { linkedin?: string | null } | null;
  meta?: { updatedAt?: string | null } | null;
}

interface PersonProfile {
  fullName?: string | null;
  jobTitle?: string | null;
  currentCompanies?: string[] | null;
  experience?: { title?: string | null; endDate?: string | null; company?: { name?: string | null; url?: string | null } | null }[] | null;
  meta?: { updatedAt?: string | null } | null;
}

export async function autofillFromEmail(rawEmail: string, opts: AutofillOptions = {}): Promise<AutofillResult> {
  const email = rawEmail.trim().toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  const empty = { name: null, title: null, company: null, size: null, industry: null, logo: null, logoSource: null };
  const base = { confidence: "low" as const, sources: { personLastUpdated: null, companyLastUpdated: null }, creditsSpent: 0, asOf: today };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { email, status: "invalid_email", prefill: empty, ...base };
  }
  getApiKey(); // missing key is a deployment bug: throw before any work

  const meter: CostMeter = { total: 0 };
  try {
    const domain = email.split("@")[1] ?? ""; // non-empty: the regex above guarantees one "@"

    // 1. Triage: local lists and the per-domain cache first; logo search (free) and, for a domain
    // with no company match, /v3/email/validate (1 credit) after that.
    const info = await classifyDomain(email, domain, opts, meter);
    if (info.kind === "disposable") return { email, status: "skipped_disposable", prefill: empty, ...base, creditsSpent: meter.total };
    if (info.kind === "free" && !opts.allowFreeEmail) return { email, status: "skipped_free", prefill: empty, ...base, creditsSpent: meter.total };
    const companyUrl = info.kind === "company" ? info.url : null;

    // 2. Person (1 credit on match, 404 free), only after mailbox verification, and 3. Company
    // (1 credit, no sections) in parallel. allSettled: a failure on one side never discards an
    // already-paid hit on the other.
    const maxAgeSeconds = String(MAX_AGE_SECONDS);
    const [personRes, companyRes] = await Promise.allSettled([
      opts.mailboxVerified === true
        ? callApi<PersonProfile>("/v3/person", { email, maxAgeSeconds }, meter)
        : Promise.resolve(null),
      companyUrl ? callApi<CompanyProfile>("/v3/company", { url: companyUrl, maxAgeSeconds }, meter) : Promise.resolve(null),
    ]);
    for (const r of [personRes, companyRes]) if (r.status === "rejected" && isFatal(r.reason)) throw r.reason;
    const p = personRes.status === "fulfilled" ? personRes.value : null;
    const c = companyRes.status === "fulfilled" ? companyRes.value : null;
    const errors = [personRes, companyRes]
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

    // Prefer the current role at the resolved company over any other open role (e.g. "Advisor").
    const openRoles = (p?.experience ?? []).filter((e) => !e.endDate);
    const resolvedKey = companyKey(companyUrl);
    const atCompany = resolvedKey ? openRoles.find((e) => companyKey(e.company?.url) === resolvedKey) : undefined;
    const current = atCompany ?? openRoles[0] ?? null;

    const prefill: AutofillResult["prefill"] = {
      name: p?.fullName ?? null,
      title: current?.title ?? p?.jobTitle ?? null,
      company: c?.name ?? current?.company?.name ?? null,
      size: formatSize(c?.companySize?.range),
      industry: c?.industries?.find((i) => i.primary === true)?.value ?? null,
      logo: c?.profileImageUrl?.linkedin ?? null,
      logoSource: c?.profileImageUrl?.linkedin ? "profile" : null,
    };
    // 4. Logo fallback (free, already fetched): logoUrl from the logo-search match.
    if (!prefill.logo && info.kind === "company" && info.logoUrl) {
      prefill.logo = info.logoUrl;
      prefill.logoSource = "logo_search";
    }

    const filled = [p, c].filter(Boolean).length;
    const status = errors.length && filled === 0 ? "error" : filled === 2 ? "enriched" : filled === 1 ? "partial" : "no_match";
    const companyName = typeof c?.name === "string" ? c.name.toLowerCase() : null;
    const employerMatches = Boolean(atCompany)
      || Boolean(companyName && (p?.currentCompanies ?? []).some((n) => typeof n === "string" && n.toLowerCase() === companyName));
    const confidence = filled === 2 && employerMatches ? "high" : filled >= 1 ? "medium" : "low";
    const sources = {
      personLastUpdated: typeof p?.meta?.updatedAt === "string" ? p.meta.updatedAt.slice(0, 10) : null,
      companyLastUpdated: typeof c?.meta?.updatedAt === "string" ? c.meta.updatedAt.slice(0, 10) : null,
    };
    const asOf = sources.companyLastUpdated ?? sources.personLastUpdated ?? today;
    return {
      email, status, prefill, confidence, sources, creditsSpent: meter.total, asOf,
      ...(opts.mailboxVerified === true ? {} : { personSkipped: "mailbox_unverified" as const }),
      ...(info.kind === "unmatched" && info.checkSkipped ? { checkSkipped: true } : {}),
      ...(errors.length ? { error: errors.join("; ") } : {}),
    };
  } catch (err) {
    // Missing key and 401/403 should halt the caller's batch; surface them unchanged.
    if (isFatal(err)) throw err;
    const message = err instanceof Error ? err.message : String(err);
    return { email, status: "error", prefill: empty, ...base, creditsSpent: meter.total, error: message };
  }
}

// Example: AUTOFILL_MAILBOX_VERIFIED=1 node --strip-types autofill.ts ana@northwind.example
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (arg) {
    autofillFromEmail(arg, { mailboxVerified: process.env.AUTOFILL_MAILBOX_VERIFIED === "1" })
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
