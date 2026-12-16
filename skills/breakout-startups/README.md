# Breakout Startups

Sourcing for investors and scouts: search young companies in a sector or city, keep only companies headquartered in your target country, measure verified 6-month headcount growth, and rank them — with an opt-in audit of the top movers for real recent hiring and open roles. Every run states how many companies it ranked out of the total matches.

## Example prompts

- "Find breakout climate-tech startups in Berlin founded after 2021."
- "Fastest-growing fintech companies in the US with 20–200 employees."
- "Build a sourcing list of rising healthtech startups in Singapore, audit the top 5."

## Credit estimate

~105 credits (Growth+) or ~165 (other plans) for a 15-company cohort: search 60 (with an `employee_count_min` floor of 11 to drop tiny shells) and headcounts 45 / 105 (both snapshots use `use_cache="if-present"` + `coy_name_match="exclude"`). Companies whose HQ is outside the target country are dropped for free before the headcount calls. The audit is opt-in at ~125 credits per company (sorted hire sample, funding check, job search); auditing the top 5 brings a run to ~730 / ~790. Confirmed before running.

## Output preview

Ranked 12 of 340 matches (3 dropped: HQ outside DE)

| Rank | Company | Employees (6m ago → now) | 6m growth | Postings (audit) | Flags | Score | As of |
|---|---|---|---|---|---|---|---|
| 1 | Gridleaf | 38 → 61 | +60.5% | — | — | 68 | 2026-12-15 |
| 2 | Voltbridge | 22 → 31 | +40.9% | — | — | 53 | 2026-12-15 |
