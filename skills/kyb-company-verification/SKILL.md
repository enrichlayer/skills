---
name: kyb-company-verification
description: Corroborate a business applicant's company and employment from their signup email — disposable/free email triage, company existence and website match, verified headcount, and applicant employment — returning AUTO_APPROVE, MANUAL_REVIEW, or REJECT_OR_HOLD. Use for fintech, marketplace, or B2B onboarding "KYB checks", "verify this business signup", or "is this applicant really employed at this company". Complements, never replaces, regulated KYB/AML/KYC.
---

# KYB Company Verification

> **Compliance caveat:** Enrich Layer provides **commercial entity and employment corroboration signals** (domain/web presence, verified headcount, founding year, applicant employment). It is **NOT** a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or PEP/AML screening provider. Use this skill to complement — never replace — regulated KYB/AML/KYC checks.

Triage a business applicant's email for free, 0 credits, then corroborate the company (lookup, website host match, verified headcount) and the applicant's current employment there, and return a deterministic decision with flags. A runnable zero-dependency TypeScript implementation lives in `snippets/kyb-verify.ts`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `email` | Yes | — | Business applicant's signup email |
| `domain` | No | email domain | Claimed company domain; a mismatch with the email domain is flagged |
| `email_ownership_verified` | No | `false` | `true` only after the applicant proved mailbox control (OTP, magic link, or OAuth). Otherwise flag `email_ownership_unverified` → at best `MANUAL_REVIEW`. Snippet: `emailOwnershipVerified` |
| `first_name` / `last_name` | No | none | Enables person-lookup fallback when reverse email misses. A name-only match flags `applicant_identity_name_only` → at best `MANUAL_REVIEW` |
| `min_employees` | No | `2` | Minimum `verified_employee_count` for auto-approval. Snippet: `minEmployees` |
| `min_founded_age_years` | No | none | Younger entities (age counted from Dec 31 of `founded_year`) get `recently_founded`; unknown `founded_year` gets `unknown_founded_year`. Snippet: `minFoundedAgeYears` (or `minCompanyAgeDays`) |
| `expected_country` | No | none | Compared case-insensitively with `hq.country`; mismatch or missing → `country_mismatch`. Snippet: `expectedCountry` |
| `allow_rate_limit_fail_open` | No | `true` | On disposable-check HTTP 429, continue the paid checks with `disposable_check_rate_limited` (never auto-approve). `false` stops with the 429 error. Distinct from a local disposable/free match, which always rejects. Snippet: `allowRateLimitFailOpen` |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Step | Tool | Cost |
|---|---|---|
| 1 | `enrich_disposable_email` | **0** (~2 calls / 30s; check local free/disposable lists and 24h domain cache first) |
| 2 | `enrich_company_lookup` with `enrich_profile="enrich"` | **3** (charged even on null) |
| 3 | `enrich_employee_count` with `use_cache="if-present"` | **1** |
| 4 | `enrich_reverse_email` with `lookup_depth="superficial"`, `enrich_profile="enrich"` | **4 on hit, 0 on null** |
| 4b | `enrich_person_lookup` fallback with `similarity_checks="skip"`, `enrich_profile="enrich"` | **3 on hit, 0 on null** |

Estimate: **0 credits** for an invalid, free, or disposable email (rejected locally or via the free check); **8 credits** for a typical corporate check (3 + 1 + 4); up to **11** with the person-lookup fallback. Batch onboarding queues: call `enrich_credit_balance()` first and confirm when the worst case exceeds 20 credits (e.g. 3+ applicants).

## Workflow

