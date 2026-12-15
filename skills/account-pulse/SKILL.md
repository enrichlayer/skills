---
name: account-pulse
description: Checks up to 25 accounts for dated 30-day buying triggers (funding, new hires, departures, hiring, company updates) with Enrich Layer and surfaces a target buyer plus an evidence-cited opener for each. Use when the user says "what changed at my accounts", "account pulse", or "find buying triggers this month".
---

# Account Pulse

Scan a short account list for verifiable buying triggers from the last 30 days and pair each account with a buyer and a cited opener.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `domains` or `linkedin_urls` | Yes | — | Up to 25 accounts. |
| `buying_function` | Yes | — | e.g. `security`, `finance`, `revops`. Drives role search. |
| `window_days` | No | 30 | Trigger look-back window. |
| `country` | No | — | Filter for employee list. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrich_credit_balance` | 0 | once |
| `enrich_company_lookup` | 2 (charges on null) | 2 — only when given a domain |
| `enrich_company_profile(funding_data="include")` | 2 | 2 |
| `enrich_employee_list(sort_by="recently-joined", boolean_role_search=...)` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `sort_by` (`+50`/call, `+10`/employee) | `page_size=5` → ≤ `10 + 50 + 5×16` = 140 |
| `enrich_employee_list(employment_status="past", sort_by="recently-left", boolean_role_search=...)` | same as above | `page_size=5` → ≤ 140 |
| `enrich_employee_list(boolean_role_search=...)` (buyer fallback, no `sort_by`) | 3/employee + `+10`/call + `+3`/employee | `page_size=3` → ≤ 28, only if step 5 finds no buyer |
| `enrich_job_search(when="past-month")` | 2 | 2 |
| `enrich_person_profile` | 1 (+1 `if-recent`) | ≤ 2 for the chosen buyer |

- Estimate ≤ **288 credits per account** (`2 + 2 + 140 + 140 + 2 + 2`), ≤ 316 if the buyer fallback runs (25 accounts ≤ 7,900). `sort_by` is essential here (recent joiners/leavers) and is the dominant cost. `enrich_credit_balance` is mandatory first; always confirm. Offer a "light" mode that skips departures to save 140 per account (≤ 148 per account).
- Single-page limits: `enrich_employee_list` and `enrich_job_search` return one page per MCP call — no further pagination is possible, so keep `page_size` small and say results are a sample.
- Charge-on-null: pass LinkedIn URLs when available to skip `enrich_company_lookup`.

## Workflow

1. Cap at 25 accounts, dedupe. `enrich_credit_balance`; show estimate; confirm.
2. Resolve domains with `enrich_company_lookup(company_domain=<domain>)` only when no LinkedIn URL was given.
3. `cutoff` = today − `window_days` (e.g. 2026-12-15 − 30 = 2026-11-15).
4. `enrich_company_profile(url, funding_data="include")`: triggers = `funding_data[]` with `announced_date` ≥ cutoff; `updates[]` with `posted_on` ≥ cutoff. Keep `search_id`.
5. New hires: `enrich_employee_list(url, employment_status="current", sort_by="recently-joined", boolean_role_search=<function query>, page_size=5)`. A trigger only if the returned experience `starts_at` ≥ cutoff.
6. Departures: `enrich_employee_list(url, employment_status="past", sort_by="recently-left", boolean_role_search=<function query>, page_size=5)`. Trigger only if `ends_at` ≥ cutoff.
7. Hiring: `enrich_job_search(search_id=<search_id>, when="past-month", keyword=<function keyword>)`; count jobs and keep `list_date`.
8. Boolean role rules: `boolean_role_search` uses `OR` between titles, quotes for phrases, `NOT` to exclude, ≤ 255 chars, e.g. `("head of security" OR CISO OR "security director") NOT intern`.
9. Target buyer: the most senior current employee matching the function from step 5 (or a dedicated `enrich_employee_list(employment_status="current", boolean_role_search=..., page_size=3)` call if none); confirm with `enrich_person_profile(profile_url)` for title and tenure.
10. Opener: one sentence citing exactly one dated trigger, e.g. "Saw your Series B announced 2026-11-20 — …". No trigger → "No verified trigger in window"; use a role-based opener and label it as such.
11. Rank accounts by trigger count, then recency. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Account | Triggers (date) | Buyer | Title | Opener | As of |
|---|---|---|---|---|---|

JSON:

```json
[{"account": "", "linkedin_url": "", "triggers": [{"type": "funding|new_hire|departure|hiring|update", "detail": "", "date": "YYYY-MM-DD", "source_field": "funding_data[].announced_date"}], "buyer": {"name": "", "title": "", "profile_url": ""}, "opener": "", "as_of": "YYYY-MM-DD"}]
```

CSV: `account,trigger_count,top_trigger,top_trigger_date,buyer_name,buyer_title,buyer_url,opener,as_of`

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return accounts processed so far. |
| 404 | Account not found — skip and list. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; mark trigger source `unavailable`. |
| Empty employee list / no jobs | "No verified trigger" for that source; never infer. |
| Null lookup | Account unresolved (2 credits spent). |
| `enrich_work_email` pending | Not called here; hand off to `signal-led-outreach` if the user wants emails. |
