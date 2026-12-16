# Stealth Founder Radar

Track alumni of chosen companies or labs who recently started stealth or founder roles, and spot likely co-founders — first by a shared new-company page, then by start month and city.

## Example prompts
- "Who left AlphaLab or BetaAI in the last 6 months to go stealth in the US?"
- "Founder radar on ex-ExampleCorp engineers in London since June."
- "Find possible co-founder pairs from https://www.linkedin.com/company/example-lab alumni."

## Credit estimate
~40 credits (one search of 10 + all 10 enriched — no URL is paid for and discarded); the optional headline pass adds up to ~40. Search results are URL-only, so each candidate gets a follow-up `enrich_person_profile(..., use_cache="if-present")`. Scores weight stealth start recency and feeder seniority/tenure. Confirmed before running.

## Output preview

| Name | New Role | Start | City | Prior Feeder Role | Pair (basis) |
|---|---|---|---|---|---|
| L. Chen | Co-Founder @ Nimbus Labs | 2026-10 | San Francisco | Staff Eng @ AlphaLab | G1 (shared company URL) |
