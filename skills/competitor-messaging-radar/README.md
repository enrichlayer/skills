# Competitor Messaging Radar

See how competitors are positioning themselves and what their hiring suggests. It reads each competitor's dated company posts (with likes and comments), clusters them into themes, and puts them next to the number of open postings and the headcount trend on the company profile. If you paste job descriptions you collected, it pulls out the product or go-to-market bets they show that the competitor has not talked about publicly yet. Domains are checked against each company's website so a mis-resolved match is skipped.

## Example prompts
- "Messaging vs. hiring for acme.example, globex.example, and initech.example over the last 60 days."
- "Which of our 4 competitors' posts got the most engagement this quarter, and how fast are they hiring?"
- "Compare these competitors' recent posts with these AI job descriptions I pasted — include their CEOs' posts."

## Credit estimate
About **1 credit per competitor** (company profile from a stored copy; posts and domain resolution are free) — 4 competitors ≈ **4 credits**. Add 1 per executive profile. Worst case, if every profile has to be fetched live: +9 each, so 4 competitors ≈ 40 credits. The skill quotes the estimate, waits for your confirmation, and reports the actual total. It never pays to page long headcount histories; for large companies it reports the growth rates only.

## On v3
Posts, engagement, themes, executive posts, open posting count and headcount trend work. Job titles and job descriptions are not available yet: paste or export the JDs you want analysed for the hiring-backed bets.

## Output preview

| Competitor | Top post themes | Open postings | Headcount trend | JD themes (pasted) | Gap |
|---|---|---|---|---|---|
| Acme | AI copilots (12 posts, 3.1k likes, rising); SOC 2 (4, 410, steady) | 42 | growing | data residency, EU sales | data residency not messaged |
| Globex | pricing (5, 900, fading) | 3 | volatile — low confidence | not supplied | — |

Without pasted JDs, the JD themes and Gap columns are dropped.
