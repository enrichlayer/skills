---
name: tenure-sourcing
description: Source likely-to-move candidates from a target company's function by combining headcount trend, vesting-cliff timing, role stagnation, and historical move cadence. Use when asked "who at X might be open to a move", "poach from", "timing-based sourcing", or "find people near their 4-year mark".
---

# Tenure Sourcing

Score a target company's current team in one function on move-readiness signals derived from tenure and company momentum.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or domain (resolved via lookup) |
| `function` | Yes | — | e.g. engineering, sales; becomes `boolean_role_search` |
| `country` | No | none | Employee list filter |
| `lookback_months` | No | `12` | Window for headcount trend |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Only if no URL given |
| `enrich_employee_count` | Always `use_cache="if-present"` + `coy_name_match="exclude"` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts): 1 today + `at_date` snapshot 2 (Growth+) or 6 (other plans) | Growth/slowdown check |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee); `country` `+3`/employee | Function team; **one page per MCP call**, `page_size` ≤ 10 with `enrich_profiles="enrich"` |

Estimate: counts 3 (today 1 + `at_date` snapshot 2 on Growth+; 7 on other plans) + 80 (10 enriched via `boolean_role_search`: `10 + 10×7`; +30 with `country`) [+2 lookup] → **~83–85 credits on Growth+, ~87–89 on other plans**. Confirm (> 20).

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. Resolve company URL (given, or `enrich_company_lookup(company_domain=...)`).
3. Trend: `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=<today − lookback_months, YYYY-MM-DD>)` and `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present")` (today) — same cache policy for both points. Change % = (now − then)/then × 100. Label: growing (> +5%), flat (−5..+5), slowing (< −5%).
4. Team: `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=<function boolean, e.g. "engineer" OR "developer" OR "SRE">, employment_status="current", enrich_profiles="enrich", page_size="10", country=?)`.
   **Strict post-filter:** keep only people whose `experiences[]` include an entry with the target's normalized `company_linkedin_profile_url` and `ends_at == null`. A future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) counts as current: clamp it to today and label it `"approx (year-only)"`.
5. For each person compute (using clamped dates for any future year-only `ends_at`):
   - `company_tenure_months` = today − earliest `starts_at` at the company.
   - `role_tenure_months` = today − current title `starts_at`.
   - `avg_prior_tenure_months` = mean duration of previous completed experiences.
6. **Score (0–100)**:
   - Vesting cliff (0–35): company tenure 42–54 months (3.5–4.5y) → 35; 36–41 or 55–60 → 20; else 0.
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
- **Null lookup / empty list**: report plainly; suggest a broader `boolean_role_search`; never invent candidates.
- **Missing dates**: exclude from that sub-score and mark `null`.
