# Geo Expansion Radar

Spot companies entering a new market: they're posting jobs in your target country or metro, their company profile shows no office there, and they have few or no local employees yet. Ideal for EOR and payroll providers, international agencies, regional BD, and commercial real estate.

The skill ships a verified `geo_id` table (currently United Kingdom = `101165590`, confirmed live). For any other geography you supply the numeric LinkedIn location ID — the skill stops and asks rather than guessing it from a place name. It works on the companies you list; it does not discover companies by itself.

## Example prompts
- "Which of acme.example, globex.example are hiring in the UK (geo_id 101165590, GB) without an office there?"
- "Check these 15 SaaS companies for new hiring in Germany (geo_id 101282230, DE) in the past month."
- "Expansion radar for Singapore (geo_id 102454443, SG), engineering roles, and find the expansion lead."

## Credit estimate
3 credits per company when there are no postings or an office already exists, up to 6 when a new-geo hirer is verified (+2 per domain resolved). An opt-in expansion lead adds up to 31 per company.

## Output preview

| Company | Office in GB? | Postings in geo | Local staff | Signal |
|---|---|---|---|---|
| Acme | No | 4 | 0 | NEW GEO |
| Globex | Yes (London) | 10+ | — | HAS OFFICE |
