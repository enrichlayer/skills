---
name: portfolio-pulse
description: Monitor a portfolio of companies for headcount change, leadership arrivals and departures, hiring velocity, company updates, and new funding, saving dated local snapshots and diffing them against the previous run. Use when asked for a "portfolio pulse", "monthly portfolio check-in", or "what changed across my portfolio".
---

# Portfolio Pulse

Produce a periodic, dated health check across a list of portfolio companies and highlight what changed since the last snapshot.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Portfolio domains or company URLs | Yes | — | 1–25 companies |
| Window | No | 90 days | Used for `at_date` and leadership-move cutoffs |
| Leadership filter | No | `(Chief OR VP OR Head OR Director OR Founder)` | `boolean_role_search` |
| Moves sample size | No | 5 | `page_size` for each `enrich_employee_list` call |
| Snapshot dir | No | `.enrichlayer/portfolio-snapshots/` | One file per run: `<YYYY-MM-DD>.json` |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost per company |
|---|---|---|
| `enrich_credit_balance` | — | 0 (once) |
| `enrich_company_lookup` | `company_domain` | 2 (charged on null) — only on first run; cache resolved URLs in the snapshot |
| `enrich_company_profile` | `url`, `funding_data="include"` | 2 |
| `enrich_employee_count` ×2 | `url`, `use_cache="if-present"`, `coy_name_match="exclude"`; same + `at_date=<today − window>` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts) | 1 + `at_date` snapshot 2 (Growth+) or 6 (other plans) = 3 or 7 |
| `enrich_employee_list` ×2 | `coy_name_match="exclude"`, `sort_by="recently-joined"` and `sort_by="recently-left"` with `employment_status` `current` / `past` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `sort_by` (`+50`/call, `+10`/employee) → ≤ `10 + 50 + 5×16` = 140 per call, 280 for both |
| `enrich_job_search` | `search_id`, `when="past-month"` (up to 10 jobs per call) | 2 |

**Estimate:** ≤ 287 credits per company on repeat runs on Growth+ (≤ 291 on other plans; +2 first run for the domain lookup). 10 companies ≈ 2,870–2,910 credits. `sort_by` is essential (recent arrivals/departures) and is most of the cost. Always check `enrich_credit_balance`, quote, and confirm (> 20 credits). Each `enrich_employee_list` call is one page only — leadership moves are a recent sample.

## Workflow

1. Load the most recent prior snapshot in the snapshot dir (if any) and reuse its resolved `url` / `search_id` to skip lookups.
2. Dates: `today`, `window_start = today − window days`.
3. Pre-flight `enrich_credit_balance`; quote; confirm.
4. For unresolved domains: `enrich_company_lookup(company_domain=...)`.
5. `enrich_company_profile(url=..., funding_data="include")` → `funding_data[]`, `search_id`, `company_size`, and dated `updates[]` (up to 100 posts — keep those with `posted_on` ≥ `window_start` as headline evidence of launches, hires, and announcements).
6. `enrich_employee_count(url=..., employment_status="current", use_cache="if-present", coy_name_match="exclude")` and the same with `at_date=<window_start>` → growth % (never mix `if-present` and `if-recent` across snapshots or runs).
7. Arrivals: `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=<filter>, employment_status="current", sort_by="recently-joined", page_size="5")`; keep only profiles whose `experiences[]` has an entry with the normalized portfolio `company_linkedin_profile_url`, `ends_at == null`, and `starts_at` ≥ `window_start`.
8. Departures: `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=<filter>, employment_status="past", sort_by="recently-left", page_size="5")`; keep only profiles whose matching-company experience has `ends_at` ≥ `window_start`. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)". Same-name companies and subsidiaries that fail the URL match are dropped.
9. `enrich_job_search(search_id=..., when="past-month")`; retry once on HTTP 503. Open roles = `len(job)` if `< 10` and no `next_page_no`, else `"10+"`. `list_date` is an ISO `"YYYY-MM-DD"` string.
10. Write `.enrichlayer/portfolio-snapshots/<today>.json`. If a file for today exists, overwrite only after confirming.
11. Diff vs prior snapshot: headcount delta, new funding rounds (in current `funding_data[]` but not prior), new arrivals/departures (by profile URL), open-role delta (if either side is `"10+"`, report the direction only, e.g. `"10+ (was 4)"`), new `updates[]` since the prior snapshot.
12. Status per company: **Red** if headcount ↓ > 10% in window or a Chief/Founder departed; **Amber** if headcount ↓ 3–10%, open roles ↓ > 50%, or any VP departure; **Green** otherwise. Explain each flag with its dated evidence.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Markdown table: `Company | Status | Employees (Δ window) | Open roles (Δ vs last) | New funding | Leaders joined | Leaders left | Latest update (date) | As of`, then a "Needs attention" bullet list.

Snapshot file schema:

```json
{"as_of": "YYYY-MM-DD", "window_days": 90, "companies": [{"domain": "", "url": "", "search_id": "", "employees_now": 0, "employees_window_start": 0, "growth_pct": 0.0, "open_roles_past_month": "3 | 10+", "updates": [{"posted_on": "", "summary": ""}], "funding_rounds": [{"type": "", "date": "", "amount_usd": 0}], "arrivals": [{"name": "", "title": "", "profile_url": "", "start": ""}], "departures": [{"name": "", "title": "", "profile_url": "", "end": ""}], "status": "green|amber|red", "flags": []}]}
```

A CSV with the summary table columns is available on request.

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask the user to reconnect. |
| 403 | Out of credits — stop, save a partial snapshot marked `"partial": true`. |
| 404 | Company not found — keep prior values, flag "not refreshed". |
| 429 | Back off 2s/4s/8s; then continue with remaining companies. |
| 503 | Retry once; mark metric null for this run. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Profile fails company-URL post-filter | Drop it (same-name/subsidiary noise). |
| No prior snapshot | Report baseline only; diffs start next run. |
| Corrupt snapshot file | Ignore it, warn, and do not overwrite it. |
