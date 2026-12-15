# Talent Shortlist

Paste a job description and get a ranked shortlist of real candidates, scored on verified career progression, tenure, prior employers, skills, and activities via Enrich Layer. Publications, patents, certifications, and GitHub IDs are usually empty, so they appear only as a bonus when on file.

## Example prompts
- "Build a shortlist of 10 senior Rust engineers in Berlin for this JD: …"
- "Source ML researchers in the US with published papers who used to work at large AI labs."
- "Find product designers in London with fintech experience and draft outreach for the top 5."

## Credit estimate
Defaults (20 search results, 10 enriched): ~80–90 credits — search returns URLs only, so each shortlisted candidate needs an `enrich_person_profile(..., use_cache="if-present")` follow-up. Work-email opt-in: up to +30. Always confirmed before running.

## Output preview

| Rank | Name | Current Title @ Company | Score | Evidence | API Date |
|---|---|---|---|---|---|
| 1 | J. Doe | Staff Engineer @ ExampleCo | 84 | Engineer → Senior → Staff in 6 yrs; Rust in skills | 2026-12-15 |

Plus a CSV tracker and optional outreach drafts.
