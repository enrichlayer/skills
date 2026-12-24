---
name: kyb-company-verification
description: Corroborate a business applicant's company and employment from their signup email — free/disposable email triage, company existence and website match, listed headcount, and applicant employment — returning AUTO_APPROVE, MANUAL_REVIEW, or REJECT_OR_HOLD (about 3 credits per corporate check; name-only person lookup is capped at manual review). Use for fintech, marketplace, or B2B onboarding "KYB checks", "verify this business signup", or "is this applicant really employed at this company". Complements, never replaces, regulated KYB/AML/KYC.
---

# KYB Company Verification

> **Compliance caveat:** Enrich Layer provides **commercial entity and employment corroboration signals** (domain/web presence, listed headcount, founding year, applicant employment). It is **NOT** a government corporate registry, beneficial-ownership filing, sanctions/OFAC list, or PEP/AML screening provider. Use this skill to complement — never replace — regulated KYB/AML/KYC checks.

Triage a business applicant's email locally for 0 credits, validate it, then corroborate the company (domain match, website host match, listed headcount) and the applicant's current employment there, and return a deterministic decision with flags. A runnable zero-dependency TypeScript implementation lives in `snippets/kyb-verify.ts`.

When the email itself does not resolve to a profile, the name fallback goes through `enrichlayer_work_contact_find` on the company domain and only follows a candidate whose `validity` is `"valid"`. If that fails, for example on a catch-all domain, a reviewer can search by name and company (see [Finding people](#finding-people)). The applicant can instead supply their own profile URL (`profile_url`), which is self-reported evidence and capped at `MANUAL_REVIEW`. `enrichlayer_credits_check` reads the remaining balance for free; batches still get an estimate and a confirmation.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `email` | Yes | — | Business applicant's signup email |
| `domain` | No | email domain | Claimed company domain; a mismatch with the email domain is flagged |
| `email_ownership_verified` | No | `false` | `true` only after the applicant proved mailbox control (OTP, magic link, or OAuth). Otherwise flag `email_ownership_unverified` → at best `MANUAL_REVIEW`. Snippet: `emailOwnershipVerified` |
| `first_name` / `last_name` | No | none | Enables the work-email fallback when the email does not resolve to a profile. A match found this way flags `applicant_identity_name_only` → at best `MANUAL_REVIEW`. Snippet: `firstName` / `lastName` |
| `profile_url` | No | none | Applicant-supplied profile URL, used only when the email and name fallback both miss. A match flags `applicant_identity_self_reported` → at best `MANUAL_REVIEW`. Snippet: `profileUrl` |
| `min_employees` | No | `2` | Minimum `companySize.employeeCount` for auto-approval. Snippet: `minEmployees` |
| `min_founded_age_years` | No | none | Younger entities (age counted from Dec 31 of `foundedYear`) get `recently_founded`; no `foundedYear` on file gets `unknown_founded_year`. Snippet: `minFoundedAgeYears` (or `minCompanyAgeDays`) |
| `expected_country` | No | none | Compared case-insensitively with `location.country` / `location.countryFullName` of the HQ; mismatch or not on file → `country_mismatch`. Snippet: `expectedCountry` |
| `allow_rate_limit_fail_open` | No | `true` | On `enrichlayer_contact_validate` HTTP 429, continue with `disposable_check_rate_limited` (never auto-approve). `false` stops with the 429 error. Distinct from a local disposable/free match, which always rejects. Snippet: `allowRateLimitFailOpen` |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Step | Tool | Cost |
|---|---|---|
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| 1 | local syntax + free/disposable lists | **0** |
| 2 | `enrichlayer_contact_validate(email=...)` | **1** (skip when the domain has a verdict in the 24h cache) |
| 3 | `enrichlayer_company_logo_search(q=<domain>)` | **0** |
| 4 | `enrichlayer_company_enrich(url=...)` | **1** (no sections; 0 on 404) |
| 5 | `enrichlayer_people_profile_enrich(email=...)` | **1 on hit, 0 on 404** |
| 5b | `enrichlayer_work_contact_find(first_name=..., last_name=..., domain=..., limit=5)` then `enrichlayer_people_profile_enrich(email=<valid candidate>)` | **1 + 1** (0 when the person is not found) |
| 5c | `enrichlayer_people_profile_enrich(profile=<profile_url>)` | **1** (0 on 404) |

Estimate (stored copies): **0 credits** for an invalid, free, or disposable email caught locally; **1** when `enrichlayer_contact_validate` rejects it or no company matches the domain; **3** for a typical corporate check (1 + 1 + 1); up to **4** with a fallback (1 + 1 + 0 for the email miss + 1 for `enrichlayer_work_contact_find` + 1 for the one person profile that hits; the `profile_url` route also tops out at 4). Worst case: **+9 per profile fetched live** (one not refreshed in the last 30 days); at most one company and one person profile are charged per check, so a typical check can reach 21 and a fallback check 22. Batch onboarding queues: quote the estimate and the live-fetch worst case, and wait for confirmation before more than five paid calls or above 20 credits (e.g. 3+ applicants). Report the actual total as the sum of `creditCost`.

## Workflow

1. **Syntax + local triage (0 credits).** Reject invalid syntax (`invalid_email`). Lowercase the email domain; if it is in the local disposable or free list → `REJECT_OR_HOLD` (`disposable_email` / `free_email`), no tool calls. If `domain` differs from the email domain, flag `email_domain_mismatch`.
2. **Email validation (1 credit).** If the domain is not in the 24h cache: `enrichlayer_contact_validate(email="<email>")`. `isDisposable` → `disposable_email`, `isConsumer` → `free_email`, both `REJECT_OR_HOLD`. `emailStatus` `invalid` or `malformed` → `invalid_email` (`REJECT_OR_HOLD`). No verdict returned → `disposable_check_unavailable`. On HTTP 429 fail open with `disposable_check_rate_limited` (decision at best `MANUAL_REVIEW`); do not cache that.
3. **Company by domain (0 credits).** `enrichlayer_company_logo_search(q="<domain>")`. Keep the match whose `domain.resolved` equals `domain`; none → `REJECT_OR_HOLD` with `company_not_found`. Take its `linkedinUrl` as the company URL.
4. **Company profile + headcount (1 credit).** `enrichlayer_company_enrich(url="<company_url>")`. A 404 → `company_not_found` (free). Read `name`, `websiteUrl`, `foundedYear`, `companyType`, `location` (`type: "hq"`), `companySize.employeeCount`, `companySize.range`, `meta.updatedAt`. Normalize the `websiteUrl` host; if it is neither `domain` nor a subdomain of it (`host === domain || host.endsWith("." + domain)`, so `news.acme.example` matches `acme.example`) → `website_domain_mismatch`. With `min_founded_age_years`: age from Dec 31 of `foundedYear` → `recently_founded`; no `foundedYear` → `unknown_founded_year`. `companySize.employeeCount` not on file or `< min_employees` → `low_or_unverified_headcount` (a listed count of 0 suggests a shell; "not on file" is unverified, not 0). HTTP 5xx → `headcount_check_error`.
5. **Applicant employment (0–2 credits).**
   - `enrichlayer_people_profile_enrich(email="<email>")`. A 404 is free and means no profile is linked to the address.
   - On a miss with `first_name` + `last_name`: `enrichlayer_work_contact_find(first_name="<first_name>", last_name="<last_name>", domain="<domain>", limit=5)`. Only a candidate with `validity: "valid"` is followed: `enrichlayer_people_profile_enrich(email="<candidate>")`, labelled "resolved via work email" and flagged `applicant_identity_name_only`. `catchall`, `invalid` or unverified candidates are never looked up as the applicant's address; on a catch-all domain the fallback ends here. After that, a reviewer can search by name and company (see [Finding people](#finding-people)). The skill does not guess profile URLs or usernames.
   - Still a miss and `profile_url` was supplied: `enrichlayer_people_profile_enrich(profile="<profile_url>")`, flagged `applicant_identity_self_reported`.
   - HTTP 5xx on any of these → `employment_check_error`.
6. **Verify `experience[]`.** Normalize company URLs (lowercase, strip protocol, `www.`, query/hash, trailing slash; compare `/company/<slug>`). Require an entry whose `company.url` matches the company URL with no `endDate`. An `endDate` that is year-only (`YYYY`) and not in the past is reported but flagged `year_only_end_date` (never auto-approved). Same-name companies at another URL do not count. Otherwise flag `applicant_employment_unverified`. Report `title` and `meta.updatedAt`; never quote `about` verbatim.
7. **Decide (deterministic):**
   - `REJECT_OR_HOLD` — `invalid_email`, `disposable_email`, `free_email`, `company_not_found`, or `companySize.employeeCount == 0` combined with `email_domain_mismatch` / `website_domain_mismatch` (impersonation signal).
   - `MANUAL_REVIEW` — any of `email_domain_mismatch`, `website_domain_mismatch`, `low_or_unverified_headcount`, `applicant_employment_unverified`, `disposable_check_rate_limited`, `disposable_check_unavailable`, `country_mismatch`, `recently_founded`, `unknown_founded_year`, `email_ownership_unverified`, `applicant_identity_name_only`, `applicant_identity_self_reported`, `headcount_check_error`, `employment_check_error`, `year_only_end_date`, `stale_record` (data served after a 409 with an older copy).
   - `AUTO_APPROVE` — none of the above: mailbox control verified by the caller, corporate email, company found, website host matches, `companySize.employeeCount` ≥ `min_employees`, applicant confirmed by `enrichlayer_people_profile_enrich(email=...)` on the signup email with an ongoing `experience[]` entry at the company URL.

**Mailbox-control precondition:** this skill never proves the applicant owns the email. Verify the mailbox (OTP, magic link, or OAuth) before calling with `email_ownership_verified=true`; otherwise anyone can type a real employee's address and inherit their employment record.

### Finding people

Use this in step 5 when the applicant's email does not resolve to a profile, in a reviewed run (not in the bundled snippet, which follows a valid work email only). People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Use the applicant's stated name and the verified company only. A match shows that a person with this name works there, not that the applicant is that person: it flags `applicant_identity_name_only` and is capped at `MANUAL_REVIEW`, like the other name fallback. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches or none: `applicant_employment_unverified`. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```
KYB corroboration — jane@acme.example — checked 2026-12-16
Decision: AUTO_APPROVE
Company: Acme (acme.example) · linkedin.com/company/acme-example · founded 2015 · Privately Held · HQ US · employees listed 142 (record updated 2026-12-02)
Applicant: Jane Doe — Head of Finance (current, via email lookup; record updated 2026-11-28)
Flags: none
Credits: 3 actual (estimate 3; worst case 21 if both profiles were fetched live)
Note: commercial corroboration only — not a registry, sanctions, PEP, or AML screen.
```

JSON shape (field names as in `snippets/kyb-verify.ts`): `{ email, domain, decision, flags[], company{ name, profileUrl, websiteDomain, foundedYear, companyType, country, verifiedEmployees, updatedAt }, applicant{ name, title, profileUrl, verifiedAtCompany, verificationMethod, updatedAt }, creditsEstimated, creditsActual, checkedAt }`. `verifiedEmployees` is `companySize.employeeCount`; `updatedAt` is `meta.updatedAt`; `verificationMethod` is `email`, `work_email_fallback`, `profile_url`, or `none`; `creditsActual` is the sum of the `X-EnrichLayer-Credit-Cost` response headers.

## Error Handling

- **400**: bad parameter (malformed email, URL or domain). Fix the input; for the applicant email, `invalid_email`. Not charged.
- **401**: missing or revoked key — a hard configuration error, never downgraded to fail-open or reported as applicant risk.
- **403**: out of credits or no access — stop, report the checks that finished and the credits spent; never reported as applicant risk.
- **404**: free. On `enrichlayer_company_enrich` → `company_not_found`; on `enrichlayer_people_profile_enrich` → move to the next fallback, then `applicant_employment_unverified`. `enrichlayer_work_contact_find` with no person found costs 0.
- **409**: a fresh copy could not be fetched and the stored one is older than `maxAgeSeconds`. Retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, label the record's age and flag `stale_record`. Not charged.
- **429**: on `enrichlayer_contact_validate`, fail open with `disposable_check_rate_limited` (or stop when `allow_rate_limit_fail_open=false`); elsewhere retry up to 2 times with exponential backoff, then error.
- **5xx**: retry once; then `headcount_check_error` (company profile) or `employment_check_error` (person lookups) → `MANUAL_REVIEW`, never treated as low headcount or unemployment.
- **Live fetch timeouts**: a profile fetched live can take minutes; on a client timeout, treat as 5xx for that step.
- **Never** present results as sanctions, PEP, registry, or beneficial-ownership clearance.
