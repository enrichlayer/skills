# Historical Headcount Audit

Reads a company's recorded headcount history from one `enrichlayer_company_enrich` call (with `funding` and/or `acquisitions` only when the question needs them), matches each milestone (quarter-ends, funding rounds, acquisitions, suspected layoffs) to the nearest recorded point, compares pre- and post-event growth pace, and computes deltas and flags such as `CONTRACTION`, `POST_MA_SHRINK` or `DATA_STEP`. On request it checks a list of profile URLs you supply to see who left and when.

## Example prompts
- "What was Acme's headcount 90 days before and after its Series C?"
- "Show me a quarterly headcount trend for the last two years for acme.example."
- "Did they lay people off this summer? Here are 10 profile URLs of people we think left — check them."

## Credit estimate
Name and domain resolution is free. The headcount series, funding and acquisition dates come from one profile call: 1 base + 1 for `funding` + 1 for `acquisitions` (each only when requested and non-empty), so **2–3 credits** when the series comes back inline. Large companies with long daily histories need `enrichlayer_results_more` pages at +1 each (typically 2) → **3–5 credits**; worst case +9 if fetched live. Extra milestones cost nothing. The departure check is opt-in at 1 credit per supplied profile (worst case 10 live). The skill quotes the estimate and waits for confirmation before more than five paid calls or 20 credits, then reports the actual total from `creditCost`.

## On v3
Works: headcount series, growth metrics, funding/M&A anchors and deltas. Needs input: counts only exist at recorded dates (nearest point shown, never interpolated), and past employees cannot be searched by leaving date. Supply the profile URLs to check, or let the skill find past employees with people search.

## Output preview
| Milestone | Point date | Headcount | Δ % |
|---|---|---|---|
| 2026-03-31 | 2026-04-01 | 398 | −3.4% |
| 2026-06-30 | 2026-07-01 | 351 | −11.8% |
