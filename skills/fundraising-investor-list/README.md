# Fundraising Investor List

Give it 3–15 startups that look like yours and have already raised. It reads who actually invested in each of their funding rounds, then cleans investor names (stripping invisible Unicode format characters), maps firm aliases (e.g. `GV` / `Google Ventures`, `GGV Capital` / `Notable Capital`) and deduplicates them within each round, collapses duplicate round records, and ranks those investors by how many of your comparables they backed, how recently, and at which stage. It also builds a Co-Investor Pairing Matrix — which investors keep showing up together in the same rounds (optionally centered on one `focus_investor`) — from the same data at 0 extra credits. When you give a target stage, it also lists who backed your comparables at exactly that stage at any date, so a Seed raise is not left with only recent growth-stage investors. Optionally, it verifies partner profiles you supply at the top firms and adds recent posts and work emails.

**On v3:** the investor ranking, round details and pairing matrix work in full. Finding partners at a firm is not available yet (no employee list or role lookup); give the skill partner profile URLs and it checks they still work at the firm.

## Example prompts

- "We're raising a Seed round for AI sales tooling. Here are 8 comparable startups — which investors backed the most of them in the last 3 years?"
- "Build a Series A investor list from these 12 comparable fintech domains."
- "Here are the profile URLs of two partners each at the top 3 firms — check they're current and get their work emails."
- "Who co-invests most often with Example Ventures across these 10 comparables?"

## Credit estimate

- **Startup scan:** about **2 credits per comparable** (1 base + 1 for funding data). Domain resolution is free. 10 domains ≈ 20 credits; worst case 110 if every profile has to be fetched live (+9 each).
- **Partner verification (opt-in):** 1 credit per partner profile you supply (recent posts are free), +1 per work email returned. 6 partners with emails ≈ 12 credits.
- **Co-Investor Pairing Matrix:** 0 extra credits — computed from the rounds already fetched.
- Lookups that find nothing (404) and errors are free.

The skill quotes both numbers before spending. If the live-fetch worst case exceeds 20 credits or your stated cap, it stops after the free resolution step and waits for your go-ahead. It reports the actual credits used at the end.

## Output preview

| Rank | Investor | Comparables backed | Recent rounds | Stages |
|---|---|---|---|---|
| 1 | Example Ventures | 4 | 5 | Seed, Series A |
| 2 | Sample Capital | 3 | 3 | Series A |

| Investor A | Investor B | Comparables co-backed | Co-invested rounds | Stages |
|---|---|---|---|---|
| Example Ventures | Sample Capital | 3 | 3 | Seed, Series A |
