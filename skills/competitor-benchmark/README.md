# Competitor Benchmark

Side-by-side comparison of your company vs 3–5 competitors: funding, 6- and 12-month headcount growth from the stored headcount series, and open postings on each company profile (0 / 1–9 / 10+), with opt-in M&A/exit data and an opt-in senior-hire check on profile URLs you supply. Everything is dated and sourced from Enrich Layer (`https://mcp.enrichlayer.com/mcp`).

## Example prompts

- "Benchmark acme.example against globex.example, initech.example and umbrella.example."
- "Which of our four competitors is growing fastest? Show headcount and open postings."
- "Compare us with these rivals and check whether these five engineering leaders joined in the last 6 months: <profile URLs>."

## Credit estimate

Default core matrix: at most **3 credits per company** from stored copies (1 profile + 1 funding + 1 extra, each section charged only when it returns data), or up to 6 if a long answer leaves the headcount series out and it must be read with a paid `enrichlayer_results_more`. Domain resolution and the latest post (`enrichlayer_company_posts`) are free. A 5-company benchmark is **≤ 15–30 credits** (≤ 25–50 with M&A/exit data). Worst case, with live fetches: ≤ 24 per company (≤ 28 with M&A). The opt-in senior-hire check costs 1 per supplied profile URL. The skill quotes the estimate, waits for confirmation, and reports the actual total from `creditCost`.

## On v3

Funding, M&A, headcount growth, open-postings count and domain checks work fully. A website that differs from the input domain (alias TLD, rebrand, shortlink) is flagged, not dropped: the matrix is always shown, with unconfirmed matches marked. Job search by date window and employee lists are not available yet: hiring is the current `jobs.count` (no titles or dates), and senior hires are checked only for profile URLs you supply.

## Output preview

| Metric | Acme (you) | Globex | Initech |
|---|---|---|---|
| Employees listed | 310 | 1,240 | 95 |
| 6m growth | +3.0% | +14.1% | −2.1% |
| Open postings on profile | 1–9 | 10+ | 1–9 |
| Score | 38 | 86 | 12 |

> Globex grew +14.1% from 2026-06 to 2026-12 (headcount series) and lists 10+ open postings on its profile (as of 2026-12-15).
