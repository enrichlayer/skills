# Competitor Messaging Radar

See how competitors are positioning themselves and what they are quietly building. It reads each competitor's recent company posts (with likes), what roles they posted in the past month, and a few full job descriptions, then shows where their hiring points to product or go-to-market bets they have not talked about publicly yet. Domains are checked against each company's website so a mis-resolved lookup is skipped, and job descriptions are cleaned of HTML and Markdown before reading.

## Example prompts
- "Messaging vs. hiring for acme.example, globex.example, and initech.example over the last 60 days."
- "Which of our 4 competitors' posts got the most engagement this quarter, and what are they hiring for?"
- "Compare these competitors' recent posts with their open AI roles — include their CEOs' activity."

## Credit estimate
About **8 credits per competitor** given as a LinkedIn URL (fresh company profile 2 + one job-search page 2 + two sampled job descriptions 4) — 4 competitors ≈ **32 credits**. Add 2 per domain that needs resolving and 2 per executive profile. The skill checks your balance and confirms first.

## Output preview

| Competitor | Top post themes | Open roles | JD themes | Gap |
|---|---|---|---|---|
| Acme | AI copilots, SOC 2 | 10+ | data residency, EU sales | data residency not messaged |
| Globex | pricing, partners | 3 | usage billing | usage billing not messaged |
