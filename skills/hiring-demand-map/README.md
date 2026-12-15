# Hiring Demand Map

Measures and samples open roles for a keyword across a numeric `geo_id` or a company cohort, using Enrich Layer job tools. Compensation is reported only when it appears verbatim in a job description.

## Example prompts
- "How many remote data engineer roles were posted worldwide (geo_id 92000000) in the past week?"
- "For fintech companies in London with 200–500 employees, map who is hiring account executives."
- "Here are 6 company URLs — which are hiring senior backend engineers, and do any job posts mention salary?"

## Credit estimate
- Geo-only query: ~2 credits (1 `enrich_job_search` page; open roles = listings returned, `10+` when more pages exist), +2 per sampled `enrich_job_profile`.
- 10-company cohort from search: ~70 credits including 5 sampled job profiles (`total_applicants`, `seniority_level`, `employment_type`, description).
- `enrich_job_search` is retried once on 503; posting dates (`list_date`) are ISO `YYYY-MM-DD` strings.

## Output preview
| Company | Open roles | Demand | Applicants (sampled) | Comp mentioned |
|---|---|---|---|---|
| Example Co | 10+ | High | 48 | "€85,000–€100,000" (JD text) |
| Sample Ltd | 3 | Low | 12 | not stated |
