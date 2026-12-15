# Executive Activity Monitor

A watchlist for up to 15 buyers, champions, executives, or key accounts. It reads person `activities[]` and dated company `updates[]`, flags what is new since your last run, and writes short hooks that cite real, linked posts.

## Example prompts
- "Monitor these 6 champions and 3 accounts — what have they posted lately?"
- "Here's last week's snapshot; what's new for my executive watchlist?"
- "Give me engagement hooks from recent posts by the CFO and CRO at Example Ledger."

## Credit estimate
2 credits per person and 2 per account (`use_cache="if-recent"` for fresh feeds), +1 per account when funding monitoring is on, +2 per person given only by name. Example: 8 people + 4 accounts = 24 credits. Quoted and confirmed first.

## Output preview

| Target | Signal | Date | Hook |
|---|---|---|---|
| Example Ledger (account) | Launch post, 212 likes | 2026-12-02 | "Saw the 2026-12-02 launch post on …" + link |
| Jane Example (CFO) | — | — | Quiet: no new activities since prior snapshot |
