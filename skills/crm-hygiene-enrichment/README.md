# CRM Hygiene Enrichment

Takes a CRM/CSV export, deduplicates domains, backfills company firmographics, funding, and person profiles from Enrich Layer, and returns a filled CSV with before/after coverage and a gap list. Contact lookups are opt-in.

## Example prompts
- "Enrich this CSV of 40 accounts (domain column) with industry, size, and funding."
- "Backfill titles and profile URLs for these contacts: name + company domain."
- "Clean my CRM export and tell me which columns are still under 50% filled."

## Credit estimate
~5 credits per unique domain (enriched lookup 3 + funding profile 2), ~3 per enriched person lookup, 1–2 per known profile URL, +3 per opt-in work email (deducted upfront; async rows show `pending (async)`). Industry is written from one canonical endpoint per sync so repeated runs don't flip labels; total funding uses `extra.total_funding_amount` first. 40 rows ≈ **~225–235 credits**.

## Output preview
| Column | Before | After |
|---|---|---|
| company_name | 40% | 92% |
| title | 10% | 75% |
