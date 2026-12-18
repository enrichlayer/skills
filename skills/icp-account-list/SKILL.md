---
name: icp-account-list
description: Builds a ranked target account list from structured ICP criteria using Enrich Layer company search, 6-month headcount growth, verified funding, and active hiring, with opt-in buyer lookup and dated outreach drafts. Use when the user says "build an account list", "find companies matching my ICP", "rank ICP accounts by growth and hiring", "ICP to outreach", or "find companies, buyers, and emails".
---

# ICP Account List

Search companies that match an ICP, then rank them by verified 6-month headcount growth and open-role volume. Optionally continue to one buyer per account and a dated outreach draft, pausing for credit approval before each stage.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `country` | Yes | — | ISO 3166-1 alpha-2, e.g. `US`. Also used as the `hq.country` post-filter. |
| `industry` | No | from `.enrichlayer/gtm-context.md` | Maps to `industry`. |
| `employee_count_min` / `employee_count_max` | No | `11` / — | Headcount band. Keep the `11` floor unless pre-seed/micro companies are requested — search returns 2–10 person shells with empty `funding_data[]` even under funding filters. |
| `description` | No | — | Boolean keywords, e.g. `"data platform" OR "ETL"`. |
| `founded_after_year` | No | — | Optional age filter. |
| `max_accounts` | No | 10 | 1–25; controls `page_size`. |
| `job_keyword` | No | — | Narrows the hiring search to a function (e.g. `engineer`). |
| `include_buyers` | No | `false` | Opt-in Stage 3: one buyer per ranked account. |
| `buyer_role` | If `include_buyers` | — | e.g. `VP Finance`. |
| `draft_outreach` | No | `false` | Opt-in Stage 4: one ≤ 120-word draft per buyer (needs `include_buyers=true`). |
| `offer` | No | from GTM context | One-line value prop for drafts. |
| `find_email` | No | `false` | Opt-in `enrich_work_email` per buyer in Stage 4. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Stage | Tool | Credits | Per-run (N accounts, K buyers) |
|---|---|---|---|
| 0 | `enrich_credit_balance` | 0 | Re-checked before every stage |
| 1 | `enrich_company_search` (no `enrich_profiles`) | 3 per URL | 3 × N |
| 1 | `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 1 + 1 + 1 = 3 | 3 × N |
| 2 | `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` × 2 | 1 today + `at_date` snapshot 2 (Growth+) or 6 (other plans); omitting `use_cache` returns HTTP 400 on `if-recent` accounts | 3 × N or 7 × N |
| 2 | `enrich_job_search(when="past-month")` | 2 per request, up to 10 jobs | 2 × N |
| 3 (opt-in) | `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size="3")` | 3/employee + `boolean_role_search` (+10/call, +3/employee) + `enrich_profiles` (+1/employee) | ≤ 31 × K |
| 4 (opt-in) | Drafts | 0 (reuse fetched profiles, `updates[]`, jobs) | 0 |
| 4 (opt-in) | `enrich_work_email` | 3 per buyer deducted up front (refunded if not found); always async (HTTP 202) | 3 × K |

- Default list estimate = **11 × N credits on Growth+, 15 × N on other plans** (N=10 → 110 / 150). `enrich_profiles="enrich"` is not used on search because Stage 1 already fetches `enrich_company_profile` for every row (saves 1 × N).
- Opt-in stages: buyers ≤ 31 per account (K=5 → ≤ 155), emails 3 per buyer. Pre-flight `enrich_credit_balance` is mandatory; every stage over 20 credits needs explicit user confirmation with the estimate.
- Rows dropped by the `hq.country` post-filter have already cost 6 credits (search + profile) but are not charged for counts, jobs, or buyers.
- No charge-on-null tools are used by default. `enrich_company_search` returns one page per call; only request another page with `next_token` after re-confirming credits.

## Workflow

1. Load defaults from `.enrichlayer/gtm-context.md` if present; user inputs override.
2. Call `enrich_credit_balance`; show estimate `11 × max_accounts` (Growth+) or `15 × max_accounts` (other plans), plus opt-in stage estimates; get confirmation if > 20.
3. **Stage 1 — search:** `enrich_company_search(country=<country>, industry=<industry>, employee_count_min=<min, default 11>, employee_count_max=<max>, description=<keywords>, founded_after_year=<year>, page_size=<max_accounts>)`. Keep each `linkedin_profile_url`.
4. **Stage 1 — verify:** `enrich_company_profile(url=<linkedin_url>, funding_data="include", extra="include", use_cache="if-present")`. Keep `name`, `website`, `industry`, `company_size`, `hq`, `search_id`, `updates[]`. Total funding = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`. Empty funding → "not on file" (never 0). Drop shells below the employee floor.
5. **HQ post-filter:** search can return companies headquartered elsewhere. Drop every row where `hq.country != country` (case-insensitive ISO alpha-2) and report `"dropped N rows: HQ outside <country>"` with their names. No further calls on dropped rows.
6. Date math: `today` = current date; `t_minus_6m` = same day 6 months earlier (clamp to month end, e.g. 2026-08-31 → 2026-02-28). Format `YYYY-MM-DD`.
7. **Stage 2 — growth:** `enrich_employee_count(url=<linkedin_url>, employment_status="current", use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<linkedin_url>, at_date="<t_minus_6m>", use_cache="if-present", coy_name_match="exclude")` (never mix `if-present` and `if-recent` across the two snapshots). Growth % = `(now − then) / then × 100`; if `then` is 0 or null, mark `n/a`.
8. **Stage 2 — hiring:** if `search_id` exists, `enrich_job_search(search_id=<search_id>, when="past-month"[, keyword=<job_keyword>])`; retry once on HTTP 503. Jobs = `len(job)` when `< 10` and no `next_page_no`, otherwise `"10+"`. Zero jobs → label `"0 LinkedIn postings (may recruit off-LinkedIn)"` and add flag `off_linkedin_hiring_possible`; never present it as "not hiring". Missing `search_id` → hiring `unknown` (no charge).
9. **Score (0–100)** with the shared bands also used by `account-prioritizer`:

   | Signal | High | Medium | Low | None |
   |---|---|---|---|---|
   | 6m growth | ≥ 20% → 50 | 5–19% → 30 | 0–4% → 10 | negative → 0 |
   | Jobs (past month) | `"10+"` → 40 | 3–9 → 25 | 1–2 → 10 | 0 → 0, flagged off-LinkedIn |

   ICP fit 10 pts (all filters matched, HQ in `country`). Unknown components score 0 and are flagged. Sort by score desc, then growth desc.
