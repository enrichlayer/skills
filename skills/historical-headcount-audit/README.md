# Historical Headcount Audit

Reads a company's recorded headcount history from one `get_company_profile(url=..., funding="include", acquisitions="include")` call, matches each milestone (quarter-ends, funding rounds, acquisitions, suspected layoffs) to the nearest recorded point, and computes deltas and flags such as `CONTRACTION` or `POST_MA_SHRINK`. On request it checks a list of profile URLs you supply to see who left and when.

## Example prompts
- "What was Acme's headcount 90 days before and after its Series C?"
- "Show me a quarterly headcount trend for the last two years for acme.example."
- "Did they lay people off this summer? Here are 10 profile URLs of people we think left — check them."

## Credit estimate
Name and domain resolution is free. The headcount series, funding and acquisition dates come from one profile call: 1 base + 1 for `funding` + 1 for `acquisitions` when they return data, so a typical run is **~3 credits**, worst case 12 if the profile has to be fetched live. Extra milestones cost nothing. The departure check is opt-in at 1 credit per supplied profile (worst case 10 live): 10 profiles bring the run to **~13 credits** (worst case 112). The skill quotes the estimate and waits for confirmation before more than five paid calls or 20 credits, then reports the actual total from `creditCost`.

## On v3
Works: headcount series, growth metrics, funding/M&A anchors and deltas. Needs input: counts only exist at recorded dates (nearest point shown, never interpolated), and leavers cannot be found automatically — supply the profile URLs to check.

## Output preview
| Milestone | Point date | Headcount | Δ % |
|---|---|---|---|
| 2026-03-31 | 2026-04-01 | 398 | −3.4% |
| 2026-06-30 | 2026-07-01 | 351 | −11.8% |
