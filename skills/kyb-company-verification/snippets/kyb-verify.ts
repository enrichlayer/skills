// KYB company + applicant corroboration using Enrich Layer.
//
// COMPLIANCE CAVEAT: Enrich Layer provides commercial entity and employment corroboration signals
// (domain/web presence, verified headcount, founding year, applicant employment verification).
// It is NOT a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or
// PEP/AML screening provider, and must complement -- never replace -- regulated KYB/AML/KYC checks.
//
// Flow (Enrich Layer v3 REST API): syntax -> local free/disposable lists -> 24h domain cache ->
// GET /v3/email/validate (1 credit; HTTP 429 fails open with a risk flag) -> GET /v3/company/logo
// (domain -> company URL, free) -> GET /v3/company (1 credit; website host, founding year, HQ,
// companySize.employeeCount) -> GET /v3/person?email= (1 on hit, 0 on 404). Fallbacks when the email
// does not resolve to a profile: GET /v3/email/prospect with the applicant's name + domain (1, 0 when
// not found), then GET /v3/person?email=<candidate> only for a candidate whose validity is "valid";
// then an applicant-supplied profile URL (GET /v3/person?profile=, 1 on hit).
// Typical corporate check: 3 credits from stored copies (+9 per profile fetched live); free,
// disposable and invalid emails caught locally: 0. creditsActual is the sum of the
// X-EnrichLayer-Credit-Cost headers; errors and 404s are free.
// AUTO_APPROVE requires input.emailOwnershipVerified === true (mailbox control proven via OTP, magic
// link, or OAuth) and a match on the signup email itself; name-only and self-reported matches cap at
// MANUAL_REVIEW.
// Runs directly on Node 22.18+ (`node file.ts`) and Node 26 `node --strip-types`; importing it has
// no side effects. Requires ENRICHLAYER_API_KEY (read at call time).

import { pathToFileURL } from "node:url";

const API_BASE = "https://api.enrichlayer.com";

export type KybDecision = "AUTO_APPROVE" | "MANUAL_REVIEW" | "REJECT_OR_HOLD";

export interface KybInput {
  email: string;
  companyDomain?: string; // claimed company domain; defaults to the email domain
  firstName?: string; // with lastName, enables the work-email fallback (GET /v3/email/prospect)
  lastName?: string;
  profileUrl?: string; // applicant-supplied profile URL: last fallback, self-reported (MANUAL_REVIEW at best)
  // true only after the caller proved mailbox control (OTP, magic link, or OAuth). Without it the
  // decision is capped at MANUAL_REVIEW ("email_ownership_unverified").
  emailOwnershipVerified?: boolean;
}

export interface KybOptions {
  minEmployees?: number; // default 2
  minCompanyAgeDays?: number; // companies founded fewer than this many days ago get "recently_founded"
  minFoundedAgeYears?: number; // SKILL.md `min_founded_age_years`; converted to days (365 per year)
  expectedCountry?: string; // compared case-insensitively with the company's HQ country
  // SKILL.md `allow_rate_limit_fail_open` (default true): on /v3/email/validate HTTP 429 continue with
  // "disposable_check_rate_limited" (at best MANUAL_REVIEW). false rethrows the 429.
  allowRateLimitFailOpen?: boolean;
}

export type VerificationMethod = "email" | "work_email_fallback" | "profile_url" | "none";

export interface KybResult {
  email: string;
  domain: string | null;
  decision: KybDecision;
  flags: string[];
  company: {
    name: string | null;
    profileUrl: string | null;
    websiteDomain: string | null;
    foundedYear: number | null;
    companyType: string | null;
    country: string | null;
    verifiedEmployees: number | null; // companySize.employeeCount
    updatedAt: string | null; // meta.updatedAt
  } | null;
  applicant: {
    name: string | null;
    title: string | null;
    profileUrl: string | null;
    verifiedAtCompany: boolean;
    verificationMethod: VerificationMethod;
    updatedAt: string | null; // meta.updatedAt
  } | null;
  creditsEstimated: number; // stored-copy price of the calls made
  creditsActual: number; // sum of X-EnrichLayer-Credit-Cost (higher when a profile was fetched live)
  checkedAt: string;
}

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

