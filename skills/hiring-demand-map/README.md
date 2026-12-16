# Hiring Demand Map

Measures and samples open roles for a keyword across a numeric `geo_id` (a sample of up to 10 postings) or a cohort of companies found by country/city/industry filters (at least 11 employees, headquartered in the chosen country), using Enrich Layer job tools. Job descriptions are cleaned of HTML and Markdown before scanning. To compare a named list of peer companies side by side, use `job-posting-benchmark`. Compensation is reported only when it appears verbatim in a job description.

## Example prompts
- "How many remote data engineer roles were posted worldwide (geo_id 92000000) in the past week?"
- "For fintech companies in London with 200–500 employees, map who is hiring account executives."
- "Which German SaaS companies are hiring senior backend engineers, and do any job posts mention salary?"

## Credit estimate
- Geo-only query: ~2 credits (1 `enrich_job_search` page — a sample of ≤ 10 postings, `10+` when more pages exist), +2 per sampled `enrich_job_profile`.
- 10-company cohort from an enriched search: ~70 credits including 5 sampled job profiles (`total_applicants`, `seniority_level`, `employment_type`, description).
- `enrich_job_search` is retried once on 503; posting dates (`list_date`) are ISO `YYYY-MM-DD` strings.

## Output preview
| Company | Open roles | Demand | Latest list_date |
|---|---|---|---|
| Example Co | 10+ | High | 2026-12-11 |
| Sample Ltd | 3 | Low | 2026-12-02 |

Sampled listing: Senior Data Engineer @ Example Co — 48 applicants — "€85,000–€100,000" (JD text)
