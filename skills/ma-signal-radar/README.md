# M&A Signal Radar

For CorpDev, bankers, and investors: reads acquisition history, acquirer links, affiliated entities, and IPO status from Enrich Layer company profiles, then layers on recent Corporate Development / integration hires and M&A-themed job postings to classify each company as acquirer, target, spin-off candidate, or quiet.

## Example prompts

- "Is globex.example acting like an acquirer right now?"
- "Run M&A signals on these five fintech platforms for the last 12 months."
- "Spin-off watch: which of these conglomerates show separation signals?"

## Credit estimate

≤ 228 credits per company (lookup 2, profile with 3 add-ons 4, up to 10 CorpDev hires via `sort_by` + `boolean_role_search` 220, job search 2). Confirmed before running.

## Output preview

| Company | Class | Acquirer | Target | Spin-off | Deals (12m) | CorpDev hires | M&A postings | As of |
|---|---|---|---|---|---|---|---|---|
| Globex | acquirer | 8 | 1 | 3 | 3 | 2 | 4 | 2026-12-15 |
| Initech | quiet | 1 | 3 | 0 | 0 | 0 | 0 | 2026-12-15 |

Signals, not predictions — every row is dated and evidence-linked.
