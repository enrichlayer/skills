# Competitor Benchmark

Side-by-side comparison of your company vs 3–5 competitors: funding, 6- and 12-month headcount growth, and a past-month posting bucket (0 / 1–9 / 10+), with opt-in M&A/exit data and an opt-in recent senior-hire sample — all dated and sourced from Enrich Layer (`https://mcp.enrichlayer.com/v2/mcp`).

## Example prompts

- "Benchmark acme.example against globex.example, initech.example and umbrella.example."
- "Which of our four competitors is growing fastest? Show headcount and hiring velocity."
- "Compare us with these rivals, focusing on recent engineering leadership hires."

## Credit estimate

Default core matrix: about **12 credits per company on Growth+ / 20 on other plans** (lookup 2, profile with funding + extra 3, current headcount 1 + two `at_date` snapshots at 2 each on Growth+ or 6 each on other plans, job search 2) — **14–22** with M&A/exit data turned on. A 5-company benchmark is ~60 (Growth+) or ~100 (other plans) credits. The recent senior-hire sample is opt-in and adds ~230 credits per company (sorted, enriched list of 10); the skill quotes it separately and confirms before running. Each domain lookup is checked against the company's `website` host, and mismatches are excluded rather than benchmarked. Headcount snapshots all pass `use_cache="if-present"` + `coy_name_match="exclude"`; total funding uses `extra.total_funding_amount`.

## Output preview

| Metric | Acme (you) | Globex | Initech |
|---|---|---|---|
| Employees (now) | 310 | 1,240 | 95 |
| 6m growth | +3.0% | +14.1% | −2.1% |
| Postings past month | 1–9 | 10+ | 1–9 |
| Score | 38 | 86 | 12 |

> Globex grew +14.1% in 6 months (as of 2026-12-15) and posted 10+ roles in the past month.
