# Social-to-B2B Enrichment

Turn X/Twitter handles or Facebook profile URLs into B2B profiles — role, employer, career history, and recent posts — plus deduplicated employer firmographics and funding. Handles that cannot be resolved are listed honestly, never guessed.

## Example prompts
- "Who are @example_cofounder and @example_founder professionally? Include their companies' funding."
- "Enrich these 20 X handles from our event attendee list into B2B leads."
- "Turn this Facebook profile URL into a work profile and company snapshot."

## Credit estimate
1 credit per handle found (recent posts are free; handles that return 404 cost nothing) plus up to 3 credits per unique current employer (base + `funding` + `extra`, each charged only when it returns data). Example: 10 handles across 7 employers ≈ 31 credits from stored copies; worst case 184 credits if all 17 profiles must be fetched live (+9 each). Name-only employer matching and pictures are free. The estimate is quoted and confirmed before any paid call, and the actual total is reported at the end.

## On v3
Handle-to-profile resolution, employer firmographics, funding, and recent posts all work. There is no credit-balance check, and finding other people at an employer (employee lists, person search) is not available yet — supply their profile URLs instead.

## Output preview

| Handle | Name | Current Role | Company | Total Funding (USD) |
|---|---|---|---|---|
| x.com/example_founder | Example Person | CEO & co-founder | Acme Ledger (acme.example) | $40M |
| x.com/anon_builder | — | Unresolved (404) | — | — |
