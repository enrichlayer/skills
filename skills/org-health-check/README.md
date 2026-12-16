# Org Health Check

A dated health scorecard for any company: 18-month headcount curve, hiring activity, funding recency, and opt-in verified leadership departures — ending in a plain verdict with the caveat that verified headcount can lag announced layoffs. Accepts a domain or a LinkedIn company URL.

## Example prompts
- "Is example.com a healthy company to join right now?"
- "Org health check on examplecorp.io — are they shrinking?"
- "Give me an 18-month headcount curve and verdict for example.ai."

## Credit estimate
About **13 credits on Growth+ / 25 on other plans** by default (lookup 2, funding profile 2, four-point headcount curve 7 / 19, one job-search page 2; a LinkedIn URL input skips the lookup). The leadership-departure slice is opt-in (+230) and drops anyone still holding an active role at the company. Joiner/leaver lists are not pulled — they saturate at 10/10 for larger companies; use `talent-flow-report` for movement. Every headcount call passes `use_cache="if-present"` + `coy_name_match="exclude"`. Confirmed before running.

## Output preview

| Metric | Value | Points |
|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 40/40 |
| Hiring (past month) | 10+ postings | 15/15 |
| Verdict | **Healthy (82)** | |