// "sub.mailinator.com" matches "mailinator.com".
function inDomainSet(set: Set<string>, domain: string): boolean {
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) if (set.has(labels.slice(i).join("."))) return true;
  return false;
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith("." + domain);
}

const isAuthError = (err: unknown): boolean =>
  err instanceof KybVerificationError && (err.status === 401 || err.status === 403);

// Domain-level part of a /v3/email/validate answer, reusable for other addresses on the domain.
interface DomainVerdict { isDisposable: boolean; isConsumer: boolean }

const DOMAIN_CACHE_TTL_MS = 24 * 3600 * 1000;
const domainCache = new Map<string, { verdict: DomainVerdict; expires: number }>();

export function clearKybCaches(): void {
  domainCache.clear();
}

// Missing credentials are a deployment bug: always thrown, never downgraded to fail-open.
export class ConfigurationError extends Error {}

export class KybVerificationError extends Error {
  status: number;
  cachedProfileAgeSeconds: number | null;
  constructor(status: number, message: string, cachedProfileAgeSeconds: number | null = null) {
    super(message);
    this.status = status;
    this.cachedProfileAgeSeconds = cachedProfileAgeSeconds;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

interface ApiAnswer<T> { data: T | null; creditCost: number; stale: boolean }

function creditCostOf(res: Response): number {
  const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 404 -> data null (free). 429 retries twice (validation: never, it fails open); 5xx retries once.
// 409 on a profile (stored copy older than maxAgeSeconds, no fresh copy) is repeated once with
// maxAgeSeconds = cachedProfileAgeSeconds and marked stale.
async function callApi<T>(path: string, params: Record<string, string>): Promise<ApiAnswer<T>> {
  const apiKey = getApiKey();
  let query = { ...params };
  let stale = false;
  let serverRetries = 0;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${new URLSearchParams(query)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return { data: null, creditCost: 0, stale };
    if (res.status === 429) {
      if (path === "/v3/email/validate" || attempt >= 2) throw new KybVerificationError(429, `${path} -> HTTP 429`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (res.status >= 500 && serverRetries++ < 1) {
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    if (res.status === 409) {
      const body = (await res.json().catch(() => null)) as { cachedProfileAgeSeconds?: number } | null;
      const age = typeof body?.cachedProfileAgeSeconds === "number" ? body.cachedProfileAgeSeconds : null;
      if (age !== null && !stale) {
        stale = true;
        query = { ...query, maxAgeSeconds: String(age) };
        continue;
      }
      throw new KybVerificationError(409, `${path} -> HTTP 409`, age);
    }
    if (!res.ok) throw new KybVerificationError(res.status, `${path} -> HTTP ${res.status}`);
    return { data: (await res.json()) as T, creditCost: creditCostOf(res), stale };
  }
}

function normalizeHost(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const host = value.trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return host ? host : null;
}

// "https://uk.linkedin.com/company/Acme-Example/?trk=x" -> "linkedin.com/company/acme-example"
function normalizeCompanyUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const s = value.trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[?#]/)[0]
    ?.replace(/\/+$/, "") ?? "";
  const m = s.match(/(?:^|\.)linkedin\.com\/company\/([^/]+)/);
  if (m?.[1]) return `linkedin.com/company/${m[1]}`;
  return s || null;
}

// Only an entry with no endDate is verified current employment. A year-only end date ("2026") that
// is not in the past is plausible but ambiguous, so it is flagged "year_only_end_date".
function isYearOnlyFutureEnd(endDate: string | null | undefined): boolean {
  return typeof endDate === "string" && /^\d{4}$/.test(endDate) && Number(endDate) >= new Date().getUTCFullYear();
}

interface Experience { company?: { name?: string | null; url?: string | null } | null; title?: string | null; endDate?: string | null }
interface PersonProfile {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  slug?: { linkedin?: string | null } | null;
  experience?: Experience[] | null;
  meta?: { updatedAt?: string | null } | null;
}
interface ValidateAnswer {
  emailStatus?: string | null;
  isDisposable?: boolean | null;
  isConsumer?: boolean | null;
}
interface LogoHit { companyName?: string | null; domain?: { resolved?: string | null } | null; linkedinUrl?: string | null }
interface CompanyProfile {
  name?: string | null;
  websiteUrl?: string | null;
  foundedYear?: number | null;
  companyType?: string | null;
  location?: { country?: string | null; countryFullName?: string | null } | null;
  companySize?: { employeeCount?: number | null; range?: [number | null, number | null] | null } | null;
  meta?: { updatedAt?: string | null } | null;
}
interface ProspectAnswer { name?: string | null; emails?: { email?: string; validity?: string | null }[] | null }

const REVIEW_FLAGS = [
  "email_domain_mismatch", "website_domain_mismatch", "low_or_unverified_headcount",
  "applicant_employment_unverified", "disposable_check_rate_limited", "disposable_check_unavailable",
  "country_mismatch", "recently_founded", "email_ownership_unverified", "applicant_identity_name_only",
  "headcount_check_error", "employment_check_error", "year_only_end_date", "unknown_founded_year",
  "applicant_identity_self_reported", "stale_record",
];

export async function verifyBusinessApplicant(input: KybInput, opts: KybOptions = {}): Promise<KybResult> {
  const email = input.email.trim().toLowerCase();
  const checkedAt = new Date().toISOString();
  const flags: string[] = [];
  let creditsEstimated = 0;
  let creditsActual = 0;
  let domain: string | null = null;
  let company: KybResult["company"] = null;
  let applicant: KybResult["applicant"] = null;
  const flag = (f: string) => { if (!flags.includes(f)) flags.push(f); };
  const result = (decision: KybDecision): KybResult =>
    ({ email, domain, decision, flags, company, applicant, creditsEstimated, creditsActual, checkedAt });
  // Paid call: adds its stored-copy price on success and the charged header cost.
  const paid = async <T>(path: string, params: Record<string, string>): Promise<T | null> => {
    const r = await callApi<T>(path, params);
    if (r.data !== null) creditsEstimated += 1;
    creditsActual += r.creditCost;
    if (r.stale) flag("stale_record");
    return r.data;
  };

  // 1. Syntax (0 credits).
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    flag("invalid_email");
    return result("REJECT_OR_HOLD");
  }
  const emailDomain = normalizeHost(email.split("@")[1]) ?? "";
  domain = normalizeHost(input.companyDomain) ?? emailDomain;
  if (domain !== emailDomain) flag("email_domain_mismatch");

  // Free/disposable triage (0 credits).
  if (inDomainSet(DISPOSABLE_DOMAINS, emailDomain)) {
    flag("disposable_email");
    return result("REJECT_OR_HOLD");
  }
  if (inDomainSet(FREE_DOMAINS, emailDomain)) {
    flag("free_email");
    return result("REJECT_OR_HOLD");
  }

  // 2. Email validation (1 credit), skipped when the domain has a cached verdict.
  let verdict: DomainVerdict | null = null;
  const cached = domainCache.get(emailDomain);
  if (cached && cached.expires > Date.now()) verdict = cached.verdict;
  else {
    try {
      const v = await paid<ValidateAnswer>("/v3/email/validate", { email });
      if (v?.emailStatus === "invalid" || v?.emailStatus === "malformed") {
        flag("invalid_email");
        return result("REJECT_OR_HOLD");
      }
      if (typeof v?.isDisposable === "boolean" && typeof v?.isConsumer === "boolean") {
        verdict = { isDisposable: v.isDisposable, isConsumer: v.isConsumer };
        domainCache.set(emailDomain, { verdict, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
      } else flag("disposable_check_unavailable");
    } catch (err) {
      if (err instanceof ConfigurationError || isAuthError(err)) throw err;
      if (err instanceof KybVerificationError && err.status === 400) {
        flag("invalid_email");
        return result("REJECT_OR_HOLD");
      }
      if (err instanceof KybVerificationError && err.status === 429) {
        if (opts.allowRateLimitFailOpen === false) throw err;
        flag("disposable_check_rate_limited");
      } else flag("disposable_check_unavailable");
    }
  }
  if (verdict?.isDisposable) {
    flag("disposable_email");
    return result("REJECT_OR_HOLD");
  }
  if (verdict?.isConsumer) {
    flag("free_email");
    return result("REJECT_OR_HOLD");
  }

  // 3. Company by domain (free): keep the match whose domain.resolved is the domain.
  const logo = await callApi<LogoHit[]>("/v3/company/logo", { q: domain });
  creditsActual += logo.creditCost;
  const hit = (logo.data ?? []).find((h) => {
    const host = normalizeHost(h.domain?.resolved);
    return Boolean(h.linkedinUrl) && host !== null && hostMatches(host, domain ?? "");
  });
  if (!hit?.linkedinUrl) {
    flag("company_not_found");
    return result("REJECT_OR_HOLD");
  }
  const companyUrl = hit.linkedinUrl;

  // 4. Company profile + listed headcount (1 credit, 404 free). Auth errors (401/403) are rethrown;
  // other HTTP errors flag "headcount_check_error" and never lead to approval.
  const minEmployees = opts.minEmployees ?? 2;
  company = {
    name: hit.companyName ?? null,
    profileUrl: companyUrl,
    websiteDomain: null,
    foundedYear: null,
    companyType: null,
    country: null,
    verifiedEmployees: null,
    updatedAt: null,
  };
  let profile: CompanyProfile | null = null;
  try {
    profile = await paid<CompanyProfile>("/v3/company", { url: companyUrl });
    if (!profile) {
      flag("company_not_found");
      return result("REJECT_OR_HOLD");
    }
  } catch (err) {
    if (err instanceof ConfigurationError || isAuthError(err)) throw err;
    flag("headcount_check_error");
  }
  if (profile) {
    const n = profile.companySize?.employeeCount;
    company = {
      name: profile.name ?? company.name,
      profileUrl: companyUrl,
      websiteDomain: normalizeHost(profile.websiteUrl),
      foundedYear: typeof profile.foundedYear === "number" ? profile.foundedYear : null,
      companyType: profile.companyType ?? null,
      country: profile.location?.country ?? null,
      verifiedEmployees: typeof n === "number" ? n : null,
      updatedAt: profile.meta?.updatedAt ?? null,
    };
    if (!company.websiteDomain || !hostMatches(company.websiteDomain, domain)) flag("website_domain_mismatch");
    if (opts.expectedCountry) {
      const want = opts.expectedCountry.trim().toLowerCase();
      const names = [profile.location?.country, profile.location?.countryFullName].filter(Boolean).map((c) => String(c).toLowerCase());
      if (!names.includes(want)) flag("country_mismatch");
    }
    const minAgeDays = opts.minCompanyAgeDays
      ?? (opts.minFoundedAgeYears !== undefined ? opts.minFoundedAgeYears * 365 : undefined);
    if (minAgeDays !== undefined) {
      if (company.foundedYear === null) flag("unknown_founded_year");
      else {
        // Conservative: assume founding on Dec 31 of foundedYear.
        const ageDays = (Date.now() - Date.UTC(company.foundedYear, 11, 31)) / 86_400_000;
        if (ageDays < minAgeDays) flag("recently_founded");
      }
    }
  }
  if (company.verifiedEmployees === null || company.verifiedEmployees < minEmployees) flag("low_or_unverified_headcount");

  // 5. Applicant employment: the signup email, then the work-email fallback, then a supplied profile URL.
  let person: PersonProfile | null = null;
  let verificationMethod: VerificationMethod = "none";
  const tryStep = async (step: () => Promise<void>): Promise<void> => {
    try {
      await step();
    } catch (err) {
      if (err instanceof ConfigurationError || isAuthError(err)) throw err;
      flag("employment_check_error");
    }
  };
  await tryStep(async () => {
    person = await paid<PersonProfile>("/v3/person", { email }); // 1 on hit, 404 free
    if (person) verificationMethod = "email";
  });
  if (!person && input.firstName && input.lastName) {
    await tryStep(async () => {
      // No name + company lookup on v3: follow only a candidate whose validity is "valid".
      const prospect = await paid<ProspectAnswer>("/v3/email/prospect", {
        first_name: input.firstName ?? "", last_name: input.lastName ?? "", domain: domain ?? "", limit: "5",
      });
      const valid = (prospect?.emails ?? []).find((e) => e.validity === "valid" && typeof e.email === "string");
      if (!valid?.email) return; // catch-all or unverified candidates are never treated as the applicant's address
      person = await paid<PersonProfile>("/v3/person", { email: valid.email });
      if (person) {
        verificationMethod = "work_email_fallback";
        flag("applicant_identity_name_only"); // the caller-supplied name proves nothing about the mailbox
      }
    });
  }
  if (!person && input.profileUrl) {
    await tryStep(async () => {
      person = await paid<PersonProfile>("/v3/person", { profile: input.profileUrl ?? "" });
      if (person) {
        verificationMethod = "profile_url";
        flag("applicant_identity_self_reported");
      }
    });
  }

  // 6. Current role: an experience[] entry at the company URL with no endDate.
  const found = person as PersonProfile | null;
  const companyKey = normalizeCompanyUrl(companyUrl);
  const atCompany = (found?.experience ?? []).filter((exp) =>
    companyKey !== null && normalizeCompanyUrl(exp.company?.url) === companyKey);
  let currentRole = atCompany.find((exp) => !exp.endDate);
  if (!currentRole) {
    currentRole = atCompany.find((exp) => isYearOnlyFutureEnd(exp.endDate));
    if (currentRole) flag("year_only_end_date");
  }
  const verifiedAtCompany = currentRole !== undefined;
  const fullName = found?.fullName
    ?? ([found?.firstName, found?.lastName].filter(Boolean).join(" ") || null);
  const slug = found?.slug?.linkedin;
  applicant = {
    name: fullName,
    title: currentRole?.title ?? null,
    profileUrl: slug ? `https://www.linkedin.com/in/${slug}` : verificationMethod === "profile_url" ? input.profileUrl ?? null : null,
    verifiedAtCompany,
    verificationMethod,
    updatedAt: found?.meta?.updatedAt ?? null,
  };
  if (!verifiedAtCompany) flag("applicant_employment_unverified");
  if (input.emailOwnershipVerified !== true) flag("email_ownership_unverified");

  // 7. Decision: 0 listed employees plus a domain mismatch is an impersonation signal.
  if (company.verifiedEmployees === 0 && (flags.includes("email_domain_mismatch") || flags.includes("website_domain_mismatch"))) {
    return result("REJECT_OR_HOLD");
  }
  if (flags.some((f) => REVIEW_FLAGS.includes(f))) return result("MANUAL_REVIEW");
  return result("AUTO_APPROVE");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const email = process.argv[2];
  if (email) {
    verifyBusinessApplicant({ email, companyDomain: process.argv[3], emailOwnershipVerified: process.env.KYB_EMAIL_VERIFIED === "1" })
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
