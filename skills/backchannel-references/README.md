# Backchannel References

Give a candidate's profile URL (or work email, or `Name @ domain`) and get people who verifiably overlapped with them at their last two or three employers, bucketed as senior / same-level / junior / cross-functional from their titles (title-inferred, not confirmed reporting lines). The pool comes from the candidate's recommenders, their related profiles, and any colleague profile URLs you supply; each one is checked against the same employer URL and dates. Each employer's headcount near the overlap is shown so you can tell a 40-person overlap from a 10,000-person one.

## Example prompts
- "Find backchannel references for this candidate: https://www.linkedin.com/in/example-candidate"
- "Who overlapped with Jane Roe @ acme.example at her last two jobs? Here are five profile URLs from our ATS."
- "Check which of these former Acme people overlapped at least a year with this engineering lead."

## Credit estimate
~13 credits for 2 employers and 10 colleagues checked: candidate profile 1, employer headcount 1 each, colleague profile 1 each; ~19 for 3 employers and 15 colleagues. `Name @ domain` adds 1 for the work-email lookup. Worst case if every profile has to be fetched live: ~130 (~190). Not-found profiles are free. The estimate is quoted and confirmed before the colleague batch; the actual total is reported at the end.

## On v3
Works: candidate history, recommenders and related profiles, overlap math, headcount near the overlap, title buckets. Needs your input: there is no employee list or person search on v3 yet, so the skill cannot pull everyone at an employer — supply colleague profile URLs (ATS/CRM export or CSV) to widen the pool.

## Output preview

| Bucket | Name | Title During Overlap | Company | Overlap | Months | Source |
|---|---|---|---|---|---|---|
| senior (title-inferred) | R. Lee | Director of Engineering | Acme | 2020-02 → 2022-08 | 31 | recommendation |
