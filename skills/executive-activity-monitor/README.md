# Executive Activity Monitor

A watchlist for up to 15 buyers, champions, executives, or key accounts. It reads person `activities[]` and dated company `updates[]`, flags what is new since your last run, and writes short hooks that cite real, linked, in-window posts. Person activities carry no date field, so each one is dated for free from its LinkedIn activity ID (for reshares this is the original post date); `window_days` applies to people just like company updates, and on a first run no hook is written from an out-of-window or undatable activity.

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
| Jane Example (CFO) | Post on AP automation (decoded activity ID) | 2026-12-08 | "Saw your 2026-12-08 post on AP automation …" + link |
| Sam Example (CRO) | — | — | Quiet: latest activity decoded to 2026-07-19 (outside 30-day window) |
