# GTM Context Setup

Builds `.enrichlayer/gtm-context.md` — persona, voice, positioning (dated updates), company facts (`search_id`, industry, size baseline), peers from `similar_companies[]`, and buyer ICP filters — from one LinkedIn URL so the other prospecting skills can run without a long questionnaire. Buyer ICP comes from 2–3 of your customer domains (`customer_domains`) or three quick questions; filters derived from your own company are labelled "Peer / competitor filters (not buyer ICP)".

## Example prompts
- "Set up my GTM context from https://www.linkedin.com/in/jane-seller/"
- "Use https://www.linkedin.com/company/acme-billing/ to prepare my outbound context."
- "Refresh my gtm-context file; my company changed its positioning."
- "Set up GTM context from our company page; customers include ledgerly.io and freightco.com."

## Credit estimate
4–6 credits for the seed (one person profile + one company profile with `extra` and `use_cache="if-present"` + one `enrich_employee_count` size baseline with `use_cache="if-present"` and `coy_name_match="exclude"`), plus 3 per customer domain (`enrich_company_lookup` with `enrich_profile="enrich"`, charged even on a null match). Buyer ICP filters feed `icp-account-list` and `signal-led-outreach`. Profile summaries are never quoted.

## Output preview

| Section | Example |
|---|---|
| Persona | VP Sales, 18 months tenure |
| Positioning | "Usage-based billing for SaaS" — specialities: billing, invoicing, revenue ops |
| Peers | 10 LinkedIn similar companies |
| Buyer ICP filters (from customers) | `industry`, `country=US`, `employee_count_min=50`, `employee_count_max=500` |
| Peer / competitor filters (not buyer ICP) | seller industry, size band from baseline |
