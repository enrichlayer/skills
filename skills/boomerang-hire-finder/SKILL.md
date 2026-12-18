---
name: boomerang-hire-finder
description: Find warm re-hire ("boomerang") candidates among a company's alumni who left 6–36 months ago, grew into bigger roles elsewhere, and now sit at employers whose headcount is flat or shrinking. Use when asked to "find boomerang hires", "which ex-employees could we re-hire", "source our alumni", or "who left us and might come back".
---

# Boomerang Hire Finder

Start from your own alumni list (or discover alumni by person search), verify each alum's departure window and current role from `experiences[]`, then check their current employer's 6-month headcount trajectory so recruiters can prioritize warm re-hire candidates whose new company is flat or contracting.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Customer's company LinkedIn URL, domain, or name |
| `alumni_urls` | Recommended | none | **Primary input:** LinkedIn profile URLs of known alumni (from your HRIS/ATS) — 1 credit each |
| `country` | Fallback only | — | ISO 3166-1 alpha-2; required by `enrich_person_search` when discovering alumni without `alumni_urls` |
| `left_months_min` | No | `6` | Minimum months since the alum left |
| `left_months_max` | No | `36` | Maximum months since the alum left |
| `role_filter` | No | none | Unquoted grouped boolean for `past_role_title` (e.g. `engineer OR developer OR (product AND manager)`) |
| `max_alumni` | No | `10` | Discovery `page_size`; every returned URL is enriched |
| `max_employers_to_check` | No | `5` | Distinct current employers to run headcount checks on |
| `find_email` | No | `false` | Opt-in work email lookup for shortlisted alumni |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s) | Mandatory pre-flight; confirm when worst case > 20 credits |
| `enrich_company_lookup` | 2 (charged even on null) | Only when `company` is a domain or name |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 under `if-recent`) | Verify each alum's `experiences[]` |
| `enrich_person_search` | 3 per URL returned; URLs only | Fallback discovery when no `alumni_urls` are supplied |
| `enrich_employee_count` | 1 now; `at_date` snapshot 2 on Growth+ / 6 on other plans | Current employer 6-month trajectory |
| `enrich_work_email` | 3 deducted upfront on HTTP 202, refunded if not found | Opt-in only (`find_email=true`), async |

Estimate (10 alumni, 5 employer checks):
- **Primary (`alumni_urls`):** 10 × 1 = **10** + employer checks 5 × (1 + 2) = **15 on Growth+** / 5 × (1 + 6) = **35 on other plans** → **25 (Growth+) / 45 (other plans)**.
- **Fallback discovery:** search 10 × 3 = 30 + profiles 10 × 1 = 10 → **55 (Growth+) / 75 (other plans)**.
- `+2` if `company` must be resolved.

Rules:
- Call `enrich_credit_balance()` first, quote both plan-tier totals, and get explicit confirmation when > 20 credits.
- Always pass `use_cache="if-present"` and `coy_name_match="exclude"` on `enrich_employee_count`; never mix cache policies inside one growth delta.

## Workflow

1. **Pre-flight.** `enrich_credit_balance()` → show balance and both plan-tier estimates; confirm. If the user has no alumni list, offer the fallback discovery cost.
2. **Resolve company.** If `company` is not a LinkedIn URL: `enrich_company_lookup(company_domain="<domain>", enrich_profile="skip")` (or `company_name="<name>"`) → company URL (2 credits, charged on null).
3. **Get alumni profiles.**
   - **Primary:** for each of `alumni_urls`: `enrich_person_profile(profile_url="<alum_url>", use_cache="if-present")`.
   - **Fallback discovery (no `alumni_urls`):** `enrich_person_search(country="<country>", past_company_profile_url="<company_url>", past_role_title="<role_filter>", current_role_after="<today − left_months_max>", current_role_before="<today − left_months_min>", page_size="<max_alumni>")` — the current-role start window approximates the departure window. Omit `past_role_title` without a role filter. Then `enrich_person_profile(profile_url=..., use_cache="if-present")` for every returned URL.
4. **Strict alumni post-filter** on each profile's `experiences[]` (normalize URLs: lowercase, strip protocol, `www.`, query, and trailing slash):
   - **Mandatory still-employed check:** drop anyone who still has ANY `experiences[]` entry at the customer company URL with `ends_at == null` (internal movers and current staff appear in past-company results).
   - (a) An entry whose normalized `company_linkedin_profile_url` matches the customer company AND `ends_at != null`. Clamp year-only `ends_at` (`{day: 31, month: 12}`) in a future year to today and label it `approx (year-only)`. Months since leaving must fall in `left_months_min`–`left_months_max`.
   - (b) A current role (`ends_at == null`) at a **different** normalized `company_linkedin_profile_url`.
   - Drop anyone failing either check (same-name company noise, still employed, or no current role).
   - Note growth: higher seniority title, people-management scope, or larger company than their last role at the customer. Use `headline` and `experiences[]` — never quote `summary` verbatim.
5. **Employer contraction check.** Deduplicate current employer URLs, keep up to `max_employers_to_check`, then per employer:
   - `enrich_employee_count(url="<employer_url>", use_cache="if-present", coy_name_match="exclude")`
   - `enrich_employee_count(url="<employer_url>", use_cache="if-present", coy_name_match="exclude", at_date="<YYYY-MM-DD 6 months ago>")`
   - Compute 6m delta %: shrinking (< −3%), flat (−3% to +3%), growing (> +3%).
6. **Prioritize.** Rank: shrinking employer + grew in scope > flat employer > growing employer. Break ties by departure recency inside the window.
7. **Opt-in contact.** Only if `find_email=true`: `enrich_work_email(profile_url="<alum_profile_url>")` → mark `pending (async)`. Never call `enrich_personal_email` without explicit consent.

## Output Format

```
Boomerang candidates — acme.example (left 6–36 months ago) — api_date 2026-12-16
| # | Alum | Role at Acme (left) | Current role @ employer | Growth signal | Employer 6m Δ | Priority |
|---|------|---------------------|-------------------------|---------------|---------------|----------|
| 1 | J. Doe | Senior Engineer (2025-03) | Staff Engineer @ globex.example | Senior → Staff | −8% (shrinking) | HIGH |
| 2 | A. Lee | PM (approx (year-only) 2024) | Group PM @ initech.example | Scope: 3 PMs | +1% (flat) | MEDIUM |

Excluded: 3 (still employed / same-name company / outside window)
Employers not checked (cap 5): 2
Credits: ~25 (Growth+) / ~45 (other plans) from alumni_urls; work emails: pending (async)
```

Also provide a CSV with `name, profile_url, left_date, months_since_left, current_title, current_employer_url, employer_delta_6m, priority, api_date`.

## Error Handling

- **Company not resolved** (lookup null): stop; ask for the LinkedIn company URL (2 credits already spent).
- **Empty discovery search**: suggest widening the month window or `role_filter`, or supplying `alumni_urls`; do not auto-page.
- **Alum still has an active entry at the company**: exclude — internal move, not an alum.
- **No experience match for customer URL**: exclude the person (same-name company noise or a wrong URL in `alumni_urls`).
- **`enrich_employee_count` HTTP 400 / null**: mark employer trajectory `unknown`; do not retry with a different cache policy.
- **`at_date` unavailable on plan**: report current headcount only and label priority `unscored`.
- **Insufficient credits**: reduce the alumni count or `max_employers_to_check` and re-quote.
- **404 on an alumni URL**: mark `not_found` and continue.
- **HTTP 429**: back off and retry once; report partial results.
