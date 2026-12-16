# Backchannel References

Give a candidate's profile URL (or `Name @ Company`) and get former colleagues whose tenure overlapped theirs, bucketed as senior / same-level / junior / cross-functional from their titles (title-inferred, not confirmed reporting lines). Each employer's headcount during the overlap is checked first: above ~300 people you'll be asked for a team keyword, so credits aren't spent on 10 random strangers from a huge company.

## Example prompts
- "Find backchannel references for this candidate: https://www.linkedin.com/in/example"
- "Who worked with Jane Roe @ examplecorp.com at her last two jobs?"
- "Find peers and managers who overlapped at least a year with this engineering lead."

## Credit estimate
~171 credits for 2 employers on Growth+ (~179 on other plans): a headcount gate (3 / 7) plus 10 colleagues via `boolean_role_search` with enriched profiles (80) per employer; ~254 / ~266 for 3. An employer stopped by the size gate costs only the gate. Confirmed before running. Colleague lists use `coy_name_match="exclude"` plus a strict company-URL filter; future year-only end dates are clamped to today and marked "approx (year-only)". The optional person-search fallback adds ~20 credits per employer (URL-only results need a +1 `enrich_person_profile` follow-up each).

## Output preview

| Bucket | Name | Title During Overlap | Company | Overlap | Months |
|---|---|---|---|---|---|
| senior (title-inferred) | R. Lee | Director of Engineering | ExampleCo | 2020-02 → 2022-08 | 31 |
