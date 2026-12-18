# IC Memo Builder

Get a partner-meeting-ready brief on one company in a single run. It pulls the verified funding history with a cleaned investor list, the headcount trend over the last 12 months, the backgrounds of the founders and leaders you point it to, how many open postings the company lists, its recent posts, and how it compares to three similar companies (not curated comps) on size and funding. Turn on founder diligence (`deep_founders`) to also check each leader's prior employers for scale and exits — an exit is shown only as verified or not on file, never as disproven. It never invents ARR, multiples, growth numbers, leaders or job titles the data does not support.

**On v3:** funding, investors, headcount curve, posts, open-posting count, peers and founder diligence work. Finding the leaders needs their profile URLs from you (leader search is not available on v3 yet), and job titles or descriptions are not available — hiring is shown as a count only.

## Example prompts
- "Build an IC memo for acme.example."
- "15-minute partner brief on https://www.linkedin.com/company/globex-example — keep it cheap. Leaders: https://www.linkedin.com/in/example-ceo, https://www.linkedin.com/in/example-cfo, https://www.linkedin.com/in/example-cto"
- "Deal brief on acme.example with founder backgrounds and peer comps."
- "Founder diligence on acme.example — the CEO (https://www.linkedin.com/in/example-ceo) says they sold their last company. Verify it."

## Credit estimate
About **18 credits** with 5 leader URLs and 3 peers (company profile ≤ 4 + 5 leaders × 1 + 3 peers × ≤ 3), **16** with 3 leaders, **13** with no leader URLs. For large companies whose funding rounds or headcount history don't fit in one answer, add about 2–4 for paging (13–17 with no leaders); the skill says so before paging past the quote. You can name your own peers (`peer_urls`) instead of the suggested similar companies. Domain lookup and posts are free; 404s are free. If profiles have not been looked up in the last 30 days they are fetched live at +9 each (worst case about 99 for the 18-credit run). Founder diligence (`deep_founders`) adds up to 3 per prior employer checked (about +30 for 5 leaders × 2). Work emails are opt-in (+1 per email returned). The skill quotes the estimate and waits for your go-ahead, then reports the actual total.

## Output preview

| Section | Example |
|---|---|
| Round history | series_a · 2025-04-02 · $12,000,000 · Example Ventures (firm, lead) |
| Headcount curve | 48 (2025-12) → 61 (2026-06) → 84 (2026-12) |
| Hiring pulse | 14 open postings on the company profile (titles not available) |
| Founder track record (opt-in) | CEO · prior: Initech (1,200 profiles) · exit: not on file |
| Peer benchmark (similar companies) | Globex · 51–200 staff · $30,000,000 raised · series_b |
