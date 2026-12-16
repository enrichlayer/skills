# Historical Headcount Audit

Measures a company's headcount at chosen past dates with `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=...)`, computes deltas around funding, M&A, or suspected layoffs, and lists a sample of recent leavers.

## Example prompts
- "What was Example Co's headcount 90 days before and after its Series C?"
- "Show me a quarterly headcount trend for the last two years for this company URL."
- "Did they lay people off this summer? Show who left most recently."

## Credit estimate
Each `at_date` milestone costs 2 credits on Growth+ plans or 6 on other plans, plus 1 for the baseline count and 1–3 for the profile. Typical run (up to 6 auto-derived events, 9 milestones, no departures): **~24 credits on Growth+ or ~60 on other plans**. The departure list is opt-in: 3 per leaver with leave dates sorted locally, or `50 + 13` per leaver with the confirmed `sort_by="recently-left"` surcharge (`+3` each with `country`, `+1` each with enriched profiles). Every count call passes `use_cache="if-present"` and `coy_name_match="exclude"`; leaver lists are post-filtered by company URL.

## Output preview
| Date | Label | Headcount | Δ % |
|---|---|---|---|
| 2026-03-31 | Q1-26 | 398 | −3.4% |
| 2026-06-30 | post-layoff +30d | 351 | −11.8% |
