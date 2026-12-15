# Backchannel References

Give a candidate's profile URL (or `Name @ Company`) and get former colleagues whose tenure overlapped theirs, bucketed by likely relationship.

## Example prompts
- "Find backchannel references for this candidate: https://www.linkedin.com/in/example"
- "Who worked with Jane Roe @ examplecorp.com at her last two jobs?"
- "Find peers and managers who overlapped at least a year with this engineering lead."

## Credit estimate
~165 credits for 2 employers (10 colleagues each via `boolean_role_search` with enriched profiles, 80 per employer), ~245 for 3. Confirmed before running. Colleague lists use `coy_name_match="exclude"` plus a strict company-URL filter; future year-only end dates are clamped to today and marked "approx (year-only)". The optional person-search fallback adds ~20 credits per employer (URL-only results need a +1 `enrich_person_profile` follow-up each).

## Output preview

| Bucket | Name | Title During Overlap | Company | Overlap | Months |
|---|---|---|---|---|---|
| Manager | R. Lee | Director of Engineering | ExampleCo | 2020-02 → 2022-08 | 31 |
