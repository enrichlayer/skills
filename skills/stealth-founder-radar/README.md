# Stealth Founder Radar

Track alumni of chosen companies or labs who recently started stealth or founder roles, spot likely co-founder pairs, and surface GitHub IDs where available.

## Example prompts
- "Who left AlphaLab or BetaAI in the last 6 months to go stealth in the US?"
- "Founder radar on ex-ExampleCorp engineers in London since June."
- "Find possible co-founder pairs from https://www.linkedin.com/company/example-lab alumni."

## Credit estimate
~80 credits (one search + 10 enriched); ~140 with the optional headline pass. Search results are URL-only, so each kept candidate is budgeted for a follow-up `enrich_person_profile(..., use_cache="if-present")`. Scores weight stealth start recency and feeder seniority/tenure; GitHub IDs are shown only when on file. Confirmed before running.

## Output preview

| Name | New Role | Start | City | Prior Feeder Role | GitHub ID | Pair |
|---|---|---|---|---|---|---|
| L. Chen | Co-Founder, Stealth | 2026-10 | San Francisco | Staff Eng @ AlphaLab | lchen | G1 |
