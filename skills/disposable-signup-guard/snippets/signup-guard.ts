// Signup guard for the Enrich Layer v3 REST API.
// Known free and disposable domains are classified locally (0 credits) and every domain verdict is
// cached for 24h, so only the first signup from an unknown domain calls GET /v3/email/validate
// (1 credit: isDisposable, isConsumer, emailStatus and a company summary for known company domains).
// Paid enrichment (company or person profile) runs only for corporate addresses and only when enabled.
// HTTP 429 fails open by default so valid corporate signups are never rejected; 401/403 also follow
// failOpen but carry reason "auth_error" / "no_credits" so monitoring can alert.
// Runs directly on Node 26 `node --strip-types`; importing it has no side effects.
// Requires ENRICHLAYER_API_KEY (read at call time).

import { pathToFileURL } from "node:url";

const API_BASE = "https://api.enrichlayer.com";

export type EmailClass = "disposable" | "free" | "corporate" | "invalid" | "blocked_custom" | "unchecked";
export type Decision = "allow" | "block" | "require_work_email" | "flag";
export type Policy = "block_disposable" | "block_disposable_and_free" | "flag_only";
export type PaidEnrichment = "none" | "company" | "person";

export interface GuardOptions {
  policy?: Policy;
  extraBlocklist?: string[];
  failOpen?: boolean; // what to do when the check itself fails or is rate limited (default: true = allow)
  checkEachAddress?: boolean; // default false: one /v3/email/validate per unknown domain; true: one per address
  // Paid, corporate rows only. "company": GET /v3/company (1 credit per unique domain from a stored
  // copy, +9 if fetched live). "person": GET /v3/person?email= (1 credit on a match, 404 free).
  paidEnrichment?: PaidEnrichment;
  enrichCompany?: boolean; // shorthand for paidEnrichment: "company"
}

export interface CompanyInfo {
  name: string | null;
  url: string | null; // company profile URL (from GET /v3/company/logo), null for the validate summary
  size: [number | null, number | null] | null; // company.size or companySize.range
  industry: string | null;
  source: "enrichlayer_contact_validate" | "company_profile";
  updatedAt: string | null; // meta.updatedAt of the company profile
}

export interface PersonInfo {
  name: string | null;
  title: string | null;
  url: string | null;
  updatedAt: string | null;
}

export interface GuardResult {
  email: string;
  class: EmailClass;
  decision: Decision;
  signals: string[]; // e.g. "plus_alias", "catchall", "unchecked", "enrichment_failed"
  reason: string | null; // e.g. "local_free_domain", "cached_domain", "rate_limited_fail_open", "auth_error"
  source: "local_list" | "blocklist" | "cache" | "enrichlayer_contact_validate" | null;
  emailStatus: string | null; // this address's own verdict; null when a cached domain verdict was reused
  company: CompanyInfo | null;
  person: PersonInfo | null;
  creditsSpent: number; // sum of X-EnrichLayer-Credit-Cost for this call
  checkedAt: string;
}

const DECISIONS: Record<Policy, Record<EmailClass, Decision>> = {
  block_disposable: { disposable: "block", free: "allow", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  block_disposable_and_free: { disposable: "block", free: "require_work_email", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  flag_only: { disposable: "flag", free: "allow", corporate: "allow", invalid: "flag", blocked_custom: "flag", unchecked: "flag" },
};

// Zero-API fast path: common consumer webmail and disposable providers. Kept identical across the
// signup-guard, router, autofill, and KYB snippets so each file stays copy-paste self-contained.
export const FREE_DOMAINS: Set<string> = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com",
  "yandex.com", "zoho.com", "fastmail.com",
]);
export const DISPOSABLE_DOMAINS: Set<string> = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "throwawaymail.com",
  "maildrop.cc",
]);

// Domain-level part of a /v3/email/validate answer, reusable for other addresses on the domain.
interface DomainVerdict {
  isDisposable: boolean;
  isConsumer: boolean;
  company: CompanyInfo | null;
}

const DOMAIN_CACHE_TTL_MS = 24 * 3600 * 1000;
const domainCache = new Map<string, { verdict: DomainVerdict; expires: number }>();
// Paid company profiles cached per domain for 24h (a profile 404 is cached too, it is free anyway).
const companyCache = new Map<string, { company: CompanyInfo | null; expires: number }>();

export function clearSignupGuardCaches(): void {
  domainCache.clear();
  companyCache.clear();
}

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

