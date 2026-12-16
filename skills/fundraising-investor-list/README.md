# Fundraising Investor List

Give it 3–15 startups that look like yours and have already raised. It reads who actually invested in each of their funding rounds, then cleans investor names (stripping invisible Unicode format characters), maps firm aliases (e.g. `GV` / `Google Ventures`, `GGV Capital` / `Notable Capital`) and deduplicates them within each round, collapses duplicate round records, and ranks those investors by how many of your comparables they backed, how recently, and at which stage. It also builds a Co-Investor Pairing Matrix — which investors keep showing up together in the same rounds (optionally centered on one `focus_investor`) — from the same data at 0 extra credits. Optionally, it finds the current partners at the top firms.

## Example prompts

- "We're raising a Seed round for AI sales tooling. Here are 8 comparable startups — which investors backed the most of them in the last 3 years?"
- "Build a Series A investor list from these 12 comparable fintech domains, then find 5 partners at each of the top 3 firms."
- "Which funds keep showing up in our competitors' funding rounds?"
- "Who co-invests most often with Example Ventures across these 10 comparables?"

## Credit estimate

- **Startup scan:** about **3 credits per comparable** (+2 if you give a domain instead of a profile URL). 10 domains ≈ 50 credits.
- **Partner discovery (opt-in):** about **45 credits per firm** for up to 5 current partners. Top 5 firms ≈ 225 credits.
- **Co-Investor Pairing Matrix:** 0 extra credits — computed from the rounds already fetched.
- Work emails for partners are opt-in at 3 credits each (held up front, refunded if not found; delivered asynchronously).

The skill checks your balance and quotes both numbers separately before spending.

## Output preview

| Rank | Investor | Comparables backed | Recent rounds | Stages |
|---|---|---|---|---|
| 1 | Example Ventures | 4 | 5 | Seed, Series A |
| 2 | Sample Capital | 3 | 3 | Series A |

| Investor A | Investor B | Comparables co-backed | Co-invested rounds | Stages |
|---|---|---|---|---|
| Example Ventures | Sample Capital | 3 | 3 | Seed, Series A |
