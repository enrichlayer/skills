# Role Holder Finder

"Is Marco Vidal still the CFO at Helio Grid?" — answered by checking each candidate's current, company-URL-matched position, for up to 20 accounts at once. You supply the candidates (profile URLs, names, or a CRM/CSV export); the skill confirms who currently holds the role, how long they have held it, and optionally their work email.

## Example prompts

- "Which of these three contacts is the Head of Security at Northbeam? Here are their profile URLs."
- "Here's our CRM export of CFOs at 15 target accounts — confirm who still holds the role."
- "Ruth Okafor should be VP Finance at pinecrest.example. Verify it and get her work email."

## Credit estimate

- Company resolution (`enrichlayer_company_logo_search`, `enrichlayer_company_search`): free
- Candidate by profile URL: `enrichlayer_people_profile_enrich(profile=...)` — 1 credit
- Candidate by name: `enrichlayer_work_contact_find` (1, free if not found) + `enrichlayer_people_profile_enrich(email=...)` (1)
- Work email (opt-in): +1 per work email returned on the profile call; `enrichlayer_work_contact_find` fallback 1
- 15 companies, one URL candidate each, with work email: about **30 credits** from stored copies; worst case **165** if every profile must be fetched live (+9 each)
- 404s and errors are free; the skill quotes the estimate and waits for confirmation, then reports the actual total from `creditCost`

## On v3

Verification, tenure, and work email work fully. Finding a role holder from the company alone does not: employee search and role lookup are not available on v3 yet, so you supply the candidates; companies without candidates come back as `needs_candidates`.

## Output preview

| Company | Name | Title | Method | As of |
|---|---|---|---|---|
| Helio Grid | Marco Vidal | Chief Financial Officer | supplied_url | 2026-12-09 |
