---
name: hiring-demand-map
description: Rank a user-supplied or seed-expanded cohort of companies by hiring activity using Enrich Layer company profiles (open posting count, headcount growth) and free post scans for role-keyword hiring mentions; keyword- and region-level job counts are not available on v3 yet. Use when asked "which of these companies are hiring", "map hiring activity across this list", or "who in this sector is growing and hiring data engineers" (for a side-by-side of a few named peers, use job-posting-benchmark).
---

# Hiring Demand Map

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

**Reduced scope on v3.** Job search, job listings and job profiles are not available on v3 yet, and neither is filtered company search. This skill therefore cannot count open roles for a keyword in a region, list postings, read applicant counts, or scan job descriptions for pay. What it does instead: for a cohort of companies the user supplies (or that is grown from seed companies via `similarCompanies[]`), it reads each company's total open postings (`jobs.count`, all roles, not filtered by keyword or location), headcount growth, and recent company posts that mention the role keyword alongside hiring language, and ranks the cohort by hiring activity.

To compare a few named peers side by side, use `job-posting-benchmark`; this skill does not duplicate that peer table.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Company cohort | One of cohort/seeds | — | Company profile URLs, domains, names, or a CSV/CRM export with one of those columns. Building a cohort from country/city/industry filters is not available on v3 yet. |
| Seed companies | One of cohort/seeds | — | 1–3 company URLs or domains; the cohort is grown from their `similarCompanies[]`. |
| `keyword` | No | — | Role keyword, e.g. `data engineer`. Used only to match company posts; it does not filter `jobs.count`. |
| `region` | No | — | City or country text. Keeps companies whose `location` (HQ) or any `locations[]` entry matches. Does not filter `jobs.count` by location. |
| `cohort_size` | No | `10` | Max companies profiled (caps paid calls). |
| `scan_posts` | No | `true` | Free post scan with `enrichlayer_company_posts`. |
| `posts_lookback_days` | No | `90` | Only posts with a `publishedDate` inside this window count. |
| `maxAgeSeconds` | No | `2592000` (30 days) | Lower only when the user asks for fresh data (`604800`); this can trigger live fetches. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_company_logo_search` | 0 | Resolve a domain to a profile URL (selection rule in step 2). |
| `enrichlayer_company_search` | 0 | Resolve a company name to a profile URL; pick by domain, location and size, and ask when several match. |
| `enrichlayer_company_enrich` | 1 base (no sections needed); +9 when fetched live | `jobs.count`, `companySize`, `headcountGrowthMetrics`, `location`, `locations[]`, `similarCompanies[]`, `meta.updatedAt`. |
| `enrichlayer_company_posts` | 0 | Recent posts (`title`, `url`, `publishedDate`) for keyword + hiring mentions; every page is free. |
| `enrichlayer_results_more` | 1 per company (optional) | Only if the user asks for headcount points and `employeeCountOverTime` was left out into `more`. |

No sections (`funding`, `exits`, `acquisitions`, `extra`, `activities`) are requested: every field this skill reads is in the base profile.

Budget (stored copies): 1 credit per company profiled.
- 10 supplied companies: 10 profiles = **~10 credits**; post scans and name/domain resolution are free.
- 2 seeds grown to a 10-company cohort: 2 seed profiles + 10 candidate profiles = **~12 credits**.
- Worst case: +9 per profile that must be fetched live (not looked up in the last 30 days, or a small `maxAgeSeconds`): 10 companies → up to 100 credits; 2 seeds + 10 → up to 120.
- Optional: +1 per company whose `employeeCountOverTime` is in `more` and the user asks for headcount points (`enrichlayer_results_more`).
- 404s and errors are free.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation before more than five paid calls or above 20 credits.
- Sum `creditCost` from every answer and report the actual total next to the estimate.
- `jobs.count` is the number of open postings on the company profile, for all roles and all locations. Never present it as a count for the keyword or region, and never infer titles from it. 0 means none listed there; the company may recruit elsewhere.
- When `companySize.employeeCount` falls outside `companySize.range`, mark the per-100 figure with `*` and note "employee count and size range disagree"; do not judge which is right.
- When `jobs.count` is exactly 1,000, show "1,000 (possible display cap)" and do not speculate further.
- Post mentions are posts, not job listings. Never present them as open roles.
- Salary and applicant counts are not available on v3. Do not estimate them.

## Workflow

1. **Scope check.** If the user asks for job counts or listings by keyword or region with no company list ("who is hiring nurses in Manchester"), say plainly: job search and filtered company search are not available on v3 yet. Ask for a company list (URLs, domains, names, or a CSV export) or 1–3 seed companies. Do not guess companies and do not spend credits until the user supplies them. If the user asks for applicant counts, job descriptions or pay, say those are not available on v3 yet.
2. **Resolve the cohort (free).** Domains → `enrichlayer_company_logo_search(q="acme.example")`; names → `enrichlayer_company_search(q="Acme")`. For a domain, among matches where both `domain.resolved` and `domain.original` equal the input domain, take the one whose name matches the brand with the largest `employeeCount`; if still ambiguous, list it under "Unresolved". List anything unresolved or ambiguous under "Unresolved" rather than picking a guess.
3. **Grow from seeds (optional).** For each seed, `enrichlayer_company_enrich(url="https://www.linkedin.com/company/acme-example")`; collect `similarCompanies[].url`, drop duplicates and the seeds themselves, and keep the first candidates up to `cohort_size`. These are suggestions: each one is verified by its own profile call in step 5 before it is ranked.
4. **Estimate and confirm.** 1 credit per company to profile (stored copy), worst case +9 each if fetched live. Quote both and wait for confirmation when over five paid calls or 20 credits.
5. **Profile each company.** `enrichlayer_company_enrich(url=..., maxAgeSeconds=2592000)`. Record:
   - `jobs.count` (missing → "not on file", never 0)
   - `companySize.employeeCount`, `companySize.range`
   - `headcountGrowthMetrics.annualGrowthRate`, `quarterlyGrowthRate`, `trend`, `lastComputedAt`
   - from `companySize.employeeCountOverTime[]`, only when it is in `data`: the latest point and the point nearest 12 months earlier, each with its own `date` (never interpolate). If it is listed in `more`, do not call `enrichlayer_results_more` unless the user asks for headcount points; write "headcount points: not retrieved (extra 1 credit per company)".
   - `location` (HQ), `locations[]`, `meta.updatedAt`
   - If `region` is set, drop companies with no HQ or `locations[]` entry matching it and list them as "No office in <region>".
6. **Scan posts (free).** If `scan_posts` and `keyword` are set: `enrichlayer_company_posts(url=..., page=1, pageSize=50)`, then page=2, 3, … (all free) until the oldest `publishedDate` on a page is older than `posts_lookback_days` or the archive ends, capped at 6 pages per company. Record `posts_scanned_back_to` (oldest `publishedDate` seen). If the cap stops the scan inside the window, show the count as "0 (scanned to YYYY-MM-DD)" (or "N (scanned to …)"), never a bare number. Keep posts with a `publishedDate` inside `posts_lookback_days` whose `title` contains the keyword (case-insensitive) and a hiring term ("hiring", "join our team", "open role", "we're looking for", "apply"). Record count, newest `publishedDate`, `url`, and a snippet of at most 200 characters. Posts without a `publishedDate` are skipped.
7. **Score.** Compute postings per 100 employees (`jobs.count / companySize.employeeCount * 100`) and bucket on it: High (≥ 5), Medium (1–4.9), Low (> 0 and < 1), None listed (`jobs.count` 0), Not on file (missing). Only when `employeeCount` is missing, bucket on `jobs.count` (High ≥ 20, Medium 5–19, Low 1–4) and mark the bucket "(absolute)". If every row lands in the same bucket, drop the Demand column and say so in one line. Sort by bucket, then postings per 100 employees, then `annualGrowthRate`, then keyword post mentions.
8. **Stamp and report.** Show the run date (UTC) and each company's `meta.updatedAt`. Report the estimate and the actual credit total from summed `creditCost`. Never fabricate listings, counts, titles or salary figures; anything not in a response is "not on file".

## Output Format

```markdown
## Hiring activity map — keyword "data engineer" (retrieved 2026-12-15 UTC)
Cohort: 10 companies (user list; region filter: Berlin; 2 dropped — no office in Berlin)
Not available on v3 yet: job counts by keyword or region, job listings, applicant counts, pay. `Open postings` is the company-wide total.

