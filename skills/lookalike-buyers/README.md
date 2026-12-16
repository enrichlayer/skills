# Lookalike Buyers

Give it 1–3 of your best buyers; it harvests their `people_also_viewed` peers (often 50+ per profile), ranks peers seen across multiple seeds, filters by title and exclusions, and verifies only the top finalists.

## Example prompts
- "Find 5 more buyers like our champion https://www.linkedin.com/in/example-cfo/."
- "Lookalike buyers for these 3 VP Finance seeds — exclude current customers Example Ledger and Sample Freight."
- "Clone our ideal RevOps buyer and verify the top 10 with company checks."

## Credit estimate
About 1 credit per seed plus 1 per verified finalist (`use_cache="if-present"`). Example: 3 seeds, 5 finalists = 8 credits; +2 per unique company with company checks; +2 per name-only seed. Triage is free, and outreach hooks are dated for free by decoding each LinkedIn activity ID (undecodable posts are labelled `undated`, never "recent").

## Output preview

| Name | Verified Title | Company | Overlap | Hook |
|---|---|---|---|---|
| Alex Example | VP Finance | Example Ledger | 3 seeds | Cites a post dated 2026-11-30 (decoded from its activity ID, 0 credits) |
| Sam Sample | Controller | Sample Freight | 2 seeds | References current role tenure |
