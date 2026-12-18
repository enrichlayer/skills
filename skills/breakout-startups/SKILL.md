---
name: breakout-startups
description: Find young startups in a sector or city that are breaking out — ranked by verified 6-month headcount growth, with an opt-in hiring audit — using Enrich Layer company search and dated headcount counts. Use when asked to "find breakout startups", "fastest-growing young companies in <sector/city>", or "build a sourcing list of rising startups".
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
| `audit_top_n` | No | `0` | Opt-in deep audit (sorted hire sample + jobs + funding check) of the top N — ~125 credits each |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrich_credit_balance` | — | 0 |
| `enrich_company_search` | filters above, `enrich_profiles="enrich"`, `page_size` | 3 per URL returned + 1 per result enriched = 4 each |
| `enrich_employee_count` ×2 per company | `url`, `use_cache="if-present"`, `coy_name_match="exclude"`; same + `at_date=<today − 182d>` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts) | 1 + `at_date` snapshot (2 Growth+ / 6 other plans) = 3 (Growth+) or 7 per company |
| `enrich_employee_list` (opt-in audit) | `url`, `coy_name_match="exclude"`, `sort_by="recently-joined"`, `enrich_profiles="enrich"`, `page_size` ≤ 10 | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles` (`+1`/employee) = `50 + 14N` (120 for 5 hires) |
| `enrich_company_profile` (opt-in audit funding check) | `funding_data="include"`, `extra="include"`, `use_cache="if-present"` | 1 + 1 + 1 = 3 |
| `enrich_job_search` (opt-in audit) | `search_id`, `when="past-month"` | 2 per call (up to 10 jobs) |

**Estimate (default cohort 15, `audit_top_n=0`):** search 60 + counts 45 (Growth+) or 105 (other plans) = **~105 credits (Growth+) or ~165 (other plans)** — fewer when off-HQ results are dropped before the counts. Each audited company adds `120 + 3 + 2` = **125** (e.g. `audit_top_n=5` → +625, ~730 / ~790 total); `sort_by` is the dominant audit cost. Check `enrich_credit_balance`, quote, and confirm before any call. `enrich_employee_list` is single-page in MCP — audit samples are partial by design.

## Workflow

1. Translate the request into filters: `country` (ISO-2), `city`, `industry` or `description` keywords, `founded_after_year`, `employee_count_min`/`employee_count_max`, optional funding bounds. Show the filter set to the user.
2. Pre-flight `enrich_credit_balance`; quote; confirm.
3. `enrich_company_search(<filters>, enrich_profiles="enrich", page_size="15")`. Keep `linkedin_profile_url` and the enriched `profile` (`name`, `founded_year`, `company_size`, `search_id`, `funding_data` if present). Record `total_result_count`. Do not request a next page unless the user asks (`next_token`).
   - **HQ filter (0 extra credits):** search `country` matches any office, not HQ. When `country` is set, drop results whose enriched `profile.hq.country` differs from it (note how many were dropped) before paying for headcount counts.
4. For each result: `enrich_employee_count(url=..., use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=..., at_date=<today − 182 days>, use_cache="if-present", coy_name_match="exclude")` — never mix `if-present` and `if-recent` across the two snapshots. Skip companies with fewer than 10 employees 6 months ago (noisy base). Growth% = (now − then)/then × 100.
5. Rank by the core score (step 8). If `audit_top_n > 0`, take the top N for audit.
6. Audit each (opt-in only): `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="current", sort_by="recently-joined", enrich_profiles="enrich", page_size="5")` (strict post-filter: keep only profiles whose `experiences[]` contains an entry matching the normalized target `company_linkedin_profile_url` with `ends_at == null`, dropping unrelated same-name companies and subsidiaries) and `enrich_job_search(search_id=..., when="past-month")` (retry once on HTTP 503; report a posting bucket `0` / `1–9` / `10+` — job search caps at 10 per call). Verify funding with `enrich_company_profile(url=..., funding_data="include", extra="include", use_cache="if-present")`: read `extra.total_funding_amount` first; if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`. Never trust a search-time funding filter alone.
7. **Noise filters** (audited companies only; flag, then demote):
   - *Stale*: no sampled hire started within 90 days.
   - *Mismatch*: headcount up > 30% but zero open roles past month.
   - *Contractor/intern skew*: ≥ 60% of sampled hires have intern/contract/volunteer titles.
   - *Rebrand/merge suspicion*: growth > 150% in 6m — verify with the user before ranking.
8. **Breakout score (0–100), identical for every company so the ranking is comparable:** verified 6m headcount growth (80, linear from 0% → 0 to +100% → 80, capped) + funding round dated in the last 18 months in the enriched search profile `funding_data[]` (20). Audited companies subtract 15 per noise flag; audit evidence (recent hires, posting bucket, verified funding) is shown beside the score.
9. Header line: **"Ranked N of `total_result_count` matches"** (plus "M dropped: HQ outside `country`") — the cohort is page 1 of the search, not the whole market.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Company | Founded | HQ country | Employees (6m ago → now) | 6m growth | Postings (audit: 0 / 1–9 / 10+) | Recent hires (audit sample) | Flags | Score | As of |
|---|---|---|---|---|---|---|---|---|---|---|

Preceded by "Ranked N of `total_result_count` matches" and followed by the filter set used and JSON:

```json
{"as_of": "YYYY-MM-DD", "filters": {}, "cohort_size": 0, "total_result_count": 0, "dropped_hq_mismatch": 0, "ranked": [{"name": "", "url": "", "founded_year": 0, "employees_then": 0, "employees_now": 0, "growth_6m_pct": 0.0, "hq_country": "", "postings_bucket": "0 | 1-9 | 10+ | null", "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "recent_hires_90d": null, "flags": [], "score": 0, "audited": false}]}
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
| Enriched `hq.country` differs from `country` | Drop before headcount counts; report the number dropped. |
| Empty search | Suggest loosening one filter at a time (e.g. widen employee range); never fill with guesses. |
