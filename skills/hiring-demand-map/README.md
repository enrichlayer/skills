# Hiring Demand Map

Counts and samples open roles for a keyword across a numeric `geo_id` or a company cohort, using Enrich Layer job tools. Compensation is reported only when it appears verbatim in a job description.

## Example prompts
- "How many remote data engineer roles were posted worldwide (geo_id 92000000) in the past week?"
- "For fintech companies in London with 200–500 employees, map who is hiring account executives."
- "Here are 6 company URLs — which are hiring senior backend engineers, and do any job posts mention salary?"

## Credit estimate
- Geo-only query: ~4 credits (1 `enrich_job_count` + 1 `enrich_job_search`).
- 10-company cohort from search: ~80 credits, plus 2 per scanned job description.

## Output preview
| Company | Open roles | Demand | Comp mentioned |
|---|---|---|---|
| Example Co | 23 | High | "€85,000–€100,000" (JD text) |
| Sample Ltd | 3 | Low | not stated |
