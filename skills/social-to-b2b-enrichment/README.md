# Social-to-B2B Enrichment

Turn X/Twitter handles or Facebook profile URLs into full B2B profiles — role, employer, career history, and recent activity — plus deduplicated employer firmographics and funding. Handles that cannot be resolved are listed honestly, never guessed.

## Example prompts
- "Who are @example_cofounder and @example_founder professionally? Include their companies' funding."
- "Enrich these 20 X handles from our event attendee list into B2B leads."
- "Turn this Facebook profile URL into a work profile and company snapshot."

## Credit estimate
1 credit per handle (`use_cache="if-present"`) plus up to 3 credits per unique current employer (`funding_data` + `extra`). Example: 10 handles across 7 employers ≈ 31 credits. Pictures are free. The cost is quoted and confirmed before any paid call.

## Output preview

| Handle | Name | Current Role | Company | Total Funding |
|---|---|---|---|---|
| x.com/example_founder | Example Person | CEO & co-founder | Example Ledger | $40M |
| x.com/anon_builder | — | Unresolved (404) | — | — |
