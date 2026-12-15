# Org Health Check

A dated health scorecard for any company: 18-month headcount curve, joiners vs leavers, leadership departures, hiring activity, and funding recency — ending in a plain verdict.

## Example prompts
- "Is example.com a healthy company to join right now?"
- "Org health check on examplecorp.io — are they shrinking?"
- "Give me an 18-month headcount curve and verdict for example.ai."

## Credit estimate
~393 credits on Growth+ or ~405 on other plans (~623 / ~635 with the leadership slice). The `sort_by` joiner/leaver lists cost `50 + 14` per employee; each `at_date` snapshot costs 2 (Growth+) or 6 (other plans). Every headcount call passes `use_cache="if-present"` + `coy_name_match="exclude"`; hiring activity comes from one `enrich_job_search` page (`10+` when more pages exist). Confirmed before running.

## Output preview

| Metric | Value | Points |
|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 30/30 |
| Joiner/leaver ratio (6m) | 7 / 3 | 20/20 |
| Verdict | **Healthy (82)** | |
