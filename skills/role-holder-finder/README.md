# Role Holder Finder

"Who's the CFO at Helio Grid?" — answered in one 3-credit Enrich Layer call, for up to 20 accounts at once. Misses fall back to a title-filtered employee list, and work emails are available on request.

## Example prompts

- "Who is the Head of Security at Northbeam, Corvana, and Telluric?"
- "Find the CFO at each of these 15 target accounts."
- "Find the VP Engineering at Pinecrest Analytics and get their work email."

## Credit estimate

- 3 credits per company (primary)
- Fallback on a miss: up to 17 more (2 company lookup + ≤15 for 5 employees)
- Work email (opt-in): 3 each, refunded if not found
- 15 companies, no misses: 45 credits

## Output preview

| Company | Name | Title | Method | As of |
|---|---|---|---|---|
| Helio Grid | Marco Vidal | Chief Financial Officer | role_lookup | 2026-12-09 |