// Missing credentials are a deployment bug: always thrown, never downgraded to fail-open.
export class ConfigurationError extends Error {}

export class HttpError extends Error {
  readonly status: number;
  constructor(path: string, status: number) {
    super(`${path} -> HTTP ${status}`);
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

class RateLimitedError extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`${path} -> HTTP 429`);
    this.path = path;
  }
}

function creditCostOf(res: Response): number {
  const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Returns null data on 404 (free). Errors are never charged. 5xx is retried once.
async function callApi<T>(path: string, params: Record<string, string>, onCost: (n: number) => void): Promise<T | null> {
  const apiKey = getApiKey();
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return null;
    if (res.status === 429) {
      // Not worth waiting on in a signup path: validation fails open at once; paid lookups retry twice.
      if (path === "/v3/email/validate" || attempt >= 2) throw new RateLimitedError(path);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (res.status >= 500 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    if (!res.ok) throw new HttpError(path, res.status);
    onCost(creditCostOf(res));
    return (await res.json()) as T;
  }
  throw new HttpError(path, 503);
}

interface ValidateAnswer {
  email?: string;
  emailStatus?: string | null;
  isDisposable?: boolean | null;
  isConsumer?: boolean | null;
  isDomainCatchall?: boolean | null;
  company?: { name?: string | null; industry?: string | null; size?: [number | null, number | null] | null } | null;
}

interface LogoHit {
  companyName?: string | null;
  domain?: { resolved?: string | null } | null;
  linkedinUrl?: string | null;
}

interface CompanyProfile {
  name?: string | null;
  industries?: { value?: string | null; primary?: boolean | null }[] | null;
  companySize?: { range?: [number | null, number | null] | null } | null;
  meta?: { updatedAt?: string | null } | null;
}

interface PersonProfile {
  fullName?: string | null;
  jobTitle?: string | null;
  slug?: { linkedin?: string | null } | null;
  experience?: { title?: string | null; endDate?: string | null }[] | null;
  meta?: { updatedAt?: string | null } | null;
}

const failureReason = (err: unknown): string =>
  err instanceof RateLimitedError ? "rate_limited"
    : err instanceof HttpError && err.status === 401 ? "auth_error"
      : err instanceof HttpError && err.status === 403 ? "no_credits"
        : "check_failed";

const enrichmentSignal = (err: unknown): string =>
  err instanceof HttpError && (err.status === 401 || err.status === 403) ? "enrichment_auth_error" : "enrichment_failed";

export async function guardSignup(rawEmail: string, opts: GuardOptions = {}): Promise<GuardResult> {
  const policy = opts.policy ?? "block_disposable";
  const paid: PaidEnrichment = opts.paidEnrichment ?? (opts.enrichCompany ? "company" : "none");
  const email = rawEmail.trim().toLowerCase();
  const checkedAt = new Date().toISOString().slice(0, 10);
  const signals: string[] = [];
  const domain = email.split("@")[1] ?? "";
  let reason: string | null = null;
  let source: GuardResult["source"] = null;
  let emailStatus: string | null = null;
  let creditsSpent = 0;
  const addCost = (n: number) => { creditsSpent += n; };
  const finish = (cls: EmailClass, company: CompanyInfo | null = null, person: PersonInfo | null = null): GuardResult => {
    let decision = DECISIONS[policy][cls];
    if (cls === "unchecked" && opts.failOpen === false && policy !== "flag_only") decision = "block";
    return { email, class: cls, decision, signals, reason, source, emailStatus, company, person, creditsSpent, checkedAt };
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return finish("invalid");
  if (/^[^@]+\+[^@]*@/.test(email)) signals.push("plus_alias");
  const blocklist = new Set((opts.extraBlocklist ?? []).map((d) => d.trim().toLowerCase()));
  if (inDomainSet(blocklist, domain)) {
    source = "blocklist";
    return finish("blocked_custom");
  }

  let verdict: DomainVerdict | null = null;
  if (inDomainSet(DISPOSABLE_DOMAINS, domain)) {
    reason = "local_disposable_domain";
    source = "local_list";
    verdict = { isDisposable: true, isConsumer: false, company: null };
  } else if (inDomainSet(FREE_DOMAINS, domain)) {
    reason = "local_free_domain";
    source = "local_list";
    verdict = { isDisposable: false, isConsumer: true, company: null };
  } else if (!opts.checkEachAddress) {
    const cached = domainCache.get(domain);
    if (cached && cached.expires > Date.now()) {
      reason = "cached_domain";
      source = "cache";
      verdict = cached.verdict;
    }
  }

  if (!verdict) {
    let answer: ValidateAnswer | null;
    try {
      answer = await callApi<ValidateAnswer>("/v3/email/validate", { email }, addCost); // 1 credit
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      if (err instanceof HttpError && err.status === 400) {
        reason = "bad_request";
        return finish("invalid");
      }
      signals.push("unchecked");
      const why = failureReason(err);
      reason = why === "rate_limited" ? (opts.failOpen === false ? "rate_limited_fail_closed" : "rate_limited_fail_open") : why;
      return finish("unchecked");
    }
    source = "enrichlayer_contact_validate";
    emailStatus = answer?.emailStatus ?? null;
    if (typeof answer?.isDisposable !== "boolean" || typeof answer?.isConsumer !== "boolean") {
      signals.push("unchecked");
      reason = "no_verdict";
      return finish("unchecked");
    }
    const c = answer.company;
    verdict = {
      isDisposable: answer.isDisposable,
      isConsumer: answer.isConsumer,
      company: c?.name
        ? { name: c.name, url: null, size: c.size ?? null, industry: c.industry ?? null, source: "enrichlayer_contact_validate", updatedAt: null }
        : null,
    };
    domainCache.set(domain, { verdict, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
    if (emailStatus === "catchall" || answer.isDomainCatchall === true) signals.push("catchall");
    // Deliverability is per address: an invalid address does not poison the domain verdict.
    if (emailStatus === "invalid" || emailStatus === "malformed") return finish("invalid");
  }
  if (verdict.isDisposable) return finish("disposable");
  if (verdict.isConsumer) return finish("free");

  // Corporate. The enrichlayer_contact_validate company summary is free; paid profiles only when enabled.
  let company = verdict.company;
  let person: PersonInfo | null = null;
  if (paid === "company") {
    const cachedCompany = companyCache.get(domain);
    if (cachedCompany && cachedCompany.expires > Date.now()) {
      company = cachedCompany.company ?? company;
    } else {
      try {
        const hits = (await callApi<LogoHit[]>("/v3/company/logo", { q: domain }, addCost)) ?? []; // free
        const matches = hits.filter((h) => {
          const host = hostOf(h.domain?.resolved);
          return host !== null && hostMatches(host, domain) && h.linkedinUrl;
        });
        if (matches.length !== 1) {
          // None or several: leave the profile out rather than guess a company.
          signals.push(matches.length ? "company_ambiguous" : "company_unresolved");
        } else {
          const url = matches[0]?.linkedinUrl ?? "";
          const p = await callApi<CompanyProfile>("/v3/company", { url }, addCost); // 1 credit, 404 free
          const profile: CompanyInfo | null = p
            ? {
                name: p.name ?? null,
                url,
                size: p.companySize?.range ?? null,
                industry: p.industries?.find((i) => i.primary)?.value ?? null,
                source: "company_profile",
                updatedAt: p.meta?.updatedAt ?? null,
              }
            : null;
          companyCache.set(domain, { company: profile, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
          company = profile ?? company;
        }
      } catch (err) {
        if (err instanceof ConfigurationError) throw err;
        signals.push(enrichmentSignal(err));
      }
    }
  } else if (paid === "person") {
    try {
      const p = await callApi<PersonProfile>("/v3/person", { email }, addCost); // 1 credit on a match, 404 free
      if (p) {
        const current = (p.experience ?? []).find((e) => !e.endDate);
        person = {
          name: p.fullName ?? null,
          title: current?.title ?? p.jobTitle ?? null,
          url: p.slug?.linkedin ? `https://www.linkedin.com/in/${p.slug.linkedin}` : null,
          updatedAt: p.meta?.updatedAt ?? null,
        };
      }
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      signals.push(enrichmentSignal(err));
    }
  }
  return finish("corporate", company, person);
}

// Example Express-style middleware:
// app.post("/signup", async (req, res, next) => {
//   const r = await guardSignup(req.body.email, { policy: "block_disposable" });
//   if (r.decision === "block") return res.status(422).json({ error: "Please use a permanent email address." });
//   if (r.decision === "require_work_email") return res.status(422).json({ error: "Please sign up with your work email." });
//   req.signupGuard = r;
//   next();
// });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (arg) {
    guardSignup(arg)
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
