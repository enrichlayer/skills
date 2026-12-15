# Competitor Benchmark

Side-by-side comparison of your company vs 3–5 competitors: funding, M&A/exit history, 6- and 12-month headcount growth, open roles, and recent senior hires — all dated and sourced from Enrich Layer (`https://mcp.enrichlayer.com/mcp`).

## Example prompts

- "Benchmark acme.example against globex.example, initech.example and umbrella.example."
- "Which of our four competitors is growing fastest? Show headcount and hiring velocity."
- "Compare us with these rivals, focusing on recent engineering leadership hires."

## Credit estimate

Up to ~234 credits per company on Growth+ / ~242 on other plans (lookup 2, profile with 4 add-ons 5, current headcount 1 + two `at_date` snapshots at 2 each on Growth+ or 6 each on other plans, job search 2 via `enrich_job_search`, shown as "10+" when more postings exist, up to 10 recent hires with `sort_by` + `boolean_role_search` 220). A 5-company benchmark is ~1,170 credits (Growth+) or ~1,210 (other plans); the skill confirms before running. Headcount snapshots all pass `use_cache="if-present"` + `coy_name_match="exclude"`; total funding uses `extra.total_funding_amount`; empty acquisition data shows as "not on file" (never 0), with affiliated companies and dated updates surfaced instead.

## Output preview

| Metric | Acme (you) | Globex | Initech |
|---|---|---|---|
| Employees (now) | 310 | 1,240 | 95 |
| 6m growth | +3.0% | +14.1% | −2.1% |
| Open roles (past month) | 7 | 10+ | 2 |
| Score | 38 | 86 | 12 |

> Globex grew +14.1% in 6 months (as of 2026-12-15) and posted 10+ roles in the past month.
