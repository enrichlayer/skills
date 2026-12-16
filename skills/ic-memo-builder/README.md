# IC Memo Builder

Get a partner-meeting-ready brief on one company in a single run. It pulls the verified funding history with a cleaned investor list, the headcount trend over the last 12 months, who the founders and leaders are and where they worked before, what the company is hiring for right now, and how it compares to three LinkedIn-similar peers (not curated comps) on size and funding. Turn on founder diligence (`deep_founders`) to also check each leader's prior employers for scale and exits — an exit is shown only as verified or not on file, never as disproven. It never invents ARR, multiples, or growth numbers the data does not support.

## Example prompts
- "Build an IC memo for acme.example."
- "15-minute partner brief on https://www.linkedin.com/company/globex-example — keep it cheap, 3 leaders only."
- "Deal brief on acme.example with founder backgrounds, 2 sampled job descriptions, and peer comps."
- "Founder diligence on acme.example — did the CEO really sell their last company?"

## Credit estimate
About **70 credits on Growth+ plans / 78 on other plans** for a domain input with 5 leaders, 1 sampled job, and 3 peers (lookup 2 + company profile ≤ 5 + headcount curve 5 or 13 + leadership 45 + job search 2 + job description 2 + peers 9). With 3 leaders it drops to about **56 / 64**. Founder diligence (`deep_founders`) adds 3 per prior employer checked (about +30 for 5 leaders × 2). Work emails are opt-in (+3 each, async). The skill checks your balance and confirms first.

## Output preview

| Section | Example |
|---|---|
| Round history | Series A · 2025-04-02 · $12,000,000 · Example Ventures (firm) |
| Headcount curve | 48 → 61 → 84 (12m ago → 6m ago → now) |
| Hiring pulse | 10+ roles past month; sampled JD wants Rust, SOC 2 |
| Founder track record (opt-in) | CEO · prior: Initech (1,200 staff) · exit: not on file |
| Peer benchmark (LinkedIn-similar) | Globex · 120 staff · $30,000,000 raised · Series B |
