---
name: account-pulse
description: Checks up to 25 accounts for dated 30-day buying triggers (funding, company updates, hiring; new hires / departures (opt-in, up to 140 credits per sort)) with Enrich Layer for about 4–6 credits per account, and surfaces a target buyer plus an evidence-cited opener for each triggered account. Use when the user says "what changed at my accounts", "account pulse", or "find buying triggers this month".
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

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrich_credit_balance` | 0 | once |
| `enrich_company_lookup` | 2 (charges on null) | 2 — only when given a domain |
| `enrich_company_profile(funding_data="include", use_cache="if-present")` | 2 (+1 if the `if-recent` default applies) | 2 |
| `enrich_job_search(when="past-month")` | 2 per call, up to 10 jobs | 2 |
| `enrich_employee_list(boolean_role_search=..., enrich_profiles="enrich", page_size="3")` (buyer lookup) | 3/employee + `+10`/call + `+3`/employee + `+1`/employee enrich | ≤ `10 + 3×7` = 31 — **only on accounts with ≥ 1 trigger** |
| `enrich_employee_list(sort_by="recently-joined" \| "recently-left", ...)` (**opt-in only**) | adds `sort_by` `+50`/call `+10`/employee | `page_size=5` with `boolean_role_search` → ≤ `10 + 50 + 5×16` = 140 per sort |
| `enrich_work_email` (opt-in) | 3 deducted up front, refunded if not found | 3 — always async (HTTP 202) |

- Default estimate ≈ **4–6 credits per account** (profile 2 + jobs 2, +2 when a domain lookup is needed; 25 accounts ≈ 100–150), plus ≤ 31 per **triggered** account for the buyer lookup. No default employee sample is pulled: an unsorted 10-person page almost never contains a 30-day hire and cost 40 credits per account.
- New hires / departures are **opt-in, up to 140 credits per sort**: quote `+50 + 10/employee` and only run `sort_by="recently-joined"` / `"recently-left"` when the user explicitly asks. `enrich_credit_balance` is mandatory first; always confirm.
- Single-page limits: `enrich_employee_list` and `enrich_job_search` return one page per MCP call — say results are a sample (`"10+"` when `next_page_no` is present).
- Charge-on-null: pass LinkedIn URLs when available to skip `enrich_company_lookup`.

## Workflow

1. Cap at 25 accounts, dedupe. `enrich_credit_balance`; show estimate; confirm.
2. Resolve domains with `enrich_company_lookup(company_domain=<domain>)` only when no LinkedIn URL was given.
3. `cutoff` = today − `window_days` (e.g. 2026-12-15 − 30 = 2026-11-15).
4. `enrich_company_profile(url=<url>, funding_data="include", use_cache="if-present")`: triggers = `funding_data[]` with `announced_date` ≥ cutoff; **`updates[]`** (up to 100 dated posts, the richest trigger source) with `posted_on` ≥ cutoff. Profile dates are `{day, month, year}` objects. Keep `search_id`.
5. Hiring: `enrich_job_search(search_id=<search_id>, when="past-month", keyword=<function keyword>)`; retry once on HTTP 503. Count = `len(job)` if `< 10` and no `next_page_no`, else `"10+"`. `job[].list_date` is an ISO `"YYYY-MM-DD"` string (not a `{day, month, year}` object) — compare it to cutoff as a date string. `0` postings → "0 LinkedIn postings (may recruit off-LinkedIn)", not a trigger.
6. New hires / departures (opt-in only, up to 140 credits per sort): if the user asked, `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", sort_by="recently-joined", boolean_role_search=<function query>, page_size="5")` and/or `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="past", sort_by="recently-left", boolean_role_search=<function query>, page_size="5")`. Trigger only if `starts_at` / `ends_at` (clamped) ≥ cutoff. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)". Without opt-in, report new hires and departures as "not checked (opt-in)".
7. Boolean role rules: `boolean_role_search` uses `OR` between titles, quotes for phrases, `NOT` to exclude, ≤ 255 chars, e.g. `("head of security" OR CISO OR "security director") NOT intern`.
8. Re-check balance, then for **triggered accounts only** (≥ 1 trigger from steps 4–6): `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<function query>, enrich_profiles="enrich", page_size="3")`. Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null`. Buyer = the most senior survivor (a recency-sorted opt-in result can be reused instead of a new call). Accounts with no trigger get no buyer call ("no trigger — buyer not looked up").
9. Never quote a person's `summary` verbatim. Opt-in email: `enrich_work_email(profile_url=<buyer url>)` always queues (HTTP 202) — mark the row `pending (async)`.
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
| No trigger in window | Skip the buyer lookup (0 credits); list the account as "no verified trigger". |
| Empty employee list / no jobs | "No verified trigger" for that source; never infer. |
| Null lookup | Account unresolved (2 credits spent). |
| `enrich_work_email` HTTP 202 | Opt-in only; mark `pending (async)` (3 credits up front, refunded if not found; delivered via `callback_url` or dashboard logs). |
| Profile fails company-URL post-filter | Drop it (same-name/subsidiary noise). |
