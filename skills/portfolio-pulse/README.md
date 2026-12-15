# Portfolio Pulse

A repeatable portfolio health check: headcount trend, leadership arrivals and departures, hiring velocity, dated company updates, and new funding for every company — saved as dated local snapshots (`.enrichlayer/portfolio-snapshots/<YYYY-MM-DD>.json`) and diffed against the last run.

## Example prompts

- "Run a portfolio pulse on these 8 domains for the last 90 days."
- "What changed across my portfolio since last month's snapshot?"
- "Flag any portfolio company that lost a C-level leader this quarter."

## Credit estimate

≤ 287 credits per company per run on Growth+ or ≤ 291 on other plans (profile + funding 2, current headcount 1 + `at_date` snapshot 2 / 6, two 5-person `sort_by` + `boolean_role_search` leadership samples ≤ 280, `enrich_job_search` 2, shown as "10+" when more postings exist); first run adds 2 per domain lookup. Headcount snapshots use `use_cache="if-present"` + `coy_name_match="exclude"`; leadership samples use `coy_name_match="exclude"` and keep only people matched to the exact company URL. Confirmed before running.

## Output preview

| Company | Status | Employees (Δ 90d) | Open roles (Δ) | New funding | Joined | Left | As of |
|---|---|---|---|---|---|---|---|
| Brightpath | Green | 142 (+9.2%) | 10+ (was 7) | Series B 2026-10-02 | 2 | 0 | 2026-12-15 |
| Quillworks | Red | 61 (−12.9%) | 0 (−5) | — | 0 | 1 (CTO) | 2026-12-15 |
