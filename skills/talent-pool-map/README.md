# Talent Pool Map

Get a quick market map for a role in a location: how many people hold it, how senior they are, which employers and cities concentrate them — all from cheap 3-credit count facets — plus how long they stay, where they studied, and what skills dominate from a small sample.

## Example prompts
- "Map the data engineering talent pool in Toronto."
- "What does the iOS developer market look like in Lisbon? Counts only please."
- "Talent landscape for security engineers in Texas with cloud skills."

## Credit estimate
Default ~73 credits: pool count + 5 seniority facets + 5 employer facets at 3 each, plus a 10-profile sample (30 to search, 10 to enrich — every URL paid for is opened). Counts-only runs cost ~18 plus 3 per employer or city. Optional hiring-demand check +8. Confirmed before running.

## Output preview

| Dimension | Finding | Basis |
|---|---|---|
| Pool size | 2,140 | `total_result_count` |
| Senior share | 18% (385) | seniority facet |
| Top employers | AlphaCo (140), BetaInc (95) | employer facets |
| Median tenure | 22 months | 10-profile sample |
