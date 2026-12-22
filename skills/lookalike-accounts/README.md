# Lookalike Accounts

Give it one or more companies you like (3–5 of your best customers works best); get back ranked lookalike companies with the exact reasons each one matched.

## Example prompts
- "Find me 10 companies like Acme"
- "Find lookalikes for my customers acme.example, ledgerly.example, billpath.example"
- "Our top customers are northfreight.example, cargoly.example, shipwise.example — find 20 similar US companies."
- "Find accounts like these four domains but exclude ones we already sell to."

## Credit estimate
Domain resolution is free. Each seed profile costs 1 credit, and each finalist is verified with a 1-credit profile call, so 5 seeds + 15 lookalikes ≈ 20 credits (3 seeds + 10 lookalikes ≈ 13). Worst case, if every profile has to be fetched live, adds 9 credits each (≈ 200 for the default run). Misses (404) are free. The skill quotes the estimate and waits for confirmation (or, with a pre-approved cap, stops before any call that could exceed it), then reports the actual total.

## On v3
The similar-company graph, free domain resolution and finalist verification work fully. Filtered firmographic search (by industry, size, country) is not available on v3 yet: if the graph yields too few candidates, supply your own candidate list (names, domains, profile URLs or a CRM export) and the skill scores it.

## Output preview

| Rank | Company | Seeds | Score | Match reasons |
|---|---|---|---|---|
| 1 | Example Invoicing | 3/3 | 85 | similar to 3 seeds; same industry; size in seed band |
| 2 | Sample Payables | 2/3 | 55 | similar to 2 seeds; same industry |
