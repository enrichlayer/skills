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
| `include_recency_sort` | No | `false` | Opt-in `sort_by` pulls for recent joiners / departures (`+50 + 10/employee` each). |
| `include_email` | No | `false` | Opt-in `enrich_work_email` for each buyer (async). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrich_credit_balance` | 0 | once |
| `enrich_company_lookup` | 2 (charges on null) | 2 — only when given a domain |
| `enrich_company_profile(funding_data="include")` | 2 | 2 |
| `enrich_employee_list(coy_name_match="exclude", employment_status="current", enrich_profiles="enrich", page_size="10")` | 3/employee + `enrich_profiles` `+1`/employee; no `sort_by` | `10×4` = 40 |
| `enrich_job_search(when="past-month")` | 2 per call, up to 10 jobs | 2 |
| `enrich_employee_list(boolean_role_search=...)` (buyer fallback) | 3/employee + `+10`/call + `+3`/employee | `page_size=3` → ≤ 28, only if step 5 finds no buyer |
| `enrich_employee_list(sort_by="recently-joined" \| "recently-left", ...)` (**opt-in only**) | adds `sort_by` `+50`/call `+10`/employee on top of the above | `page_size=5` with `boolean_role_search` → ≤ `10 + 50 + 5×16` = 140 per sort |
| `enrich_work_email` (opt-in) | 3 deducted up front, refunded if not found | 3 — always async (HTTP 202) |

- Default estimate ≤ **46 credits per account** (`2 + 2 + 40 + 2`), ≤ 74 if the buyer fallback runs (25 accounts ≤ 1,150 / 1,850). The enriched employee list already carries `experiences[]` with dates, so no separate `enrich_person_profile` is needed for the buyer.
- `sort_by` is **opt-in**: quote `+50 + 10/employee` (≤ 140 per sorted call) and only run `sort_by="recently-joined"` / `"recently-left"` when the user explicitly asks for a recency-sorted sample or departures. `enrich_credit_balance` is mandatory first; always confirm.
- Single-page limits: `enrich_employee_list` and `enrich_job_search` return one page per MCP call — no further pagination is possible, so say results are a sample (`"10+"` when `next_page_no` is present).
- Charge-on-null: pass LinkedIn URLs when available to skip `enrich_company_lookup`.

## Workflow

1. Cap at 25 accounts, dedupe. `enrich_credit_balance`; show estimate; confirm.
2. Resolve domains with `enrich_company_lookup(company_domain=<domain>)` only when no LinkedIn URL was given.
3. `cutoff` = today − `window_days` (e.g. 2026-12-15 − 30 = 2026-11-15).
4. `enrich_company_profile(url=<url>, funding_data="include")`: triggers = `funding_data[]` with `announced_date` ≥ cutoff; **`updates[]`** (up to 100 dated posts, the richest trigger source) with `posted_on` ≥ cutoff. Profile dates are `{day, month, year}` objects. Keep `search_id`.
5. People: `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", enrich_profiles="enrich", page_size="10")`. Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null`. Filter dates locally: new hire = that entry's `starts_at` ≥ cutoff (title matching `buying_function` ranks first). Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)".
6. Departures / recency (opt-in only): if the user asked, `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="past", sort_by="recently-left", boolean_role_search=<function query>, page_size="5")` (or `employment_status="current", sort_by="recently-joined"`) at the quoted `+50 + 10/employee`; trigger only if `ends_at` (clamped) ≥ cutoff. Without opt-in, report departures as "not checked (opt-in)".
7. Hiring: `enrich_job_search(search_id=<search_id>, when="past-month", keyword=<function keyword>)`; retry once on HTTP 503. Count = `len(job)` if `< 10` and no `next_page_no`, else `"10+"`. `job[].list_date` is an ISO `"YYYY-MM-DD"` string (not a `{day, month, year}` object) — compare it to cutoff as a date string.
8. Boolean role rules: `boolean_role_search` uses `OR` between titles, quotes for phrases, `NOT` to exclude, ≤ 255 chars, e.g. `("head of security" OR CISO OR "security director") NOT intern`.
9. Target buyer: the most senior post-filtered current employee matching the function from step 5 (or a dedicated `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<function query>, page_size="3")` call if none, with the same company-URL post-filter); title and tenure come from the enriched `experiences[]`. Never quote a person's `summary` verbatim. Opt-in email: `enrich_work_email(profile_url=<buyer url>)` always queues (HTTP 202) — mark the row `pending (async)`.
10. Opener: one sentence citing exactly one dated trigger, e.g. "Saw your Series B announced 2026-11-20 — …". No trigger → "No verified trigger in window"; use a role-based opener and label it as such.
11. Rank accounts by trigger count, then recency. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Account | Triggers (date) | Buyer | Title | Opener | As of |
|---|---|---|---|---|---|

JSON:

```json
[{"account": "", "linkedin_url": "", "triggers": [{"type": "funding|new_hire|departure|hiring|update", "detail": "", "date": "YYYY-MM-DD", "source_field": "funding_data[].announced_date | updates[].posted_on | job[].list_date"}], "jobs_past_month": "3 | 10+", "buyer": {"name": "", "title": "", "profile_url": "", "work_email_status": "not_requested | pending (async)"}, "opener": "", "as_of": "YYYY-MM-DD"}]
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
| `enrich_work_email` HTTP 202 | Opt-in only; mark `pending (async)` (3 credits up front, refunded if not found; delivered via `callback_url` or dashboard logs). |
| Profile fails company-URL post-filter | Drop it (same-name/subsidiary noise). |
