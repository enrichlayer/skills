# Funding Radar

Find companies that just raised in your sector and region, confirm the round and investors from the funding record, and get the right person to contact.

## Example prompts
- "Funding radar: US fintech Series A in the last 90 days, find the CFO."
- "Which UK climate tech startups raised a seed round this quarter? Include work emails."
- "Show German Series B healthtech raises from the past 60 days with investors."

## Credit estimate
≈ 52 credits per verified company (10 companies ≈ 520): enriched search result 4 (with an `employee_count_min` floor of 11 to drop tiny shells), funding verification via `enrich_company_profile` with `extra.total_funding_amount` 3, and a 5-person founder/CEO pull via `enrich_employee_list` with `coy_name_match="exclude"` and a strict company-URL filter 45. `enrich_role_lookup` is only an optional fast try (3 credits even when it returns nothing). +3 per buyer email (async — shown as `pending (async)`, refunded if not found).

## Output preview

| Company | Round | Amount | Announced | Investors | Buyer |
|---|---|---|---|---|---|
| Example Ledger | series_a | $12,000,000 | 2026-11-03 | Example Ventures | CFO (email: found) |
| Sample Grid | seed | $3,000,000 | 2026-10-21 | Sample Capital | CEO (email: pending (async)) |
