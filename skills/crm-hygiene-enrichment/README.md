# CRM Hygiene Enrichment

Takes a CRM/CSV export, resolves domains and company names to a canonical company URL for free, collapses rows that point to the same company before any paid lookup, backfills company firmographics, funding, and person profiles from Enrich Layer, and returns a filled CSV with before/after coverage and a gap list. Contact lookups are opt-in.

## Example prompts
- "Enrich this CSV of 40 accounts (domain column) with industry, size, and funding."
- "Backfill titles for these contacts; profile URLs are in column C."
- "Clean my CRM export and tell me which columns are still under 50% filled."
- "Collapse duplicate accounts in this export: some rows are the same company under different domains."

## Credit estimate
Domain and company-name resolution: 0. Company profile: 1 base, +1 for funding and +1 for extra when they return data (≤ 3 per unique company). Person profile from a URL: 1 (+1 per work email returned when contacts are on). Optional name + domain resolution through work email: 2 per resolved row (0 for the email search when the person is not found). Errors and 404s are free. Industry comes from the company profile only, so repeated runs don't flip labels; total funding uses `funding.summary.totalFundingAmountUsd` first.

40 rows (23 unique companies after collapsing, 10 profile URLs) ≈ **~79 credits** from stored copies; ~139 with the work-email route for 30 name-only contacts. Worst case +9 per profile that must be fetched live.

## On v3
Account resolution, deduplication, firmographics, funding, profiles from URLs, and work emails all work. Contacts with a name and company but no URL are found with people search; you can also supply profile URLs, or opt into the work-email route, which only resolves people with a valid work address.

## Output preview
| Column | Before | After |
|---|---|---|
| company_name | 40% | 92% |
| title | 10% | 25% |
