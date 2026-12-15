# GTM Context Setup

Builds `.enrichlayer/gtm-context.md` — persona, voice, positioning (dated updates), company facts (`search_id`, industry, size baseline), peers from `similar_companies[]`, and ICP filters — from one LinkedIn URL so the other prospecting skills can run without a long questionnaire.

## Example prompts
- "Set up my GTM context from https://www.linkedin.com/in/jane-seller/"
- "Use https://www.linkedin.com/company/acme-billing/ to prepare my outbound context."
- "Refresh my gtm-context file; my company changed its positioning."

## Credit estimate
5–8 credits (one person profile + one company profile with categories, funding, and extra + one `enrich_employee_count` size baseline with `use_cache="if-present"` and `coy_name_match="exclude"`). The baseline sets recommended `employee_count_min`/`max` floors (minimum 11) for `icp-account-list`, `icp-to-outreach`, and `signal-led-outreach`. Profile summaries are never quoted.

## Output preview

| Section | Example |
|---|---|
| Persona | VP Sales, 18 months tenure |
| Positioning | "Usage-based billing for SaaS" — specialities: billing, invoicing, revenue ops |
| Peers | 10 LinkedIn similar companies |
| ICP filters | `industry`, `country=US`, `employee_count_min=50`, `employee_count_max=500` |