1. **Syntax + local triage (0 credits).** Reject invalid syntax (`invalid_email`). Lowercase the email domain; if it is in the local disposable or free list → `REJECT_OR_HOLD` (`disposable_email` / `free_email`). If `domain` differs from the email domain, flag `email_domain_mismatch`.
2. **Disposable check (0 credits).** If the domain is not in the 24h cache: `enrich_disposable_email(email="<email>")`. `is_disposable_email` or `is_free_email` → `REJECT_OR_HOLD`. On HTTP 429 fail open with flag `disposable_check_rate_limited` (decision can be at best `MANUAL_REVIEW`).
3. **Company lookup (3 credits).** `enrich_company_lookup(company_domain="<domain>", enrich_profile="enrich")`. No `url` → `REJECT_OR_HOLD` with `company_not_found`. Read `url`, `profile.website`, `founded_year`, `company_size`, `hq.country`, `company_type`, `acquisitions`. If the normalized `profile.website` host is neither `domain` nor a subdomain of it (`news.acme.example` matches `acme.example`) → `website_domain_mismatch`. With `min_founded_age_years`: age from Dec 31 of `founded_year` → `recently_founded`; no `founded_year` → `unknown_founded_year`.
4. **Headcount (1 credit).** `enrich_employee_count(url="<company_url>", use_cache="if-present", coy_name_match="exclude")` → `verified_employee_count`. Null or `< min_employees` → `low_or_unverified_headcount` (0 suggests a shell). HTTP 401/403 stops the check (key problem, not applicant risk); other HTTP errors flag `headcount_check_error`.
5. **Applicant employment (0–4 credits).** `enrich_reverse_email(email="<email>", lookup_depth="superficial", enrich_profile="enrich")`. On a miss with `first_name` + `last_name`: `enrich_person_lookup(first_name="<first_name>", last_name="<last_name>", company_domain="<domain>", similarity_checks="skip", enrich_profile="enrich")`. Reverse email bills 4 credits whenever a hit returns (even URL-only). A person-lookup match is name-only evidence → `applicant_identity_name_only`. HTTP 401/403 stops the check; other HTTP errors flag `employment_check_error`.
6. **Verify `experiences[]`.** Normalize LinkedIn company URLs (lowercase, strip protocol, `www.`, query/hash, trailing slash; compare `/company/<slug>`). Require an entry matching the company URL with `ends_at == null`. A future year-only `{day: 31, month: 12}` `ends_at` is reported but flagged `year_only_end_date` (never auto-approved). Otherwise flag `applicant_employment_unverified`. Report the title; never quote `summary` verbatim.
7. **Decide (deterministic):**
   - `REJECT_OR_HOLD` — `invalid_email`, `disposable_email`, `free_email`, `company_not_found`, or `verified_employee_count == 0` combined with `email_domain_mismatch` / `website_domain_mismatch` (impersonation signal).
   - `MANUAL_REVIEW` — any of `email_domain_mismatch`, `website_domain_mismatch`, `low_or_unverified_headcount`, `applicant_employment_unverified`, `disposable_check_rate_limited`, `disposable_check_unavailable` (check returned no verdict), `country_mismatch`, `recently_founded`, `unknown_founded_year`, `email_ownership_unverified`, `applicant_identity_name_only`, `headcount_check_error`, `employment_check_error`, `year_only_end_date`.
   - `AUTO_APPROVE` — none of the above: mailbox control verified by the caller, corporate email, company found, website host matches, headcount ≥ `min_employees`, applicant confirmed by reverse email with `ends_at == null` at the company URL.

**Mailbox-control precondition:** this skill never proves the applicant owns the email. Verify the mailbox (OTP, magic link, or OAuth) before calling with `email_ownership_verified=true`; otherwise anyone can type a real employee's address and inherit their employment record.

## Output Format

```
KYB corroboration — jane@acme.example — checked 2026-12-16
Decision: AUTO_APPROVE
Company: Acme (acme.example) · linkedin.com/company/acme-example · founded 2015 · privately held · HQ US · verified employees 142
Applicant: Jane Doe — Head of Finance (current, via reverse_email)
Flags: none
Credits: 8
Note: commercial corroboration only — not a registry, sanctions, PEP, or AML screen.
```

JSON shape (matches `snippets/kyb-verify.ts`): `{ email, domain, decision, flags[], company{ name, profileUrl, websiteDomain, foundedYear, companyType, country, verifiedEmployees }, applicant{ name, title, profileUrl, verifiedAtCompany, verificationMethod }, creditsEstimated, checkedAt }`.

## Error Handling

- **Missing API key**: always a hard error (`ConfigurationError`) — never downgraded to fail-open.
- **HTTP 401 / 403 on any paid step**: rethrown (revoked key or no credits) — never reported as applicant risk.
- **Timeouts**: every request aborts after 30 s (`AbortSignal.timeout`).
- **Disposable check HTTP 429**: fail open with `disposable_check_rate_limited` → at best `MANUAL_REVIEW`; do not cache the verdict.
- **Other HTTP 429**: retry up to 2 times with exponential backoff, then error.
- **Company lookup null**: 3 credits are still charged; `REJECT_OR_HOLD` with `company_not_found`.
- **`enrich_employee_count` null**: unverified headcount → `MANUAL_REVIEW`. HTTP 4xx/5xx (other than 401/403): `headcount_check_error` → `MANUAL_REVIEW`.
- **Reverse email / person lookup null**: 0 credits with `superficial` / `similarity_checks="skip"`; flag `applicant_employment_unverified`.
- **Never** present results as sanctions, PEP, registry, or beneficial-ownership clearance.
