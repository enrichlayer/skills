# Talent Shortlist

Paste a job description and get a ranked shortlist of real candidates, scored on verified career progression, tenure, prior employers, skills, and activities via Enrich Layer. Publications, patents, and certifications are usually empty, so they appear only as a bonus when on file. It also sources alumni of a school (by LinkedIn school URL, optional degree) and has an Advisory / Fractional preset that finds ex-VP/Chief/Head/Director operators of a feeder company who now hold active advisory or board roles — excluding financial, wealth, and customer advisors.

## Example prompts
- "Build a shortlist of 10 senior Rust engineers in Berlin for this JD: …"
- "Source ML researchers in the US with published papers who used to work at large AI labs."
- "Find product designers in London with fintech experience and draft outreach for the top 5."
- "Alumni from university X (MBA) now working as product managers in New York."
- "Find a fractional CFO / advisor from feeder company stripe.com in the US."

## Credit estimate
Defaults (10 search results, all 10 enriched): ~40 credits (30 search + 10 profiles; +10 if profiles need a refresh) — search returns URLs only, so every returned URL gets one `enrich_person_profile(..., use_cache="if-present")` follow-up and none are paid for and discarded. Feeder domain lookup +2; school context +1. Work-email opt-in: up to +30. Always confirmed before running.

## Output preview

| Rank | Name | Current Title @ Company | Score | Evidence | API Date |
|---|---|---|---|---|---|
| 1 | J. Doe | Staff Engineer @ ExampleCo | 84 | Engineer → Senior → Staff in 6 yrs; Rust in skills | 2026-12-15 |

Plus a CSV tracker and optional outreach drafts.
