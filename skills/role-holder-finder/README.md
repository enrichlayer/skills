# Role Holder Finder

"Who's the CFO at Helio Grid?" — answered with a title-filtered, company-verified Enrich Layer employee list, for up to 20 accounts at once. Misses fall back to person search, and work emails are available on request.

## Example prompts

- "Who is the Head of Security at Northbeam, Corvana, and Telluric?"
- "Find the CFO at each of these 15 target accounts."
- "Find the VP Engineering at Pinecrest Analytics and get their work email."

## Credit estimate

- Primary: `enrich_employee_list(coy_name_match="exclude", employment_status="current", boolean_role_search=..., enrich_profiles="enrich", page_size="5")` — ≤ 45 per company (`10 + 7` per employee returned; `+3`/employee with `country`), plus 2 if only a name is given
- Fallback: `enrich_person_search` ≤ 9 + `enrich_person_profile(use_cache="if-present")` +1 per result (search results are URL-only)
- `enrich_role_lookup` is opt-in only: it returned `null` for Stripe's CEO in live tests and still charges 3 credits
- Work email (opt-in): 3 each, deducted upfront (async, `pending (async)`), refunded if not found
- 15 companies by URL: up to ~675 credits worst case; typically far less when few employees match

## Output preview

| Company | Name | Title | Method | As of |
|---|---|---|---|---|
| Helio Grid | Marco Vidal | Chief Financial Officer | employee_list | 2026-12-09 |
