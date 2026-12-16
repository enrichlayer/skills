// KYB company + applicant corroboration using Enrich Layer.
//
// COMPLIANCE CAVEAT: Enrich Layer provides commercial entity and employment corroboration signals
// (domain/web presence, verified headcount, founding year, applicant employment verification).
// It is NOT a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or
// PEP/AML screening provider, and must complement -- never replace -- regulated KYB/AML/KYC checks.
//
// Flow: syntax -> local free/disposable lists -> 24h domain cache -> 0-credit disposable check
// (HTTP 429 fails open with a risk flag) -> company lookup (3 cr, charged on null) -> verified
// headcount (1 cr) -> reverse email (4 cr on hit, 0 on null) -> optional person lookup (3 cr on hit).
// Typical corporate check: 8 credits; free/disposable/invalid emails: 0 credits.
// AUTO_APPROVE requires input.emailOwnershipVerified === true (mailbox control proven via OTP, magic
// link, or OAuth) and a reverse-email match; a name-only person lookup caps at MANUAL_REVIEW.
// Runs directly on Node 22.18+ (`node file.ts`) and Node 26 `node --strip-types`; importing it has
// no side effects. Requires ENRICHLAYER_API_KEY (read at call time).

import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";

export type KybDecision = "AUTO_APPROVE" | "MANUAL_REVIEW" | "REJECT_OR_HOLD";

export interface KybInput {
  email: string;
  companyDomain?: string; // claimed company domain; defaults to the email domain
  firstName?: string; // with lastName, enables the person-lookup fallback
  lastName?: string;
  // true only after the caller proved mailbox control (OTP, magic link, or OAuth). Without it the
  // decision is capped at MANUAL_REVIEW ("email_ownership_unverified").
  emailOwnershipVerified?: boolean;
}

export interface KybOptions {
  minEmployees?: number; // default 2
  minCompanyAgeDays?: number; // companies founded fewer than this many days ago get "recently_founded"
  minFoundedAgeYears?: number; // SKILL.md `min_founded_age_years`; converted to days (365 per year)
  expectedCountry?: string; // compared case-insensitively with the company's HQ country
  // SKILL.md `allow_rate_limit_fail_open` (default true): on /disposable-email HTTP 429 continue with
  // "disposable_check_rate_limited" (at best MANUAL_REVIEW). false rethrows the 429.
  allowRateLimitFailOpen?: boolean;
}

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
    verifiedEmployees: number | null;
  } | null;
  applicant: {
    name: string | null;
    title: string | null;
    profileUrl: string | null;
    verifiedAtCompany: boolean;
    verificationMethod: "reverse_email" | "person_lookup" | "none";
  } | null;
  creditsEstimated: number;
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

interface DisposableVerdict { is_disposable_email: boolean; is_free_email: boolean }

const DOMAIN_CACHE_TTL_MS = 24 * 3600 * 1000;
const domainCache = new Map<string, { verdict: DisposableVerdict; expires: number }>();

export function clearKybCaches(): void {
  domainCache.clear();
}

// Missing credentials are a deployment bug: always thrown, never downgraded to fail-open.
export class ConfigurationError extends Error {}

