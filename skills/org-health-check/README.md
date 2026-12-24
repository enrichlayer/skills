# Org Health Check

A dated health scorecard for any company: headcount curve over 18 months, current open postings, and funding recency, ending in a plain verdict with the caveat that verified headcount can lag announced layoffs. Accepts a domain or a company profile URL. An opt-in leadership check looks at leader profiles you supply and reports how many left in the last 12 months.

## Example prompts
- "Is acme.example a healthy company to join right now?"
- "Org health check on acme.example — are they shrinking?"
- "Give me an 18-month headcount curve and verdict for acme.example, and check these 8 leader profiles for departures."

## Credit estimate
About **2 credits** by default: one company profile (1) with funding (+1 when funding is on file). Typically 4–5 for large companies, whose long headcount curve is read in paid `enrichlayer_results_more` pages (each charged like the profile lookup). Resolving a domain is free. Worst case 11 if the profile has to be fetched live. The leadership check adds 1 credit per supplied profile (8 profiles → 10 total; worst case +9 per profile fetched live). The estimate is quoted and confirmed before running, and the actual total is reported from each answer's `creditCost`.

On v3: the headcount curve, growth metrics, open-posting count and funding work from one profile call. v3 cannot list a company's employees or leavers, so the leadership check needs profile URLs from you and is shown next to the score, not in it. The curve uses the nearest stored data points, not exact dates, and hiring is the open-posting count (scaled per 100 employees) without titles.

## Output preview

| Metric | Value | Points |
|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 40/40 |
| Open postings | 14 | 15/15 |
| Verdict | **Healthy (100)** | |
