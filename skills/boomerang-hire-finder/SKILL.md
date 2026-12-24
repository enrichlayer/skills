---
name: boomerang-hire-finder
description: Check company alumni (your list, or people found by search) for warm re-hire ("boomerang") candidates who left 6–36 months ago, grew into bigger roles elsewhere, and now sit at employers whose headcount is flat or shrinking. Works from alumni profile URLs (from an HRIS, ATS or CSV export) or finds alumni with a people search. Use when asked to "find boomerang hires", "which ex-employees could we re-hire", "check our alumni list", or "who left us and might come back".
---

# Boomerang Hire Finder

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Start from your own alumni list, verify each alum's departure window and current role from `experience[]`, then check their current employer's headcount trajectory from `companySize.employeeCountOverTime` so recruiters can prioritize warm re-hire candidates whose new company is flat or contracting. Without a list, the skill finds alumni with `enrichlayer_people_search` (see [Finding people](#finding-people)).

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
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds alumni of the company when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Only when `company` is a domain |
| `enrichlayer_company_search` | 0 | Only when `company` is a name |
| `enrichlayer_people_profile_enrich` | 1 (no sections) | Verify each alum's `experience[]` |
| `enrichlayer_results_more` | 1 per page (charged like the original lookup) | Needed when `experience` is named in `more` (long careers exceed the 24,000-byte answer) |
| `enrichlayer_company_enrich` | 1 (no sections) | Current employer `companySize.employeeCountOverTime` and `headcountGrowthMetrics` |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Opt-in only (`find_email=true`), shortlisted alumni |

Every paid call costs +9 more when the profile has to be fetched live (not looked up in the last 30 days). 404s and errors are free.

Estimate (N_alumni profiles, N_employers = min(`max_employers_to_check`, alumni who could reach step 5)):
- **Stored copies:** N_alumni × (1–3) (extra `experience[]` pages) + N_employers × 1. E.g. 10 alumni, 5 employers → **15–35 credits**.
- **Worst case (all live):** (N_alumni + N_employers) × 10, plus up to 10 per extra `experience[]` page. E.g. 10 + 5 → **150+ credits**.
- **Work emails (opt-in):** +1 per shortlisted alum with a candidate found.
- Company resolution by domain or name is free.

Rules:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy range and the live-fetch worst case, and wait for confirmation before the paid calls.
- If the user pre-approved a budget, proceed only when the stored-copy upper bound fits it; still show the quote first, and stop before any call that would push the running `creditCost` total past the budget.
- Request no sections on either profile call; the default `maxAgeSeconds` (30 days) is enough. Sum `creditCost` from every answer and report the actual total.

## Workflow

1. **Check inputs and quote.** If the user has no alumni list, find alumni after step 2 (see [Finding people](#finding-people)), and offer to use an HRIS/ATS, CSV or CRM export instead. Do not guess profile URLs. Quote the estimate above and wait for confirmation.
2. **Resolve company** (free). If `company` is not a profile URL:
   - Domain: `enrichlayer_company_logo_search(q="acme.example")` → keep the match whose `domain.resolved` equals the domain; take `linkedinUrl`.
   - Name: `enrichlayer_company_search(q="Acme")` → pick by domain, location and size; if several match, ask which one.
3. **Get alumni profiles.** For each of `alumni_urls`: `enrichlayer_people_profile_enrich(profile="<alum_url>")`. If `experience` is in `more`, page with `enrichlayer_results_more(cursor=...)` until the list is complete; the still-employed check and customer-entry match need the full list. Never reuse a cursor.
4. **Strict alumni post-filter** on each profile's `experience[]` (normalize URLs: lowercase, strip protocol, `www.`, query, and trailing slash):
   - **Mandatory still-employed check:** drop anyone who still has ANY `experience[]` entry at the customer company URL with no `endDate` (internal movers and current staff).
   - (a) An entry whose normalized `company.url` matches the customer company AND has an `endDate`. Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; treat a year-only `endDate` as approximate, use mid-year for the month count (clamped to today) and label it `approx (year-only)`. Months since leaving must fall in `left_months_min`–`left_months_max`.
   - (b) A current role (no `endDate`) at a **different** normalized `company.url`. With several ongoing roles, the primary employer is the `experience[]` entry whose title matches `jobTitle` (otherwise the first of `currentCompanies`). Ignore board, advisor, investor, LP and volunteer roles for the headcount check and list them as other current roles.
   - Apply `role_filter` to the `title` of entry (a) and `country` to `location.country`, if given.
   - Drop anyone failing either check (same-name company noise, still employed, or no current role).
   - Record `growth = yes | no | unclear` by comparing the primary current role with entry (a), with the evidence:
     - **yes**: the current role's `startDate` is on or after entry (a)'s `endDate` minus 3 months, AND at least one of: a strictly higher `seniority` tier, a clearly higher title, or `isDecisionMaker` true now and not true on entry (a).
     - **no**: same or lower level.
     - **unclear**: the current role started more than 3 months before departure (label `pre-existing concurrent role`), or the fields needed to compare are missing.
     - Never use `about` as evidence or quote it; evidence comes only from `experience[]` fields and `headline`.
   - `relatedProfiles[]` on these profiles are not alumni: do not treat them as candidates.
5. **Employer contraction check.** Run only for primary employers of alumni with `growth = yes`. If there are none, skip this step, spend nothing, and report `Employers not checked: N (no growth-qualified alumni)`. Deduplicate those `company.url`s, then apply `max_employers_to_check`; per employer:
   - `enrichlayer_company_enrich(url="<employer_url>")`
   - From `companySize.employeeCountOverTime[]`, take the latest point and the point nearest to today − 6 months; show both points' own dates and never interpolate. Delta %: shrinking (< −3%), flat (−3% to +3%), growing (> +3%).
   - If the series has no point within reach of 6 months ago, use `headcountGrowthMetrics.trend` and `quarterlyGrowthRate` (with `lastComputedAt`) and label it so; if neither is on file, mark `unknown`.
   - If the latest headcount is under 20, show absolute counts and label the trajectory `too_small` (rank as unknown). If the alum's current role at that employer has `seniority` including Owner/Founder OR a `title` containing Founder, Co-Founder, Founding or Owner, flag `founder/owner — contraction signal not applicable`. Never infer founder status from the company `description`. Report a change that falls just outside the 6-month window as context.
6. **Prioritize** (only alumni with `growth = yes`): HIGH = shrinking employer; MEDIUM = flat; LOW = growing, or unknown / too-small trajectory. Break ties by departure recency inside the window. Alumni with growth `no` or `unclear` go in a separate "Passed window but did not meet growth criterion" section, never in the ranked table.
7. **Opt-in contact.** Only if `find_email=true`, for shortlisted alumni: take the employer domain from `domain.resolved` on the employer profile (or `experience[].company.websiteUrl`), then `enrichlayer_work_contact_find(full_name="<fullName>", domain="<employer_domain>", limit=3)`. Only `valid` candidates are confirmed; label `catchall` as unconfirmed. Never request `personalEmail` or `phoneNumber` without explicit consent.

### Finding people

Use this when the user has no alumni list. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"pastRole": {"title": "engineer", "company": {"profileUrl": ["<company profile URL>"]}}, "location": {"countryCode": ["US"]}}, pageSize=25)`: add `location.countryCode` when the user names a country.
   Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Also set `exclude={"currentRole": {"company": {"profileUrl": ["<company profile URL>"]}}}` so people still there are left out. The search cannot filter by leaving date: the 6–36 month window is checked on the looked-up profiles, so say that some picked people will fall outside it. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```
Boomerang candidates — acme.example (left 6–36 months ago) — profiles as of <min–max meta.updatedAt>
| # | Alum | Role at Acme (left) | Current role @ employer | Growth signal | Employer 6m Δ (points) | Priority |
|---|------|---------------------|-------------------------|---------------|------------------------|----------|
| 1 | J. Doe | Senior Engineer (2025-03) | Staff Engineer @ globex.example | Senior → Staff | −8% (2026-06-01 → 2026-12-01, shrinking) | HIGH |
| 2 | A. Lee | PM (approx (year-only) 2024) | Group PM @ initech.example | Decision maker | +1% (2026-06-01 → 2026-11-01, flat) | MEDIUM |

Passed window but did not meet growth criterion:
- B. Kim — Director (2025-06) → Director @ hooli.example (same level; growth no)

Excluded: 3 (still employed / same-name company / outside window)
Did not meet growth: 1
Employers not checked (cap 5, growth = yes primary employers only): 2
Alumni source: <list supplied by user | people search>
Credits: estimate 15–35 (stored copies incl. experience pages; worst case 150+ if all live) — actual 18 (sum of creditCost, 3 from enrichlayer_results_more)
Work emails: j.doe@globex.example (valid); A. Lee: catchall only (unconfirmed)
```

When nobody ranks, replace the table with the line `No ranked candidates` and keep the remaining sections.

Also provide a CSV with one row per input alum: `name, profile_url, status, exclusion_reason, left_date, months_since_left, current_title, current_employer_url, employer_delta_6m, trajectory, delta_from_date, delta_to_date, growth, priority, person_updated_at, employer_updated_at`. `left_date` exactly as returned; `months_since_left` a whole number; `employer_delta_6m` numeric only. Use only these values, with no extra text (leave blank when not applicable):
- `status`: `ranked | passed_window_no_growth | excluded | not_found | unavailable`
- `exclusion_reason`: `still_employed | no_customer_entry | outside_window | no_current_role | filter`
- `trajectory`: `shrinking | flat | growing | too_small | unknown`

## Error Handling

- **Company not resolved** (no logo/name match): stop; ask for the company profile URL (nothing spent).
- **No alumni list**: find alumni with a people search (see [Finding people](#finding-people)); do not guess URLs.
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
