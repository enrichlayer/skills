# Tech Adoption Signals

Evidence-based "who uses what" prospecting from job postings and employee skills. Every match is tagged as `Job Posting` or `Employee Skill` with a confidence level, and the report always says it is proxy evidence — not a verified install base.

## Example prompts

- "Do acme.com and globex.com use Snowflake? Show me the evidence."
- "Find US companies whose employees list dbt as a skill in their current role."
- "Which of my 10 target accounts are hiring for Kubernetes right now?"

## Credit estimate

- Account mode: ~9 credits per account per tool.
- Discovery mode: ~40 credits per tool for 10 people (person search returns URLs only, so each is followed by a 1-credit `enrich_person_profile` with `use_cache="if-present"`).

Job evidence comes from each posting's `job_description` (plus `seniority_level` and `total_applicants`), not the often-empty `job_functions` or `apply_url`; job searches are retried once on a 503.

Balance is checked first, and batches above 20 credits need your confirmation.

## Output preview

| Account | Evidence tier | Confidence | Source date |
|---|---|---|---|
| acme.com | Job Posting | High | posted 2026-12-02 |
| globex.com | Employee Skill — skills list | Low | fetched 2026-12-15 |
