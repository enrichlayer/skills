# Talent Pool Map

Turn a list of candidate profiles for a role into a market map: how senior they are, which employers and cities concentrate them, how long they stay, where they studied, and what skills dominate — plus headcount, growth and open-posting counts for the employers that show up most.

**On v3:** profile and employer lookups work. Counting the whole pool for a role in a city needs person search, which v3 does not have yet, so you supply the profiles (pasted URLs or a CSV/ATS/CRM export). Shares are shares of your list, not of the market.

## Example prompts
- "Here are 10 data engineer profiles in Toronto from our ATS — map the pool."
- "Map these iOS developers in Lisbon, skip skills to keep it cheap."
- "Where do these security engineers work, and are their employers hiring?"

## Credit estimate
Default ~25 credits with stored copies: 10 profiles at 2 each (base + career insight for skills and tenure) plus 5 employer profiles at 1 each. Without skills ~15; profiles only ~10. If every profile has to be fetched live, add 9 per lookup (up to ~160). Misses (404) and errors are free. You confirm the estimate first; the actual total is reported at the end.

## Output preview

| Dimension | Finding | Basis |
|---|---|---|
| Pool size (market) | Not available on v3 | — |
| Senior share | 44% (4 of 9) | supplied list |
| Top employers | AlphaCo (3; 12 open postings), BetaInc (2) | employer profiles |
| Median tenure | 26 months | 9-profile sample |
