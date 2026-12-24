# GTM Context Setup

Builds `.enrichlayer/gtm-context.md` — persona, voice, positioning (dated company posts), company facts (industry, size baseline, headcount trend, total funding), peers from `similarCompanies[]`, and buyer ICP criteria — from one LinkedIn URL so the other prospecting skills can run without a long questionnaire. Buyer ICP comes from 2–3 of your customer domains (`customer_domains`) or three quick questions; criteria derived from your own company are labelled "Peer / competitor criteria (not buyer ICP)".

## Example prompts
- "Set up my GTM context from https://www.linkedin.com/in/example-cfo/"
- "Use https://www.linkedin.com/company/acme-billing/ to prepare my outbound context."
- "Refresh my gtm-context file; my company changed its positioning."
- "Set up GTM context from our company page; customers include ledgerly.example and freightco.example."

## Credit estimate
Stored copies: 1 for the person profile (posts included free) + 1 more only if a prolific poster's post list is left out of the answer and must be read with one `enrichlayer_results_more` page + 1–2 for the company profile (+1 only when `extra` returns funding or stock data) + 1 per resolved customer domain (domain resolution with `enrichlayer_company_logo_search` and company post archives are free). Example: company seed + 3 customers = 2 + 3 = **5 credits**; person seed with no customers = **2–4 credits**. Worst case adds 9 per profile fetched live (company seed + 3 customers: up to 41). The skill quotes the estimate before the first paid call and reports the actual total from `creditCost`. Profile `about` text is never quoted.

## On v3
Persona, voice, positioning, company facts, peers and customer-derived ICP all work. Filtered company search is not on v3 yet, so the buyer ICP block is written as screening criteria that downstream skills apply to a company list you supply (CSV, CRM export, domains) or to similar companies of seed accounts.

## Output preview

| Section | Example |
|---|---|
| Persona | VP Sales, 18 months tenure |
| Positioning | "Usage-based billing for SaaS" — specialties: billing, invoicing, revenue ops |
| Peers | 10 similar companies (source suggestions) |
| Buyer ICP criteria (from customers) | `industry`, `country=US`, `employee_count_min=50`, `employee_count_max=500` |
| Peer / competitor criteria (not buyer ICP) | seller industry, size band from baseline |
