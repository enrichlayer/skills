---
name: icp-to-outreach
description: Runs an end-to-end, credit-gated outbound funnel with Enrich Layer — ICP company search, growth and funding filters, buyer discovery, then opt-in work emails and tailored drafts — confirming credits between every stage. Use when the user says "ICP to outreach", "build me a full outbound campaign", or "find companies, buyers, and emails".
---

# ICP to Outreach

Go from ICP criteria to buyer-level email drafts in four stages, pausing for credit approval before each one.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| ICP filters | Yes | from `.enrichlayer/gtm-context.md` | `country`, `industry`, `employee_count_min/max` (min defaults to `11` to drop 2–10 person shells), `description`. |
| `max_companies` | No | 10 | Stage 1 `page_size` (≤ 25). |
| `min_growth_pct` | No | 10 | Stage 2 6-month headcount filter. |
| `funding_window_months` | No | 18 | Stage 2 recent-round filter (optional). |
| `buyer_role` | Yes | — | e.g. `VP Finance`. |
| `find_email` | No | `false` | Stage 4 opt-in. |
| `offer` | No | from GTM context | One-line value prop. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Stage | Tool | Credits |
|---|---|---|
| 0 | `enrich_credit_balance` | 0 (re-checked before every stage) |
| 1 | `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result → 4 × C |
| 2 | `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` × 2 (now + `at_date`) | 1 + `at_date` snapshot 2 (Growth+) or 6 (other plans) → 3 × C or 7 × C |
| 2 | `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 3 × C |
| 3 | `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size≤3)` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) → ≤ `10 + 3×7` = 31 × K |
| 3 | `enrich_role_lookup` (optional fast try only, never primary) | 3, charged even when it returns `null` |
| 4 | `enrich_work_email` | 3 per buyer deducted up front (refunded if not found); always async (HTTP 202) → `pending (async)` |

- Example (C=10, K=5 survivors, 1 buyer each): Stage 1 = 40, Stage 2 = 60 on Growth+ (100 on other plans), Stage 3 ≤ 155, Stage 4 = 15 → ≈ 270 (Growth+) or 310 total. **Each stage needs explicit user confirmation** (all exceed 20 credits).
- `enrich_employee_list` is single-page in MCP and caps `page_size` at 10 with `enrich_profiles="enrich"`.

## Workflow

1. **Stage 0:** `enrich_credit_balance`; show full funnel estimate; confirm Stage 1.
2. **Stage 1:** `enrich_company_search(country=<country>, industry=<industry>, employee_count_min=<min, default 11>, employee_count_max=<max>, description=<keywords>, page_size=<max_companies>, enrich_profiles="enrich")`. Show list; confirm Stage 2 estimate.
3. **Stage 2:** `t_minus_6m` = today − 6 months (clamp month end). `enrich_employee_count(url=<url>, use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<url>, at_date=t_minus_6m, use_cache="if-present", coy_name_match="exclude")` (same cache policy on both); growth % = (now − then)/then × 100. `enrich_company_profile(url=<url>, funding_data="include", extra="include", use_cache="if-present")`; total funding = `extra.total_funding_amount` first (else sum non-null rounds, labelled `"partial (N undisclosed rounds)"`); recent round = `announced_date` within `funding_window_months`. Keep companies with growth ≥ `min_growth_pct` OR a recent round. Show survivors; re-check balance; confirm Stage 3.
4. **Stage 3:** `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<role query>, enrich_profiles="enrich", page_size="3")`. Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the company URL with `ends_at == null` (drops same-name companies and subsidiaries). Boolean rules: quote phrases, `OR` between synonyms, `NOT` to exclude, e.g. `("VP Finance" OR CFO OR "Head of Finance") NOT assistant`. If none survive, report "no buyer found"; `enrich_role_lookup(company_name=<name>, role=<buyer_role>)` may be offered only as an optional fast try, warning it charges 3 even on null (it returned `null` for a known CEO live). Pick 1 buyer per company (most senior title). Confirm Stage 4.
5. **Stage 4:** If `find_email=true`, `enrich_work_email(profile_url)` per buyer; the call always queues (HTTP 202) — record `pending (async)` until delivered via `callback_url` or dashboard logs (then `found` / `not_found`). Draft ≤ 120-word emails citing one dated signal (growth with dates, or round with `announced_date`) per account. Ground personalization in the buyer's `headline`, `experiences[]`, and `activities[]` — **never quote `summary` verbatim** (junk/placeholder text observed live).
6. Never fabricate signals or fields; stamp every claim with its API date. Stop immediately if the user declines a stage and return results so far.

## Output Format

| Company | 6m growth | Last round (date) | Buyer | Title | Email status | Subject |
|---|---|---|---|---|---|---|

JSON:

```json
{"stages": {"companies_found": 0, "passed_filter": 0, "buyers_found": 0, "emails_found": 0, "emails_pending": 0}, "rows": [{"company": "", "growth_pct": 0, "last_round": {"type": "", "date": "YYYY-MM-DD"}, "buyer": {"name": "", "title": "", "profile_url": ""}, "work_email": {"status": "found|pending (async)|not_found|not_requested", "value": null}, "draft": {"subject": "", "body": ""}, "as_of": "YYYY-MM-DD"}], "credits_used": 0}
```

CSV: `company,linkedin_url,growth_pct,last_round_type,last_round_date,buyer_name,buyer_title,buyer_url,email_status,email,subject,body,as_of`

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits — stop at current stage and export partial funnel. |
| 404 | Company/person missing — drop row, note it. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; then skip row and flag. |
| Empty stage | Report zero survivors and suggest relaxing the stage filter; do not proceed. |
| No buyer after post-filter | Mark "no buyer found"; an optional `enrich_role_lookup` try costs 3 even on null. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| `enrich_work_email` HTTP 202 | Status `pending (async)`; keep the draft; tell the user to retry later or use `callback_url`. Never guess addresses. |
