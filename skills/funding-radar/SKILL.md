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
| `buyer_role` | No | `CEO` | Role for buyer discovery. |
| `find_email` | No | `false` | Opt-in `enrich_work_email`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (C companies) |
|---|---|---|
| `enrich_credit_balance` | 0 | 1 |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × C |
| `enrich_company_profile(funding_data="include")` | 2 | 2 × C |
| `enrich_role_lookup(enrich_profile="enrich")` | 3 + 1 enrich = 4 (charges on 200 even on null match) | ≤ 4 × C |
| `enrich_employee_list(boolean_role_search=...)` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) (single page per MCP call) | fallback, `page_size=2` → ≤ `10 + 2×6` = 22 |
| `enrich_work_email` | 3 (refunded if not found; may be pending/async via `callback_url`) | opt-in, ≤ 6 × C |

- Estimate (C=10, 1 buyer, no email) ≈ 100 credits (+22 per company that needs the employee-list fallback); with email ≈ 130. Mandatory `enrich_credit_balance` pre-flight and user confirmation (> 20 credits).

## Workflow

1. `enrich_credit_balance`; show estimate; confirm.
2. Map stage → USD band: pre-seed 0–1,999,999; seed 500,000–4,999,999; series-a 5,000,000–19,999,999; series-b 20,000,000–59,999,999; series-c+ ≥ 60,000,000 (no max). Bands are heuristics — final stage comes from `funding_type`.
3. Date math: `funding_raised_after` = today − `window_days` (`YYYY-MM-DD`).
4. `enrich_company_search(country, industry, funding_raised_after, funding_amount_min, funding_amount_max, page_size=max_companies, enrich_profiles="enrich")`.
5. Verify each with `enrich_company_profile(url, funding_data="include")`: latest `funding_data[]` entry with `announced_date` ≥ `funding_raised_after`; record `funding_type`, `money_raised`, `announced_date`, `investor_list[].name`. Mark **verified** if `funding_type` matches the requested stage, **stage mismatch** otherwise, **unverified** if no dated entry (exclude from outreach).
6. Buyers (verified only): `enrich_role_lookup(company_name, role=buyer_role, enrich_profile="enrich")`. Null → fallback `enrich_employee_list(url, employment_status="current", boolean_role_search=<role query>, page_size=2)` using boolean rules (`OR` synonyms, quoted phrases, `NOT` exclusions). Keep 1–2 buyers.
7. If `find_email=true`: `enrich_work_email(profile_url)` per buyer; record `found` / `pending` / `not_found`.
8. Rank by `announced_date` desc, then `money_raised` desc. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Company | Round | Amount (USD) | Announced | Investors | Status | Buyer(s) | Email |
|---|---|---|---|---|---|---|---|

JSON:

```json
[{"company": "", "linkedin_url": "", "round": {"funding_type": "", "money_raised": 0, "announced_date": "YYYY-MM-DD", "investors": []}, "verification": "verified|stage_mismatch|unverified", "buyers": [{"name": "", "title": "", "profile_url": "", "work_email": {"status": "", "value": null}}], "as_of": "YYYY-MM-DD"}]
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
| Null role lookup | 3 credits spent; use employee list fallback or mark "no buyer found". |
| `enrich_work_email` pending | Status `pending`; retry later or use `callback_url`; never guess addresses. |
