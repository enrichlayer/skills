# Tech Adoption Signals

Evidence-based "who uses what" prospecting from job postings and employee skills. Every match is tagged as `Job Posting` or `Employee Skill` with a confidence level, and the report always says it is proxy evidence — not a verified install base.

## Example prompts

- "Do acme.com and globex.com use Snowflake? Show me the evidence."
- "How many people at each of my 10 target accounts list dbt as a skill?"
- "Which of my 10 target accounts are hiring for Kubernetes right now?"

## Credit estimate

~12 credits per account per tool (9 when no employee lists it): enriched lookup 3, job search 2, up to 2 job profiles 4, and a per-account employee-skill count via `enrich_person_search` (`current_company_profile_url` = account, `skills` = tool, `page_size="1"`) that reads `total_result_count` — 3 credits on a match, 0 when empty. There is no open-market discovery mode; build the account list first with `icp-account-list` or `lookalike-accounts`.

Job evidence comes from each posting's `job_description` (plus `seniority_level` and `total_applicants`), not the often-empty `job_functions` or `apply_url`; job searches are retried once on a 503.

Balance is checked first, and batches above 20 credits need your confirmation.

## Output preview

| Account | Evidence tier | Confidence | Source date |
|---|---|---|---|
| acme.com | Job Posting | High | posted 2026-12-02 |
| globex.com | Employee Skill — count 1–4 (2 employees) | Low | fetched 2026-12-15 |
