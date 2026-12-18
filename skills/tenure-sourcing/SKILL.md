---
name: tenure-sourcing
description: Source likely-to-move candidates from a target company's function by combining headcount trend, 4-year vest completion timing, role stagnation, and historical move cadence. Use when asked "who at X might be open to a move", "poach from", "timing-based sourcing", or "find people near their 4-year mark".
---

# Tenure Sourcing

Find people in one function at a target company whose current role started long enough ago to be in a move-ready tenure band (via person search with `current_role_before`), then score them on tenure and company momentum.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or domain (resolved via lookup) |
| `function` | Yes | — | e.g. engineering, sales; becomes an unquoted grouped `current_role_title` boolean |
| `country` | Yes | — | ISO alpha-2; required by `enrich_person_search` |
| `tenure_floor_months` | No | `30` | Only people whose current role started at least this long ago (`current_role_before`) |
| `max_candidates` | No | `10` | Search `page_size`; every returned URL is enriched |
| `lookback_months` | No | `12` | Window for headcount trend |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Only if no URL given |
| `enrich_employee_count` | Always `use_cache="if-present"` + `coy_name_match="exclude"` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts): 1 today + `at_date` snapshot 2 (Growth+) or 6 (other plans) | Growth/slowdown check |
| `enrich_person_search` | 3 per URL returned; URLs only | Targets the tenure band directly with `current_role_before` |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 under `if-recent`) | `experiences[]` for tenure math |

Estimate: counts 3 (today 1 + `at_date` snapshot 2 on Growth+; 7 on other plans) + search 10 × 3 = 30 + profiles 10 × 1 = 10 [+2 lookup] → **~43–45 credits on Growth+, ~47–49 on other plans**. Confirm (> 20).

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. Resolve company URL (given, or `enrich_company_lookup(company_domain=..., enrich_profile="skip")`).
3. Trend: `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=<today − lookback_months, YYYY-MM-DD>)` and `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present")` (today) — same cache policy for both points. Change % = (now − then)/then × 100. Label: growing (> +5%), flat (−5..+5), slowing (< −5%).
4. Team in the tenure band: `enrich_person_search(country=<country>, current_company_profile_url=<url>, current_role_title=<function boolean, e.g. engineer OR developer OR SRE>, current_role_before=<today − tenure_floor_months, YYYY-MM-DD>, page_size="<max_candidates>")`. Never wrap multi-word phrases in quotes — group them, e.g. `(site AND reliability)`. Report `total_result_count` as the in-band pool. Then `enrich_person_profile(profile_url=..., use_cache="if-present")` for every returned URL.
   **Strict post-filter:** keep only people whose `experiences[]` include an entry with the target's normalized `company_linkedin_profile_url` and `ends_at == null`, and whose current role `starts_at` is on or before the `current_role_before` date (the first run of `current_role_before` on a new account is a probe — if returned profiles ignore it, say so and rely on this local filter). A future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) counts as current: clamp it to today and label it `"approx (year-only)"`.
5. For each person compute (using clamped dates for any future year-only `ends_at`):
   - `company_tenure_months` = today − earliest `starts_at` at the company.
   - `role_tenure_months` = today − current title `starts_at`.
   - `avg_prior_tenure_months` = mean duration of previous completed experiences.
6. **Score (0–100)**:
   - 4-year vest completion (0–35): company tenure 42–54 months (3.5–4.5y) → 35; 36–41 or 55–60 → 20; else 0.
   - Role stagnation (0–25): role tenure ≥ 30 months with no title change → 25; 24–29 → 15.
   - Move cadence (0–25): `company_tenure_months` ≥ `avg_prior_tenure_months` → 25; within 6 months below → 15.
   - Company momentum (0–15): slowing → 15, flat → 8, growing → 0.
7. Rank; state top reasons per person.

Signals are timing heuristics, not intent — label as such. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Name | Title | Company Tenure | Role Tenure | Avg Prior Tenure | Score | Reasons | API Date |
|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"company":{"url":"","headcount_then":0,"headcount_now":0,"change_pct":0,"trend":"growing|flat|slowing","at_date_then":"YYYY-MM-DD"},"candidates":[{"name":"","profile_url":"","title":"","company_tenure_months":0,"role_tenure_months":0,"avg_prior_tenure_months":0,"score":0,"reasons":[]}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — show balance.
- **404**: company not found — ask for URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial.
- **Null lookup / empty search**: report plainly; suggest a broader `current_role_title` boolean or a lower `tenure_floor_months`; never invent candidates.
- **Missing dates**: exclude from that sub-score and mark `null`.
