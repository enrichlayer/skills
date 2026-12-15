---
name: breakout-startups
description: Find young startups in a sector or city that are breaking out — ranked by verified 6-month headcount growth, recent hiring, and open roles — using Enrich Layer company search and dated headcount counts. Use when asked to "find breakout startups", "fastest-growing young companies in <sector/city>", or "build a sourcing list of rising startups".
---

# Breakout Startups

Source a bounded cohort of young companies and rank the ones whose growth is real, recent, and still accelerating.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Sector and/or city | Yes | — | Maps to `industry` / `description` / `city` / `country` |
| Founded after year | No | current year − 6 | `founded_after_year` |
| Employee bounds | No | 11–500 | `employee_count_min` / `employee_count_max`; keep the `11` floor unless pre-seed is explicitly requested (search returns 2–10 person shells with empty `funding_data[]` even under funding filters) |
| Funding bounds | No | none | `funding_amount_min` / `funding_amount_max` (USD) |
| Cohort size | No | 15 | `page_size` for search (max 100) |
| Audit top N | No | 5 | Deep audit of top breakouts |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrich_credit_balance` | — | 0 |
| `enrich_company_search` | filters above, `enrich_profiles="enrich"`, `page_size` | 3 per URL returned + 1 per result enriched = 4 each |
| `enrich_employee_count` ×2 per company | `url`, `use_cache="if-present"`, `coy_name_match="exclude"`; same + `at_date=<today − 182d>` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts) | 1 + `at_date` snapshot (2 Growth+ / 6 other plans) = 3 (Growth+) or 7 per company |
| `enrich_employee_list` (audit) | `url`, `coy_name_match="exclude"`, `sort_by="recently-joined"`, `enrich_profiles="enrich"`, `page_size` ≤ 10 | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles` (`+1`/employee) = `50 + 14N` (120 for 5 hires) |
| `enrich_company_profile` (audit funding check) | `funding_data="include"`, `extra="include"`, `use_cache="if-present"` | 1 + 1 + 1 = 3 |
| `enrich_job_search` (audit) | `search_id`, `when="past-month"` | 2 per call (up to 10 jobs) |

**Estimate (cohort 15, audit 5 × 5 hires):** search 60 + counts 45 (Growth+) or 105 (other plans) + audit lists 5 × 120 = 600 + funding checks 15 + job searches 10 = **~730 credits (Growth+) or ~790 (other plans)**. `sort_by` is the dominant cost; shrink the audit (fewer companies or smaller `page_size`) to cut it. Check `enrich_credit_balance`, quote, and confirm before any call. `enrich_employee_list` is single-page in MCP — audit samples are partial by design.

## Workflow

1. Translate the request into filters: `country` (ISO-2), `city`, `industry` or `description` keywords, `founded_after_year`, `employee_count_min`/`employee_count_max`, optional funding bounds. Show the filter set to the user.
2. Pre-flight `enrich_credit_balance`; quote; confirm.
3. `enrich_company_search(<filters>, enrich_profiles="enrich", page_size="15")`. Keep `linkedin_profile_url` and the enriched `profile` (`name`, `founded_year`, `company_size`, `search_id`, `funding_data` if present). Do not request a next page unless the user asks (`next_token`).
4. For each result: `enrich_employee_count(url=..., use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=..., at_date=<today − 182 days>, use_cache="if-present", coy_name_match="exclude")` — never mix `if-present` and `if-recent` across the two snapshots. Skip companies with fewer than 10 employees 6 months ago (noisy base). Growth% = (now − then)/then × 100.
5. Rank by growth% and take the top N for audit.
6. Audit each: `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="current", sort_by="recently-joined", enrich_profiles="enrich", page_size="5")` (strict post-filter: keep only profiles whose `experiences[]` contains an entry matching the normalized target `company_linkedin_profile_url` with `ends_at == null`, dropping unrelated same-name companies and subsidiaries) and `enrich_job_search(search_id=..., when="past-month")` (retry once on HTTP 503; open roles = `len(job)` when `< 10` and no `next_page_no`, else `"10+"`, scored as 10). Verify funding with `enrich_company_profile(url=..., funding_data="include", extra="include", use_cache="if-present")`: read `extra.total_funding_amount` first; if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`. Never trust a search-time funding filter alone.
7. **Noise filters** (flag, then demote):
   - *Stale*: no sampled hire started within 90 days.
   - *Mismatch*: headcount up > 30% but zero open roles past month.
   - *Contractor/intern skew*: ≥ 60% of sampled hires have intern/contract/volunteer titles.
   - *Rebrand/merge suspicion*: growth > 150% in 6m — verify with the user before ranking.
8. **Breakout score (0–100):** 6m growth (50, capped at +100%), hires in last 90 days in sample (20), open roles per 100 employees (20), funding round in last 18 months (10). Subtract 15 per noise flag.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Company | Founded | Employees (6m ago → now) | 6m growth | Open roles (past month) | Recent hires (sample) | Flags | Score | As of |
|---|---|---|---|---|---|---|---|---|---|

Followed by the filter set used and JSON:

```json
{"as_of": "YYYY-MM-DD", "filters": {}, "cohort_size": 0, "ranked": [{"name": "", "url": "", "founded_year": 0, "employees_then": 0, "employees_now": 0, "growth_6m_pct": 0.0, "open_roles_past_month": "3 | 10+ | null", "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "recent_hires_90d": null, "flags": [], "score": 0, "audited": true}]}
```

Unaudited companies show `null` for audit fields.

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits — stop and return the ranking so far, marked partial. |
| 404 | Company profile gone — drop from cohort with a note. |
| 429 | Back off 2s/4s/8s; continue. |
| 503 | Retry once (common on `enrich_job_search`); leave the metric null. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Tiny shell / empty `funding_data[]` | Drop if below the `employee_count_min` floor; show funding as "not on file" rather than 0. |
| Empty search | Suggest loosening one filter at a time (e.g. widen employee range); never fill with guesses. |
