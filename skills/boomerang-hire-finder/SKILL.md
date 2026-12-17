---
name: boomerang-hire-finder
description: Check a user-supplied list of company alumni for warm re-hire ("boomerang") candidates who left 6–36 months ago, grew into bigger roles elsewhere, and now sit at employers whose headcount is flat or shrinking. Needs alumni profile URLs (from an HRIS, ATS or CSV export); alumni discovery by person search is not available on v3 yet. Use when asked to "find boomerang hires", "which ex-employees could we re-hire", "check our alumni list", or "who left us and might come back".
---

# Boomerang Hire Finder

Start from your own alumni list, verify each alum's departure window and current role from `experience[]`, then check their current employer's headcount trajectory from `companySize.employeeCountOverTime` so recruiters can prioritize warm re-hire candidates whose new company is flat or contracting. Finding alumni without a list (person search) is not available on v3 yet: the skill needs the profile URLs from you.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Customer's company profile URL, domain, or name |
| `alumni_urls` | Yes | — | Profile URLs (or usernames) of known alumni from your HRIS/ATS or a CSV export — 1 credit each from storage |
| `country` | No | none | ISO 3166-1 alpha-2; applied locally to `location.country` after the profile call |
| `left_months_min` | No | `6` | Minimum months since the alum left |
| `left_months_max` | No | `36` | Maximum months since the alum left |
| `role_filter` | No | none | Keywords matched locally against the `title` of the alum's role at the customer (e.g. `engineer OR developer`) |
| `max_employers_to_check` | No | `5` | Distinct current employers to run headcount checks on |
| `find_email` | No | `false` | Opt-in work email lookup for shortlisted alumni |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Only when `company` is a domain |
| `search_companies` | 0 | Only when `company` is a name |
| `get_person_profile` | 1 (no sections) | Verify each alum's `experience[]` |
| `get_company_profile` | 1 (no sections) | Current employer `companySize.employeeCountOverTime` and `headcountGrowthMetrics` |
| `find_work_emails` | 1 (0 when not found) | Opt-in only (`find_email=true`), shortlisted alumni |

Every paid call costs +9 more when the profile has to be fetched live (not looked up in the last 30 days). 404s and errors are free.

Estimate (10 alumni, 5 employer checks):
- **Stored copies:** profiles 10 × 1 = 10 + employers 5 × 1 = 5 → **~15 credits**.
- **Worst case (all live):** 15 × 10 = **150 credits**.
- **Work emails (opt-in):** +1 per shortlisted alum with a candidate found (e.g. 3 shortlisted → up to +3).
- Company resolution by domain or name is free.

Rules:
- There is no credit-balance tool. Quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation before the paid calls.
- Request no sections on either profile call; the default `maxAgeSeconds` (30 days) is enough. Sum `creditCost` from every answer and report the actual total.

## Workflow

1. **Check inputs and quote.** If the user has no alumni list, say plainly: discovering alumni by person search is not available on v3 yet; ask for profile URLs from their HRIS/ATS, a CSV export, or a CRM list. Do not guess profile URLs. Quote the estimate above and wait for confirmation.
2. **Resolve company** (free). If `company` is not a profile URL:
   - Domain: `search_company_logos(q="acme.example")` → keep the match whose `domain.resolved` equals the domain; take `linkedinUrl`.
   - Name: `search_companies(q="Acme")` → pick by domain, location and size; if several match, ask which one.
3. **Get alumni profiles.** For each of `alumni_urls`: `get_person_profile(profile="<alum_url>")`.
4. **Strict alumni post-filter** on each profile's `experience[]` (normalize URLs: lowercase, strip protocol, `www.`, query, and trailing slash):
   - **Mandatory still-employed check:** drop anyone who still has ANY `experience[]` entry at the customer company URL with no `endDate` (internal movers and current staff).
   - (a) An entry whose normalized `company.url` matches the customer company AND has an `endDate`. Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; treat a year-only `endDate` as approximate, use mid-year for the month count (clamped to today) and label it `approx (year-only)`. Months since leaving must fall in `left_months_min`–`left_months_max`.
   - (b) A current role (no `endDate`) at a **different** normalized `company.url`.
   - Apply `role_filter` to the `title` of entry (a) and `country` to `location.country`, if given.
   - Drop anyone failing either check (same-name company noise, still employed, or no current role).
   - Note growth: higher `seniority` or title, `isDecisionMaker` true, or a larger company than their last role at the customer. Use `headline` and `experience[]` — never quote `about` verbatim.
   - `relatedProfiles[]` on these profiles are not alumni: do not treat them as candidates.