export class KybVerificationError extends Error {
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

async function callApi<T>(path: string, params: Record<string, string>): Promise<T | null> {
  const apiKey = getApiKey();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return null;
    if (res.status === 429) {
      // The disposable check (~2 calls / 30s) is not worth waiting on; other endpoints retry twice.
      if (path === "/disposable-email" || attempt >= 2) throw new KybVerificationError(429, `${path} -> HTTP 429`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new KybVerificationError(res.status, `${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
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

interface DateParts { day?: number | null; month?: number | null; year?: number | null }

// Only ends_at == null is verified current employment. A future year-only placeholder
// ({day: 31, month: 12}) is plausible but ambiguous, so it is flagged "year_only_end_date".
function isYearOnlyFutureEnd(endsAt: DateParts | null | undefined): boolean {
  if (!endsAt) return false;
  const year = endsAt.year ?? null;
  return endsAt.day === 31 && endsAt.month === 12 && year !== null && year >= new Date().getUTCFullYear();
}

interface Experience { company_linkedin_profile_url?: string | null; title?: string | null; ends_at?: DateParts | null }
interface PersonProfile {
  full_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  public_identifier?: string | null;
  experiences?: Experience[] | null;
}
interface PersonHit { url?: string | null; linkedin_profile_url?: string | null; profile?: PersonProfile | null }
interface CompanyHit {
  url?: string | null;
  profile?: {
    name?: string | null;
    website?: string | null;
    founded_year?: number | null;
    company_type?: string | null;
    hq?: { country?: string | null } | null;
  } | null;
}

const REVIEW_FLAGS = [
  "email_domain_mismatch", "website_domain_mismatch", "low_or_unverified_headcount",
  "applicant_employment_unverified", "disposable_check_rate_limited", "disposable_check_unavailable",
  "country_mismatch", "recently_founded", "email_ownership_unverified", "applicant_identity_name_only",
  "headcount_check_error", "employment_check_error", "year_only_end_date", "unknown_founded_year",
];

export async function verifyBusinessApplicant(input: KybInput, opts: KybOptions = {}): Promise<KybResult> {
  const email = input.email.trim().toLowerCase();
  const checkedAt = new Date().toISOString();
  const flags: string[] = [];
  let creditsEstimated = 0;
  let domain: string | null = null;
  let company: KybResult["company"] = null;
  let applicant: KybResult["applicant"] = null;
  const result = (decision: KybDecision): KybResult =>
    ({ email, domain, decision, flags, company, applicant, creditsEstimated, checkedAt });

  // 1. Syntax (0 credits).
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    flags.push("invalid_email");
    return result("REJECT_OR_HOLD");
  }
  const emailDomain = normalizeHost(email.split("@")[1]) ?? "";
  // 2. Target domain.
  domain = normalizeHost(input.companyDomain) ?? emailDomain;
  if (domain !== emailDomain) flags.push("email_domain_mismatch");

  // 3. Free/disposable triage (0 credits).
  if (inDomainSet(DISPOSABLE_DOMAINS, emailDomain)) {
    flags.push("disposable_email");
    return result("REJECT_OR_HOLD");
  }
  if (inDomainSet(FREE_DOMAINS, emailDomain)) {
    flags.push("free_email");
    return result("REJECT_OR_HOLD");
  }
  let verdict: DisposableVerdict | null = null;
  const cached = domainCache.get(emailDomain);
  if (cached && cached.expires > Date.now()) verdict = cached.verdict;
  else {
    try {
      verdict = await callApi<DisposableVerdict>("/disposable-email", { email });
      if (verdict) domainCache.set(emailDomain, { verdict, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
      else flags.push("disposable_check_unavailable");
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      if (err instanceof KybVerificationError && err.status === 429 && opts.allowRateLimitFailOpen !== false) flags.push("disposable_check_rate_limited");
      else throw err;
    }
  }
  if (verdict?.is_disposable_email) {
    flags.push("disposable_email");
    return result("REJECT_OR_HOLD");
  }
  if (verdict?.is_free_email) {
    flags.push("free_email");
    return result("REJECT_OR_HOLD");
  }

  // 4. Company lookup (3 credits, charged even on null).
  creditsEstimated += 3;
  const hit = await callApi<CompanyHit>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" });
  if (!hit?.url) {
    flags.push("company_not_found");
    return result("REJECT_OR_HOLD");
  }
  const profile = hit.profile ?? null;
  const foundedYear = typeof profile?.founded_year === "number" ? profile.founded_year : null;
  const country = profile?.hq?.country ?? null;
  const websiteDomain = normalizeHost(profile?.website);
  company = {
    name: profile?.name ?? null,
    profileUrl: hit.url,
    websiteDomain,
    foundedYear,
    companyType: profile?.company_type ?? null,
    country,
    verifiedEmployees: null,
  };
  if (!websiteDomain || !hostMatches(websiteDomain, domain)) flags.push("website_domain_mismatch");
  if (opts.expectedCountry && (!country || country.toLowerCase() !== opts.expectedCountry.trim().toLowerCase())) {
    flags.push("country_mismatch");
  }
  const minAgeDays = opts.minCompanyAgeDays
    ?? (opts.minFoundedAgeYears !== undefined ? opts.minFoundedAgeYears * 365 : undefined);
  if (minAgeDays !== undefined) {
    if (foundedYear === null) flags.push("unknown_founded_year");
    else {
      // Conservative: assume founding on Dec 31 of founded_year.
      const ageDays = (Date.now() - Date.UTC(foundedYear, 11, 31)) / 86_400_000;
      if (ageDays < minAgeDays) flags.push("recently_founded");
    }
  }

  // 5. Verified headcount (1 credit). Auth errors (401/403) are rethrown; other HTTP errors flag
  // "headcount_check_error" and never lead to approval.
  creditsEstimated += 1;
  const minEmployees = opts.minEmployees ?? 2;
  try {
    const count = await callApi<{ verified_employee_count?: number | null }>("/company/employees/count", {
      url: hit.url, use_cache: "if-present", coy_name_match: "exclude",
    });
    const n = count?.verified_employee_count;
    company.verifiedEmployees = typeof n === "number" ? n : null;
  } catch (err) {
    if (err instanceof ConfigurationError || isAuthError(err)) throw err;
    flags.push("headcount_check_error");
  }
  if (company.verifiedEmployees === null || company.verifiedEmployees < minEmployees) {
    flags.push("low_or_unverified_headcount");
  }

  // 6. Applicant employment: reverse email (4 on hit, 0 on null), then optional person lookup.
  let personProfile: PersonProfile | null = null;
  let personUrl: string | null = null;
  let verificationMethod: "reverse_email" | "person_lookup" | "none" = "none";
  try {
    const rev = await callApi<PersonHit>("/profile/resolve/email", {
      email, lookup_depth: "superficial", enrich_profile: "enrich",
    });
    personProfile = rev?.profile ?? null;
    // Billed whenever a hit comes back, even if only the URL is returned.
    if (rev) creditsEstimated += 4;
    if (personProfile) {
      verificationMethod = "reverse_email";
      personUrl = rev?.url ?? rev?.linkedin_profile_url
        ?? (personProfile.public_identifier ? `https://www.linkedin.com/in/${personProfile.public_identifier}` : null);
    }
  } catch (err) {
    if (err instanceof ConfigurationError || isAuthError(err)) throw err;
    flags.push("employment_check_error");
  }
  if (!personProfile && input.firstName && input.lastName) {
    try {
      const res = await callApi<PersonHit>("/profile/resolve", {
        first_name: input.firstName, last_name: input.lastName, company_domain: domain,
        similarity_checks: "skip", enrich_profile: "enrich",
      });
      if (res?.url || res?.profile) {
        creditsEstimated += 3;
        verificationMethod = "person_lookup";
        personProfile = res.profile ?? null;
        personUrl = res.url ?? res.linkedin_profile_url ?? null;
        // Name-only match: the caller-supplied name proves nothing about who controls the email.
        flags.push("applicant_identity_name_only");
      }
    } catch (err) {
      if (err instanceof ConfigurationError || isAuthError(err)) throw err;
      if (!flags.includes("employment_check_error")) flags.push("employment_check_error");
    }
  }
  const companyKey = normalizeCompanyUrl(hit.url);
  const atCompany = (personProfile?.experiences ?? []).filter((exp) =>
    companyKey !== null && normalizeCompanyUrl(exp.company_linkedin_profile_url) === companyKey);
  let currentRole = atCompany.find((exp) => exp.ends_at == null);
  if (!currentRole) {
    currentRole = atCompany.find((exp) => isYearOnlyFutureEnd(exp.ends_at));
    if (currentRole) flags.push("year_only_end_date");
  }
  const verifiedAtCompany = currentRole !== undefined;
  const fullName = personProfile?.full_name
    ?? ([personProfile?.first_name, personProfile?.last_name].filter(Boolean).join(" ") || null);
  applicant = {
    name: fullName,
    title: currentRole?.title ?? null,
    profileUrl: personUrl,
    verifiedAtCompany,
    verificationMethod,
  };
  if (!verifiedAtCompany) flags.push("applicant_employment_unverified");
  if (input.emailOwnershipVerified !== true) flags.push("email_ownership_unverified");

  // 7. Decision: 0 verified employees plus a domain mismatch is an impersonation signal.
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
