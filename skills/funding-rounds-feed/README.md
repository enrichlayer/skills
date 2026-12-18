# Funding Rounds Feed

Get a dated list of funding rounds — one row per round, with stage, amount, date, the investors in it, and which of them led — instead of a list of companies. Point it at companies you already track (URLs, domains, names, or a CSV/CRM export), or name a few seed companies and let it scan their similar companies. Window, country, industry, stage, round-size, and investor filters run on the returned round records at no extra cost, and a rollup shows which investors appear most often in the feed. Round types arrive in mixed spellings (`Seed Round`, `SEED`, `Early Stage VC (Series A)`), so the skill sorts them into stage buckets, shows the original label, and merges the same round recorded twice instead of listing it twice.

The feed covers only the companies scanned. It cannot search a whole market by industry, location, or funding date, and it cannot search rounds by investor, so an investor filter shows a sample from your companies, not that investor's full deal list. Amounts and investor lists that aren't on file are labelled `undisclosed`, never guessed; lead investors come only from the recorded lead flag.

## Example prompts
- "Funding feed for these 15 companies, Seed and Series A rounds between 2024-07-01 and 2025-06-30: acme.example, globex.example, …"
- "Here's my CRM export — which of these accounts raised $10M+ rounds in 2024, and who invested?"
- "Take Acme and Globex as seeds, scan 10 similar companies, and show their rounds from the last 18 months."
- "In that feed, which rounds did Example Ventures take part in or lead?"

## Credit estimate
Each company costs **2 credits** (1 for the profile, 1 for its funding history; 1 if no funding is on file). Resolving domains and names is free. Four domains cost **8 credits**; a 25-company watchlist costs **50**. Seed mode with 2 seeds and 10 similar companies costs **24**. Large companies with long round histories can need one extra read (+2 each), so a quote may read "24, up to 28". Worst case, if profiles have to be fetched live, each company costs 9 more (4 companies: 44). The skill quotes the cost and waits for your go-ahead, then reports what was actually charged.

## On v3
Round history, investors, lead flags, filters, and the rollup all work. Finding companies by industry, location, or funding date is not available yet: you supply the company list (or seed companies).

## Output preview

| Date | Company | Stage | Type as recorded | Amount (USD) | Investors |
|---|---|---|---|---|---|
| 2025-06-12 | Acme | Series A | Early Stage VC (Series A) | 14,000,000 | Example Ventures (firm, lead), Jordan Example (angel) |
| 2025-03-02 | Globex | Seed | Seed Round | undisclosed | investor list undisclosed |

Most active investors: Example Ventures — 3 rounds (1 led) across 3 companies (Seed, Series A).
