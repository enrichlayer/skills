# Talent Pool Map

Get a quick market map for a role in a location: who employs these people, how senior they are, how long they stay, where they studied, and what skills dominate.

## Example prompts
- "Map the data engineering talent pool in Toronto."
- "What does the iOS developer market look like in Lisbon? Lite run please."
- "Talent landscape for security engineers in Texas with cloud skills."

## Credit estimate
Default ~114 credits (30 searched, 12 sampled with `enrich_person_profile(..., use_cache="if-present")` — search results carry only URLs and `total_result_count`); lite ~42; optional hiring-demand check (`enrich_job_search` + 3 `enrich_job_profile` for `total_applicants`) +8. Confirmed before running.

## Output preview

| Dimension | Finding | Sample Basis |
|---|---|---|
| Top employers | AlphaCo (3), BetaInc (2) | 12 profiles |
| Median tenure | 22 months | 12 profiles |
| Top skills | Python, SQL, Airflow | 12 profiles |
