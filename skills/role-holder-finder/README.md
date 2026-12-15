# Role Holder Finder

"Who's the CFO at Helio Grid?" — answered in one 4-credit Enrich Layer call, for up to 20 accounts at once. Misses fall back to a title-filtered employee list, and work emails are available on request.

## Example prompts

- "Who is the Head of Security at Northbeam, Corvana, and Telluric?"
- "Find the CFO at each of these 15 target accounts."
- "Find the VP Engineering at Pinecrest Analytics and get their work email."

## Credit estimate

- 4 credits per company (primary: 3 + 1 for `enrich_profile="enrich"`)
- Fallback on a miss: up to 57 more (2 company lookup + ≤55 for 5 employees via `boolean_role_search` + `country`: `10 + 5×(3 + 3 + 3)`)
- Work email (opt-in): 3 each, refunded if not found
- 15 companies, no misses: 60 credits

## Output preview

| Company | Name | Title | Method | As of |
|---|---|---|---|---|
| Helio Grid | Marco Vidal | Chief Financial Officer | role_lookup | 2026-12-09 |