| Company | Open postings (all roles) | Demand | Per 100 employees | Annual headcount growth | Keyword hiring posts (90 days) | Profile updated |
|---|---|---|---|---|---|---|
| Acme Example | 42 | High | 6.1 | +18% (trend: growing) | 2 (latest 2026-12-09) | 2026-12-01 |

Post mention: Acme Example, 2026-12-09 — "We're hiring data engineers in Berlin to build…" (url)
Headcount (optional): 690 on 2026-11 vs 584 on 2025-11 (employeeCountOverTime points), or "headcount points: not retrieved (extra 1 credit per company)"
For a side-by-side peer comparison, run `job-posting-benchmark`.

Credits: estimate 10 (worst case 100 if fetched live); actual 10.
```

```json
{
  "keyword": "data engineer",
  "cohort_source": "user_list | seeds",
  "seeds": [],
  "region": "Berlin",
  "retrieved_at": "2026-12-15",
  "not_available_on_v3": ["job search by keyword or region", "job listings", "applicant counts", "compensation"],
  "companies": [
    {"name": "Acme Example", "url": "https://www.linkedin.com/company/acme-example",
     "jobs_count": 42, "demand": "High", "postings_per_100_employees": 6.1,
     "employee_count": 690, "size_range": [501, 1000],
     "headcount_growth": {"annualGrowthRate": 0.18, "quarterlyGrowthRate": 0.04, "trend": "growing", "lastComputedAt": "2026-12-01"},
     "employee_count_points": [{"date": "2025-11", "value": 584}, {"date": "2026-11", "value": 690}],
     "posts_scanned_back_to": "2026-09-10",
     "keyword_hiring_posts": [{"publishedDate": "2026-12-09", "url": "...", "snippet": "We're hiring data engineers in Berlin…"}],
     "updated_at": "2026-12-01T00:00:00Z"}
  ],
  "unresolved": [],
  "dropped_region_mismatch": [],
  "credits_estimate": 10,
  "credits_worst_case": 100,
  "credits_actual": 10
}
```

`employee_count_points` is optional (omit when not retrieved). Per-100 figures flagged `*` carry the note "employee count and size range disagree".

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL, `pageSize` out of range) — fix the call once; otherwise list the company under "Unresolved". |
| 401 | API key missing/invalid — ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop, report the companies finished and the credits used so far. |
| 404 | Company not found (free) — list under "Unresolved", continue. |
| 409 | Fresh copy unavailable; error gives `cachedProfileAgeSeconds`. Retry later, or repeat with `maxAgeSeconds` at least that age and label the row with its data age. Not charged. |
| 429 | Rate limited — back off (2s, 4s, 8s), retry up to 3 times, then pause the batch. |
| 5xx | Retry once after a pause; otherwise mark the row `retry_later` (never report it as 0 postings). |
| Field missing | `jobs.count`, growth or posts absent → "not on file", never 0. |