5. **Employer contraction check.** Deduplicate current employer `company.url`s, keep up to `max_employers_to_check`, then per employer:
   - `get_company_profile(url="<employer_url>")`
   - From `companySize.employeeCountOverTime[]`, take the latest point and the point nearest to today − 6 months; show both points' own dates and never interpolate. Delta %: shrinking (< −3%), flat (−3% to +3%), growing (> +3%).
   - If the series has no point within reach of 6 months ago, use `headcountGrowthMetrics.trend` and `quarterlyGrowthRate` (with `lastComputedAt`) and label it so; if neither is on file, mark `unknown`.
6. **Prioritize.** Rank: shrinking employer + grew in scope > flat employer > growing employer > unknown. Break ties by departure recency inside the window.
7. **Opt-in contact.** Only if `find_email=true`, for shortlisted alumni: take the employer domain from `domain.resolved` on the employer profile (or `experience[].company.websiteUrl`), then `find_work_emails(full_name="<fullName>", domain="<employer_domain>", limit=3)`. Only `valid` candidates are confirmed; label `catchall` as unconfirmed. Never request `personalEmail` or `phoneNumber` without explicit consent.

## Output Format

```
Boomerang candidates — acme.example (left 6–36 months ago) — data as of meta.updatedAt
| # | Alum | Role at Acme (left) | Current role @ employer | Growth signal | Employer 6m Δ (points) | Priority |
|---|------|---------------------|-------------------------|---------------|------------------------|----------|
| 1 | J. Doe | Senior Engineer (2025-03) | Staff Engineer @ globex.example | Senior → Staff | −8% (2026-06-01 → 2026-12-01, shrinking) | HIGH |
| 2 | A. Lee | PM (approx (year-only) 2024) | Group PM @ initech.example | Decision maker | +1% (2026-06-01 → 2026-11-01, flat) | MEDIUM |

Excluded: 3 (still employed / same-name company / outside window)
Employers not checked (cap 5): 2
Not on v3 yet: alumni discovery by person search — list supplied by user
Credits: estimate ~15 (stored copies; worst case 150 if all live) — actual 15 (sum of creditCost)
Work emails: j.doe@globex.example (valid); A. Lee: catchall only (unconfirmed)
```

Also provide a CSV with `name, profile_url, left_date, months_since_left, current_title, current_employer_url, employer_delta_6m, delta_from_date, delta_to_date, priority, updated_at`.

## Error Handling

- **Company not resolved** (no logo/name match): stop; ask for the company profile URL (nothing spent).
- **No alumni list**: say that alumni discovery is not available on v3 yet and ask for profile URLs or a CSV export; do not guess URLs or search by other means.
- **Alum still has an active entry at the company**: exclude — internal move, not an alum.
- **No experience match for customer URL**: exclude the person (same-name company noise or a wrong URL in `alumni_urls`).
- **No usable `employeeCountOverTime` or `headcountGrowthMetrics`**: mark employer trajectory `unknown`; never estimate headcount at a date that is not in the series.
- **400**: fix the parameters (one identifier, sections as `"include"`) and retry once.
- **401**: the API key or MCP authorization is invalid; stop and ask the user to reconnect.
- **403**: out of credits or no access; stop and report what finished with the actual credits spent.
- **404** on an alumni URL or employer (free): mark `not_found` and continue.
- **409**: no fresh copy and the stored one is older than `maxAgeSeconds`; retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off and retry once; report partial results.
- **5xx**: retry once after a short wait; otherwise mark the row `unavailable` and continue.
