# ICP Account List

Finds companies matching your ICP and ranks them by 6-month headcount growth and open roles, with funding verified from each company profile — every number dated.

## Example prompts
- "Build a list of 10 US fintech companies with 50–500 employees, ranked by growth."
- "Find German logistics software firms founded after 2015 that are hiring engineers."
- "Use my GTM context to pull 15 ICP accounts and rank them."

## Credit estimate
About 12 credits per account on Growth+ plans or 16 on other plans: enriched search result 4 (with an `employee_count_min` floor of 11 to drop tiny shells), funding check via `enrich_company_profile` 3 (`extra.total_funding_amount` first), headcount now + six-month `at_date` snapshot 3 / 7 (`use_cache="if-present"`, `coy_name_match="exclude"`), and `enrich_job_search` 2 (shown as "10+" when more postings exist). 10 accounts ≈ 120 / 160 credits. You confirm before the batch runs.

## Output preview

| Rank | Company | 6m growth | Jobs (past month) | Score | As of |
|---|---|---|---|---|---|
| 1 | Example Ledger | +32% | 10+ | 100 | 2026-12-15 |
| 2 | Sample Freight | +11% | 7 | 50 | 2026-12-15 |
