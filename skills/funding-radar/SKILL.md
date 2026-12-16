---
name: funding-radar
description: Finds recently funded companies by sector, region, stage, and time window with Enrich Layer, verifies the exact round and investors, and identifies 1-2 likely buyers with opt-in work emails. Use when the user says "who just raised", "funding radar", or "find Series A companies in fintech this quarter".
---

# Funding Radar

Surface companies that raised in a chosen window, verify each round from the company's funding record, and name the people to contact.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `industry` | Yes | — | Sector, maps to `industry` / `description`. |
| `country` | Yes | — | ISO alpha-2. |
| `stage` | Yes | — | `pre-seed`, `seed`, `series-a`, `series-b`, `series-c+`. |
| `window_days` | No | 90 | Look-back for `funding_raised_after`. |
| `max_companies` | No | 10 | `page_size` (≤ 25). |
| `buyer_role` | No | `Founder OR CEO` | Boolean role query for buyer discovery. |
| `employee_count_min` | No | `11` | Floor on `enrich_company_search` to drop 2–10 person shells; lower only for `pre-seed`. |
| `find_email` | No | `false` | Opt-in `enrich_work_email`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (C companies) |
|---|---|---|
| `enrich_credit_balance` | 0 | 1 |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × C |
| `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 1 + 1 + 1 = 3 | 3 × C |
| `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size="5")` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee); single page per MCP call | ≤ `10 + 5×7` = 45 per verified company |
| `enrich_role_lookup` (optional fast try only) | 3, charged even when it returns `null` (the `+1` enrich surcharge is not charged on null) | not in the default estimate |
| `enrich_work_email` | 3 deducted up front (refunded if not found); always async (HTTP 202) | opt-in, ≤ 6 × C |

- Estimate (C=10, all verified, no email) ≈ 40 + 30 + 450 = **520 credits**; with 1–2 emails each ≈ 550–580. Lower `page_size` to `"3"` (31/company) to cut cost. `enrich_role_lookup` is **not** a primary path: live it returned `null` twice for a known CEO while still charging 3 credits per call. Mandatory `enrich_credit_balance` pre-flight and user confirmation (> 20 credits).

## Workflow

1. `enrich_credit_balance`; show estimate; confirm.
2. Map stage → USD band: pre-seed 0–1,999,999; seed 500,000–4,999,999; series-a 5,000,000–19,999,999; series-b 20,000,000–59,999,999; series-c+ ≥ 60,000,000 (no max). Bands are heuristics — final stage comes from `funding_type`.
3. Date math: `funding_raised_after` = today − `window_days` (`YYYY-MM-DD`).
4. `enrich_company_search(country=<country>, industry=<industry>, funding_raised_after=<date>, funding_amount_min=<min>, funding_amount_max=<max>, employee_count_min=<employee_count_min>, page_size=<max_companies>, enrich_profiles="enrich")`. Results can include tiny shells with empty `funding_data[]` even with funding filters — the floor removes most; verification below removes the rest.
5. **Always** verify each with `enrich_company_profile(url=<url>, funding_data="include", extra="include", use_cache="if-present")`. Total raised = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"` (individual rounds are often `null`). Round check: latest `funding_data[]` entry with `announced_date` ≥ `funding_raised_after`; record `funding_type`, `money_raised`, `announced_date`, `investor_list[].name` (strip invisible Unicode control characters such as U+200E/U+200F and deduplicate firm aliases like `GV` / `Google Ventures` within each round). Mark **verified** if `funding_type` matches the requested stage, **stage mismatch** otherwise, **unverified** if no dated entry (exclude from outreach).
6. Buyers (verified only): `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search="Founder OR CEO" (or <buyer_role>), enrich_profiles="enrich", page_size="5")` using boolean rules (`OR` synonyms, quoted phrases, `NOT` exclusions). Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the company URL with `ends_at == null` (live, the default `coy_name_match` pulled an unrelated same-name company and missed the CEO). Keep 1–2 buyers. Optional caveat: `enrich_role_lookup(company_name=<name>, role=<role>)` may be offered as a fast try, but it charges 3 credits even on `null` and must never replace the list + filter path. Never quote a buyer's `summary` verbatim.
7. If `find_email=true`: `enrich_work_email(profile_url)` per buyer; the call always queues (HTTP 202) — record `pending (async)` until the result arrives (then `found` / `not_found`).
8. Rank by `announced_date` desc, then `money_raised` desc. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Company | Round | Amount (USD) | Announced | Investors | Status | Buyer(s) | Email |
|---|---|---|---|---|---|---|---|

JSON:

```json
[{"company": "", "linkedin_url": "", "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "round": {"funding_type": "", "money_raised": null, "announced_date": "YYYY-MM-DD", "investors": []}, "verification": "verified|stage_mismatch|unverified", "buyers": [{"name": "", "title": "", "profile_url": "", "work_email": {"status": "", "value": null}}], "as_of": "YYYY-MM-DD"}]
```

CSV: `company,linkedin_url,funding_type,money_raised,announced_date,investors,verification,buyer_name,buyer_title,buyer_url,email_status,email,as_of`

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return verified rounds so far. |
| 404 | Company missing — drop and note. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; mark `unverified`. |
| Empty search | Suggest widening `window_days` or the adjacent stage band. |
| No buyer after company-URL post-filter | Mark "no buyer found"; optionally offer `enrich_role_lookup` (3 credits even on null). |
| Shell company / empty `funding_data[]` | Mark `unverified`; exclude from outreach. |
| `enrich_work_email` HTTP 202 | Status `pending (async)`; retry later or use `callback_url`; never guess addresses. |
