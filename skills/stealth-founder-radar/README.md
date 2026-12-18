# Stealth Founder Radar

Screen a list of alumni from chosen companies or labs for people who recently started stealth or founder roles, and spot likely co-founders — first by a shared new-company page, then by start month and city.

## Example prompts
- "Here are 20 ex-AlphaLab profile URLs. Who went stealth in the last 6 months?"
- "Founder radar on this CSV of ex-ExampleCorp engineers, London only, since June."
- "Find possible co-founder pairs among these https://www.linkedin.com/company/example-lab alumni."

## Credit estimate
1 credit per profile from a stored copy: a list of 10 is ~10 credits, 25 is ~25. Profiles with long work histories cost +1 per extra page (up to about double). Worst case, if every profile has to be fetched live: +9 each (100 for 10). Resolving feeder names is free, and missing profiles (404) are free. Optional company check: +1 per new-company URL. Quoted and confirmed before running; the actual total is reported from each call's `creditCost`.

## On v3
Verification, scoring and co-founder pairing work as before. Finding the alumni does not: person search is not available on v3 yet, so you supply the profile URLs (paste them or export a CSV from your CRM).

## Output preview

| Name | New Role | Start | City | Prior Feeder Role | Pair (basis) |
|---|---|---|---|---|---|
| L. Chen | Co-Founder @ Nimbus Labs | 2026-10 | San Francisco | Staff Eng @ AlphaLab | G1 (shared company URL) |
