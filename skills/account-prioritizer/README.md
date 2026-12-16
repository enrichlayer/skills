# Account Prioritizer

Paste your territory or upload a CSV of domains; get every account tiered A / B / C based on dated headcount change, hiring, and recent funding.

## Example prompts
- "Prioritize these 20 accounts for Q1: acme.com, ledgerly.io, …"
- "Tier the domains in territory.csv and tell me which 5 to work first."
- "Re-rank my book focusing on engineering hiring."

## Credit estimate
≈ 10 credits per unique account on Growth+ plans or 14 on other plans, because the six-month `at_date` headcount snapshot costs 2 / 6 (25 accounts ≈ 250 / 350). Hiring is measured with `enrich_job_search` (2 credits, up to 10 past-month postings; shown as "10+" when more exist), and profile and headcount calls pass `use_cache="if-present"` (headcount also `coy_name_match="exclude"`). Zero postings show as "0 LinkedIn postings (may recruit off-LinkedIn)" rather than "not hiring", and growth bands match `icp-account-list`. Duplicates are removed before spending.

## Output preview

| Tier | Company | 6m delta | Jobs | Last round | Why |
|---|---|---|---|---|---|
| A | Example Ledger | +24% | 10+ | Series B (2026-09-10) | growth, hiring, fresh round |
| C | Sample Retail | -3% | 0 LinkedIn postings (may recruit off-LinkedIn) | — | no growth signals |
