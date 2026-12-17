# Lookalike Buyers

Give it 1–3 of your best buyers; it harvests their `relatedProfiles` peers (the people others also viewed), ranks peers seen across multiple seeds, filters by title and exclusions, and verifies only the top finalists with dated outreach hooks.

## Example prompts
- "Find 5 more buyers like our champion https://www.linkedin.com/in/example-cfo/."
- "Lookalike buyers for these 3 VP Finance seeds — exclude current customers Example Ledger and Sample Freight."
- "Clone our ideal RevOps buyer and verify the top 10 with company checks."

## Credit estimate
About 1 credit per seed plus 1 per verified finalist from stored copies. Example: 3 seeds, 5 finalists = 8 credits; +1 per unique company with company checks (8 + 5 = 13); +1 per name-only seed (resolved through a work email). Worst case +9 per profile that has to be fetched live (8 credits can become 80). Triage, post activity and 404s are free, and hooks use each post's `publishedDate` or decode its activity ID for free (posts with neither are labelled `undated`, never "recent"). The run reports the actual total from each answer's `creditCost`.

**On v3:** the full seed → peer graph → verified finalist flow works; name-only seeds resolve only when a `valid` work email is found. Person search is not available yet, so if the seeds have no peers you supply more seed profile URLs instead.

## Output preview

| Name | Verified Title | Company | Overlap | Hook |
|---|---|---|---|---|
| Alex Example | VP Finance | Example Ledger | 3 seeds | Cites a post dated 2026-11-30 |
| Sam Sample | Controller | Sample Freight | 2 seeds | References current role tenure |
