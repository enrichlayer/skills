# Historical Headcount Audit

Measures a company's headcount at chosen past dates with `enrich_employee_count(at_date=...)`, computes deltas around funding, M&A, or suspected layoffs, and lists a sample of recent leavers.

## Example prompts
- "What was Example Co's headcount 90 days before and after its Series C?"
- "Show me a quarterly headcount trend for the last two years for this company URL."
- "Did they lay people off this summer? Show who left most recently."

## Credit estimate
~1 credit per milestone + 1–3 for the profile + 3 per leaver listed. Typical run: **~44 credits** (9 milestones, 10 leavers).

## Output preview
| Date | Label | Headcount | Δ % |
|---|---|---|---|
| 2026-03-31 | Q1-26 | 398 | −3.4% |
| 2026-06-30 | post-layoff +30d | 351 | −11.8% |