10. **Stage 3 — buyers (only if `include_buyers=true`):** re-check balance, show `≤ 31 × K` for the top K accounts, confirm. `enrich_employee_list(url=<linkedin_url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<role query>, enrich_profiles="enrich", page_size="3")`. Boolean rules: quote phrases, `OR` between synonyms, `NOT` to exclude, e.g. `("VP Finance" OR CFO OR "Head of Finance") NOT assistant`. Strict post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null` (drops same-name companies and subsidiaries). Pick the most senior survivor; none → "no buyer found". `enrich_role_lookup` is never used by default (it charged 3 and returned `null` for a known CEO live).
11. **Stage 4 — drafts (only if `draft_outreach=true`):** apply the `signal-led-outreach` hook rules with no extra calls. Date each buyer `activities[]` item by decoding its LinkedIn activity ID (`urn:li:activity:<id>` → `BigInt(id) >> 22n` = epoch ms → UTC `YYYY-MM-DD`; for reshares this is the original post date, an upper bound on age). Hooks must be within 90 days: in-window decoded activity > company `updates[].posted_on` > job `list_date` > growth (with both snapshot dates) or round (`announced_date`). Non-decodable activities are `undated`, rank below every dated signal, and are never called recent. Draft ≤ 120 words citing one dated hook; never quote `summary`. If `find_email=true`, `enrich_work_email(profile_url=<buyer_url>)` → record `pending (async)` (HTTP 202) until delivered via `callback_url` or dashboard logs.
12. Never fabricate signals or fields; stamp every claim with its API date. Stop when the user declines a stage and return results so far.

## Output Format

| Rank | Company | LinkedIn | HQ | Headcount (today) | 6m growth | Jobs (past month) | Total funding | Score | As of |
|---|---|---|---|---|---|---|---|---|---|

Footer: `Dropped N rows: HQ outside <country>`. Opt-in stages add columns `Buyer | Title | Hook (date) | Email status | Subject`.

CSV columns: `rank,company,linkedin_url,website,hq,headcount_now,headcount_6m_ago,growth_pct,jobs_past_month,total_funding,total_funding_source,score,buyer_name,buyer_title,buyer_url,hook_date,email_status,subject,as_of`

JSON:

```json
{"dropped_hq_mismatch": {"count": 0, "names": []}, "rows": [{"rank": 1, "company": "", "linkedin_url": "", "hq_country": "", "headcount_now": 0, "headcount_6m_ago": 0, "growth_pct": 0.0, "jobs_past_month": "0 LinkedIn postings (may recruit off-LinkedIn) | 3 | 10+", "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "score": 0, "buyer": null, "draft": null, "work_email": {"status": "not_requested", "value": null}, "as_of": "YYYY-MM-DD", "flags": []}]}
```

With `include_buyers` / `draft_outreach`: `"buyer": {"name": "", "title": "", "profile_url": ""}`, `"draft": {"hook": {"type": "activity|update|job|growth|funding|undated_activity", "date": "YYYY-MM-DD | undated"}, "subject": "", "body": ""}`.

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — ask the user to reconnect. |
| 403 | Out of credits — stop at the current stage and report partial results. |
| 404 | Company URL not found on count call — mark growth `n/a`, continue. |
| 429 | Back off (2s, 4s, 8s), max 3 retries per call. |
| 503 | Retry once, then mark the field `unavailable`. |
| Empty search | Suggest loosening one filter (widen headcount band or drop `description`). |
| All rows dropped by HQ filter | Report the count; suggest adding `region`/`city` or narrower `description`. |
| Null `search_id` | Hiring `unknown`; do not invent a job count. |
| 0 job postings | `"0 LinkedIn postings (may recruit off-LinkedIn)"`, flagged — not "not hiring". |
| No buyer after post-filter | Mark "no buyer found"; do not substitute a same-name company's employee. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| `enrich_work_email` HTTP 202 | Status `pending (async)`; never guess addresses. |
