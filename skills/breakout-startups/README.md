# Breakout Startups

Sourcing for investors and scouts: search young companies in a sector or city, measure verified 6-month headcount growth, then audit the top movers for real recent hiring and open roles to weed out noisy or stale growth.

## Example prompts

- "Find breakout climate-tech startups in Berlin founded after 2021."
- "Fastest-growing fintech companies in the US with 20–200 employees."
- "Build a sourcing list of rising healthtech startups in Singapore, audit the top 5."

## Credit estimate

~730 credits (Growth+) or ~790 (other plans) for a 15-company cohort with a 5-company audit: search 60 (with an `employee_count_min` floor of 11 to drop tiny shells), headcounts 45 / 105 (both snapshots use `use_cache="if-present"` + `coy_name_match="exclude"`; each `at_date` snapshot costs 2 on Growth+ or 6 on other plans), audit samples 600 (`sort_by` adds `+50`/call and `+10`/employee), funding checks 15 (`enrich_company_profile` with `extra.total_funding_amount`), job searches 10 (`enrich_job_search`, shown as "10+" when more exist). Confirmed before running.

## Output preview

| Rank | Company | Employees (6m ago → now) | 6m growth | Open roles | Flags | Score | As of |
|---|---|---|---|---|---|---|---|
| 1 | Gridleaf | 38 → 61 | +60.5% | 10+ | — | 78 | 2026-12-15 |
| 2 | Voltbridge | 22 → 31 | +40.9% | 0 | mismatch | 41 | 2026-12-15 |
