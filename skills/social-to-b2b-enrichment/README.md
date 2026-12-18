# Social-to-B2B Enrichment

Turn X/Twitter handles or Facebook profile URLs into B2B profiles — role, employer, career history, and recent posts — plus deduplicated employer firmographics and funding. Handles that cannot be resolved are listed honestly, never guessed.

## Example prompts
- "Who are @example_cofounder and @example_founder professionally? Include their companies' funding."
- "Enrich these 20 X handles from our event attendee list into B2B leads."
- "Turn this Facebook profile URL into a work profile and company snapshot."

## Credit estimate
Up to 3 credits per handle found (1 base, plus 1 page each of experience or posts when a long profile leaves them out; 404s cost nothing) and up to 3 per unique primary employer (base + `funding` + `extra`, each charged only when it returns data). Worst case is 12 each if fetched live. The quote comes in two stages: people first (10 handles ≈ 30 credits, worst case 120), then employers once profiles show who they are (7 employers ≈ 21, worst case 84). Board, advisory and other current affiliations are listed but only enriched on request. Name-only employer matching and pictures are free. Each quote is shown before spending (a pre-approved cap skips the wait), and the actual total is reported at the end.

## On v3
Handle-to-profile resolution, employer firmographics, funding, and recent posts all work. There is no credit-balance check, and finding other people at an employer (employee lists, person search) is not available yet — supply their profile URLs instead.

## Output preview

| Handle | Name | Current Role | Company | Total Funding (USD) |
|---|---|---|---|---|
| x.com/example_founder | Example Person | CEO & co-founder | Acme Ledger (acme.example) | $40M |
| x.com/anon_builder | — | Unresolved (404) | — | — |
