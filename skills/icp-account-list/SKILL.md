---
name: icp-account-list
description: Builds a ranked target account list from structured ICP criteria using Enrich Layer company search, 6-month headcount growth, verified funding, and active hiring. Use when the user says "build an account list", "find companies matching my ICP", or "rank ICP accounts by growth and hiring".
---

# ICP Account List

Search companies that match an ICP, then rank them by verified 6-month headcount growth and open-role volume.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `country` | Yes | — | ISO 3166-1 alpha-2, e.g. `US`. |
| `industry` | No | from `.enrichlayer/gtm-context.md` | Maps to `industry`. |
| `employee_count_min` / `employee_count_max` | No | `11` / — | Headcount band. Keep the `11` floor unless pre-seed/micro companies are requested — search returns 2–10 person shells with empty `funding_data[]` even under funding filters. |
| `description` | No | — | Boolean keywords, e.g. `"data platform" OR "ETL"`. |
| `founded_after_year` | No | — | Optional age filter. |
| `max_accounts` | No | 10 | 1–25; controls `page_size`. |
| `job_keyword` | No | — | Narrows the hiring search to a function (e.g. `engineer`). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per-run (N accounts) |
|---|---|---|
| `enrich_credit_balance` | 0 | 1 call |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × N |
| `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 1 + 1 + 1 = 3 | 3 × N |
| `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` | 1 today + `at_date` snapshot 2 (Growth+) or 6 (other plans); omitting `use_cache` returns HTTP 400 on `if-recent` accounts | 3 × N or 7 × N |
| `enrich_job_search(when="past-month")` | 2 per request, up to 10 jobs | 2 × N |

- Estimate = **12 × N credits on Growth+, 16 × N on other plans** (N=10 → 120 / 160). Pre-flight `enrich_credit_balance` is mandatory; batches over 20 credits require explicit user confirmation with the estimate.
- No charge-on-null tools are used. `enrich_company_search` returns one page per call; only request another page with `next_token` after re-confirming credits.

## Workflow

1. Load defaults from `.enrichlayer/gtm-context.md` if present; user inputs override.
2. Call `enrich_credit_balance`; show estimate `12 × max_accounts` (Growth+) or `16 × max_accounts` (other plans); get confirmation if > 20.
3. Call `enrich_company_search(country=<country>, industry=<industry>, employee_count_min=<min, default 11>, employee_count_max=<max>, description=<keywords>, founded_after_year=<year>, page_size=<max_accounts>, enrich_profiles="enrich")`. Keep `name`, `linkedin_profile_url`, `website`, `industry`, `company_size`, `hq`, `search_id`.
3b. Verify funding per account: `enrich_company_profile(url=<linkedin_url>, funding_data="include", extra="include", use_cache="if-present")`. Total funding = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`. Empty funding → "not on file" (never 0). Drop shells that fall below the employee floor.
4. Date math: `today` = current date; `t_minus_6m` = same day 6 months earlier (clamp to month end, e.g. 2026-08-31 → 2026-02-28). Format `YYYY-MM-DD`.
5. For each account call `enrich_employee_count(url=<linkedin_url>, employment_status="current", use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<linkedin_url>, at_date=t_minus_6m, use_cache="if-present", coy_name_match="exclude")` (never mix `if-present` and `if-recent` across the two snapshots). Growth % = `(now − then) / then × 100`; if `then` is 0 or null, mark `n/a`.
6. If `search_id` exists, call `enrich_job_search(search_id=<search_id>, when="past-month"[, keyword=<job_keyword>])`; retry once on HTTP 503. Jobs = `len(job)` when `< 10` and no `next_page_no`, otherwise `"10+"`. If `search_id` is missing, mark hiring `unknown` and skip (no charge).
7. Score (0–100): growth 50 pts (≥30% = 50, 15–29% = 35, 5–14% = 20, 0–4% = 10, negative = 0); hiring 40 pts (`"10+"` = 40, 5–9 = 30, 3–4 = 20, 1–2 = 10, 0 = 0); ICP fit 10 pts (all filters matched). Unknown components score 0 and are flagged.
8. Sort by score desc, then growth desc. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Company | LinkedIn | HQ | Headcount (today) | 6m growth | Jobs (past month) | Total funding | Score | As of |
|---|---|---|---|---|---|---|---|---|---|

CSV columns: `rank,company,linkedin_url,website,hq,headcount_now,headcount_6m_ago,growth_pct,jobs_past_month,total_funding,total_funding_source,score,as_of`

JSON:

```json
[{"rank": 1, "company": "", "linkedin_url": "", "headcount_now": 0, "headcount_6m_ago": 0, "growth_pct": 0.0, "jobs_past_month": "3 | 10+", "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "score": 0, "as_of": "YYYY-MM-DD", "flags": []}]
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — ask the user to reconnect. |
| 403 | Out of credits — report partial results gathered so far. |
| 404 | Company URL not found on count call — mark growth `n/a`, continue. |
| 429 | Back off (2s, 4s, 8s), max 3 retries per call. |
| 503 | Retry once, then mark the field `unavailable`. |
| Empty search | Suggest loosening one filter (widen headcount band or drop `description`). |
| Null `search_id` | Hiring `unknown`; do not invent a job count. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| `enrich_work_email` pending | Not used by this skill. |
