# Executive Activity Monitor

A watchlist for up to 15 buyers, champions, executives, or key accounts. It reads person `activities.posts[]` and the dated company post archive, flags what is new since your last run, and writes short hooks that cite real, linked, in-window posts. Posts carry `publishedDate`; when it is missing, the date is decoded for free from the activity ID in the post URL (for reshares this is the original post date). `window_days` applies to people and accounts alike, and on a first run no hook is written from an out-of-window or undated post.

## Example prompts
- "Monitor these 6 champions and 3 accounts — what have they posted lately?"
- "Here's last week's snapshot; what's new for my executive watchlist?"
- "Give me engagement hooks from recent posts by the CFO and CRO at Acme (acme.example)."

## Credit estimate
1 credit per person (activities are free), plus up to 1 more per person when an active poster's post list needs an `enrichlayer_results_more` page; company post archives are free; +2 per account when funding monitoring is on (1 base + 1 when funding data comes back); +1 per person given only by name (work email lookup). Example: 8 people + 4 accounts = 8–16 credits from stored copies. Profiles are checked with a 7-day freshness limit, so each one may need a live fetch at +9: worst case 88 credits. Both numbers are quoted and confirmed first; the actual total is reported at the end.

## On v3
Profile URLs and company URLs work fully. A person given only by name and company domain is resolved only when a valid work email is found; otherwise the skill says v3 has no person lookup by name and asks for the profile URL.

## Output preview

| Target | Signal | Date | Hook |
|---|---|---|---|
| Acme (account) | Launch post, 212 likes | 2026-12-02 | "Saw Acme's 2 Dec launch post on …" + link |
| Jane Example (CFO) | Post on AP automation (`publishedDate`) | 2026-12-08 | "Saw your 2026-12-08 post on AP automation …" + link |
| Sam Example (CRO) | — | — | Quiet: latest post dated 2026-07-19 (outside 30-day window) |
