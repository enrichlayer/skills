# Account Prioritizer

Paste your territory or upload a CSV of domains; get every account tiered A / B / C based on dated headcount change, open job postings, and recent funding.

## Example prompts
- "Prioritize these 20 accounts for Q1: acme.example, ledgerly.example, …"
- "Tier the domains in territory.csv and tell me which 5 to work first."
- "Re-rank my book and show which accounts raised in the last 6 months."

## Credit estimate
About 2 credits per unique account: 1 for the company profile plus 1 when funding is on file, plus about 2 more for large or old companies whose headcount history has to be paged. Domain resolution is free, as are misses and 404s. 25 accounts ≈ 50 credits (up to 100 if every series is paged); worst case +9 per account that has to be fetched live (25 accounts ≤ 275). Headcount change uses the dated points in the employee-count history (both dates shown, never interpolated), and growth bands match `icp-account-list`. Zero postings show as "0 postings on profile (may recruit elsewhere)" rather than "not hiring". Duplicates and free-mail domains are removed before spending, and the actual total is reported at the end.

## On v3
Funding, headcount history and the open postings count work from domains alone. There is no job search yet, so hiring is the total open postings count on the company profile, not past-month postings, and cannot be filtered by function.

## Output preview

| Tier | Company | 6m delta | Open postings | Last round | Why |
|---|---|---|---|---|---|
| A | Example Ledger | +24% (2026-06-01 → 2026-12-01) | 14 | Series B (2026-09-10) | growth, hiring, fresh round |
| C | Sample Retail | -3% (2026-06-01 → 2026-12-01) | 0 postings on profile (may recruit elsewhere) | not on file | no growth signals |
