# Competitive Displacement Targets

Find the accounts most likely to switch away from an incumbent vendor. The skill looks for three dated signals: a new functional leader in the last 90 days, former employees of the competitor joining the account, and job postings that mention migration or the competitor by name.

## Example prompts

- "Which of these 5 accounts might move off Competitor X for security tooling? acme.com, globex.com, initech.com, umbrella.com, hooli.com"
- "Find new data leaders hired in the last 60 days at my target accounts and any migration job posts."
- "Rank my top 10 accounts for a rip-and-replace campaign against our two main competitors."

## Credit estimate

~152 credits per account (the `sort_by="recently-joined"` leader pull alone is up to 145) plus ~40 per competitor for the alumni search (search results are URLs only, so each is followed by a 1-credit `enrich_person_profile` with `use_cache="if-present"`). Five accounts against one competitor ≈ 800 credits. Leader pulls use `coy_name_match="exclude"` with a strict company-URL check, and migration evidence comes from each posting's `job_description` (not the often-empty `job_functions` or `apply_url`). Balance is checked first; anything above 20 credits needs your OK.

## Output preview

| Rank | Account | Score | Window | Key signal |
|---|---|---|---|---|
| 1 | acme.com | 85 | Open now | VP Security started 2026-11-03 |
| 2 | globex.com | 40 | Opening | Job post mentions migration, 2026-12-01 |
