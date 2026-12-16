# Lookalike Accounts

Give it 3–5 of your best customer domains; get back ranked lookalike companies with the exact reasons each one matched.

## Example prompts
- "Find lookalikes for my customers acme.com, ledgerly.io, billpath.com"
- "Our top customers are northfreight.com, cargoly.com, shipwise.co — find 20 similar US companies."
- "Find accounts like these four domains but exclude ones we already sell to."

## Credit estimate
≈ 6 credits per seed (5 seeds ≈ 30). Lookalikes come primarily from the seeds' LinkedIn `similar_companies[]` lists (about 10 strong peers each), ranked by how many seeds list them. Those graph entries carry only name, industry, and location, so Size and specialities show "n/a (not fetched)" unless you budget 1 credit per top candidate to enrich them. Only if that yields too few candidates does a fallback `enrich_company_search` run (4 per result, with an `employee_count_min` floor of at least 11 to reject tiny shells; worst case ≈ 90). Confirmation required.

## Output preview

| Rank | Company | Score | Match reasons |
|---|---|---|---|
| 1 | Example Invoicing | 85 | similar to 3 seeds; same industry (size: n/a (not fetched)) |
| 2 | Sample Payables | 55 | same industry; headcount in seed band |
