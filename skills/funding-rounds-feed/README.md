# Funding Rounds Feed

Get a dated list of funding rounds — one row per round, with stage, amount, date, and the investors in it — instead of a list of companies. Point it at a market (date window, industry, country, optional region or city) or at a list of companies you already track. Stage, round size, and investor filters run on the returned round records at no extra cost, and a rollup shows which investors appear most often in the feed.

Two limits are stated in every run. The funding-date search lags live company data by about a year, so recent rounds come from watchlist mode, not market mode. And rounds can't be searched by investor, so an investor filter covers only the companies scanned, not that investor's full deal list. Amounts and investor lists that aren't on file are labelled `undisclosed`, never guessed, and lead investors are never inferred.

## Example prompts
- "Funding feed: US fintech Seed and Series A rounds between 2024-07-01 and 2025-06-30."
- "Which German climate tech companies raised rounds of $10M or more in 2024? Show the investors."
- "In that feed, which rounds did Example Ventures take part in?"
- "Recent rounds at these 15 companies: acme.example, globex.example, …"

## Credit estimate
Market mode costs about **5 credits per company** (3 to find it, 2 to read its round history): **~50 credits per page of 10 companies**. Watchlist mode costs **2 credits per company**, plus 2 for each domain that has to be resolved to a profile. An empty market search costs nothing. The skill checks your balance and quotes the cost before spending.

## Output preview

| Date | Company | Stage | Amount (USD) | Investors |
|---|---|---|---|---|
| 2025-06-12 | Acme | Series A | 14,000,000 | Example Ventures (firm), Jordan Example (angel) |
| 2025-03-02 | Globex | Seed | undisclosed | investor list undisclosed |

Most active investors: Example Ventures — 3 rounds across 3 companies (Seed, Series A).
