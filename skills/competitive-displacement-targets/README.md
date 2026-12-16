# Competitive Displacement Targets

Find the accounts most likely to switch away from an incumbent vendor. The skill looks for three dated signals: a new functional leader in the last 90 days, former employees of the competitor joining the account, and job postings that mention migration or the competitor by name.

## Example prompts

- "Which of these 5 accounts might move off competitorx.com for security tooling? acme.com, globex.com, initech.com, umbrella.com, hooli.com"
- "Find new data leaders hired in the last 60 days at my target accounts and any migration job posts."
- "Rank my top 10 accounts for a rip-and-replace campaign against our two main competitors."

## Credit estimate

~55–65 credits per account with one competitor: account lookup 3, an unsorted leader pull up to 45 (`boolean_role_search`, `page_size="5"`, start dates filtered locally), job search 2 + one job profile 2, and a targeted alumni search per account × competitor (`past_company_profile_url` = competitor, `current_company_profile_url` = account, `page_size="3"`; 0 credits when empty, up to 12 with the 1-credit `enrich_person_profile` confirmations at `use_cache="if-present"`). Five accounts against one competitor ≈ 280–325 credits. A `sort_by="recently-joined"` re-run (+100 per account) is opt-in only. Leader pulls use `coy_name_match="exclude"` with a strict company-URL check, and migration evidence comes from each posting's `job_description` (not the often-empty `job_functions` or `apply_url`). Balance is checked first; anything above 20 credits needs your OK.

## Output preview

| Rank | Account | Score | Window | Key signal |
|---|---|---|---|---|
| 1 | acme.com | 85 | Open now | VP Security started 2026-11-03 |
| 2 | globex.com | 40 | Opening | Job post mentions migration, 2026-12-01 |
