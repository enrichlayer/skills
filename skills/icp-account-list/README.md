# ICP Account List

Finds companies matching your ICP and ranks them by 6-month headcount growth and open roles, with funding verified from each company profile — every number dated. Optionally continues to one verified buyer per account and a dated outreach draft.

## Example prompts
- "Build a list of 10 US fintech companies with 50–500 employees, ranked by growth."
- "Find German logistics software firms founded after 2015 that are hiring engineers."
- "Use my GTM context to pull 15 ICP accounts and rank them."
- "ICP to outreach: find 5 US payroll companies, their VP Finance, and draft emails."

## Credit estimate
About 11 credits per account on Growth+ plans or 15 on other plans: search result 3 (with an `employee_count_min` floor of 11 to drop tiny shells), funding check via `enrich_company_profile` 3 (`extra.total_funding_amount` first), headcount now + six-month `at_date` snapshot 3 / 7 (`use_cache="if-present"`, `coy_name_match="exclude"`), and `enrich_job_search` 2 (shown as "10+" when more postings exist). 10 accounts ≈ 110 / 150 credits. Rows whose `hq.country` differs from your country are dropped (and counted) before the growth and hiring calls.

Opt-in stages: `include_buyers=true` adds up to 31 credits per account (`enrich_employee_list` with `coy_name_match="exclude"` and a strict current-employer check); `draft_outreach=true` writes drafts from data already fetched (0 credits), dating LinkedIn activities from their activity ID; `find_email=true` adds 3 per buyer (async, shown as `pending (async)`). You confirm before every stage.

Zero job postings show as "0 LinkedIn postings (may recruit off-LinkedIn)", not "not hiring". Growth scoring uses the same bands as `account-prioritizer`.

## Output preview

| Rank | Company | 6m growth | Jobs (past month) | Score | As of |
|---|---|---|---|---|---|
| 1 | Example Ledger | +32% | 10+ | 100 | 2026-12-15 |
| 2 | Sample Freight | +11% | 0 LinkedIn postings (may recruit off-LinkedIn) | 40 | 2026-12-15 |

Dropped 2 rows: HQ outside US.
