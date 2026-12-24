# Portfolio Pulse

A repeatable portfolio health check: headcount trend, open-job count, dated company posts, and new funding for every company — saved as dated local snapshots (`.enrichlayer/portfolio-snapshots/<YYYY-MM-DD>.json`) and diffed against the last run. Optionally checks whether leaders you name (by profile URL) have left.

## Example prompts

- "Run a portfolio pulse on these 8 domains for the last 90 days."
- "What changed across my portfolio since last month's snapshot?"
- "Check whether any of these portfolio CEOs and CFOs left this quarter: <profile URLs>."

## Credit estimate

Up to **3 credits per company per run** from stored copies (profile 1 + `funding` 1 + `extra` 1, each section charged only when it returns data; posts, domain resolution and the post archive are free). Companies with more than ~100 employees usually add 1–2 each, because their headcount history must be paged in full with `enrichlayer_results_more` (3 large companies ≈ 13); runs over 10 companies skip that paging (10 ≈ 30 credits); worst case 120 if every profile has to be fetched live (+9 each). The leadership check adds 1 credit per supplied leader profile (+9 if fetched live). The estimate is confirmed before running, and the actual total is reported from each answer's `creditCost`.

**On v3:** headcount trend, open-job count, posts, funding and snapshot diffs work as before. Leadership arrivals are found on request with people search; departures are checked only for leader profile URLs you supply. Open roles are a count, without titles or posting dates.

## Output preview

| Company | Status | Employees (Δ, point dates) | Open roles (Δ) | New funding | Left (supplied) | As of |
|---|---|---|---|---|---|---|
| Brightpath | Green | 142 (+9.2%, 2026-09 → 2026-12) | 12 (was 7) | Series B 2026-10-02 | 0 | 2026-12-15 |
| Quillworks | Red | 61 (−12.9%, 2026-09 → 2026-12) | 0 (−5) | — | not checked | 2026-12-15 |
