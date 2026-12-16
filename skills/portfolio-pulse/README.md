# Portfolio Pulse

A repeatable portfolio health check: headcount trend, hiring velocity, dated company updates, and new funding for every company (leadership arrivals and departures are opt-in) — saved as dated local snapshots (`.enrichlayer/portfolio-snapshots/<YYYY-MM-DD>.json`) and diffed against the last run.

## Example prompts

- "Run a portfolio pulse on these 8 domains for the last 90 days."
- "What changed across my portfolio since last month's snapshot?"
- "Flag any portfolio company that lost a C-level leader this quarter."

## Credit estimate

About **8 credits per company per run on Growth+ / 12 on other plans** by default (profile with funding + extra 3, current headcount 1 + `at_date` snapshot 2 / 6, `enrich_job_search` 2, shown as "10+" when more postings exist); the first run adds 2 per domain lookup. Leadership moves are opt-in and add ~290 per company (two sorted, enriched 5-person lists); departures are kept only when the person no longer holds any active role at the company, so internal retitles never raise a false alarm. Red/Amber flags use headcount, funding, and jobs unless moves were verified. Confirmed before running.

## Output preview

| Company | Status | Employees (Δ 90d) | Open roles (Δ) | New funding | Joined (opt-in) | Left (opt-in) | As of |
|---|---|---|---|---|---|---|---|
| Brightpath | Green | 142 (+9.2%) | 10+ (was 7) | Series B 2026-10-02 | 2 | 0 | 2026-12-15 |
| Quillworks | Red | 61 (−12.9%) | 0 (−5) | — | — | — | 2026-12-15 |
