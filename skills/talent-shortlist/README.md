# Talent Shortlist

Paste a job description plus a list of candidate profile URLs (or a CSV/ATS export) and get a ranked shortlist, scored on verified career progression, tenure, prior employers, skills, and activities via Enrich Layer. Publications, patents, and certifications are often missing, so they appear only as a bonus when on file. It also verifies school and degree from each profile's education history, and has an Advisory / Fractional preset that keeps ex-VP/Chief/Head/Director operators of a feeder company who now hold active advisory or board roles — excluding financial, wealth, and customer advisors.

## Example prompts
- "Rank these 10 profile URLs for this senior Rust engineer JD: …"
- "Here's our ATS export of ML researchers — shortlist the top 8 and flag anyone with publications."
- "Which of these product designers in London have fintech experience? Draft outreach for the top 5."
- "Check which of these candidates have an MBA from https://www.linkedin.com/school/example-university and now work as product managers."
- "From this list, who is a fractional CFO / advisor candidate from feeder company acme.example?"

## Credit estimate
Defaults (10 supplied candidates, all enriched with skills and tenure): ~20 credits (10 profiles × 2) from stored copies; worst case 110 if every profile has to be fetched live (+9 each). Long (often executive) profiles may need a paid page of work history: quoted separately, +20 by default (1 page × 2 credits per profile; up to +40). Missing data is marked not scored and excluded from the score, never counted as zero; when candidates were scored on different components, they are ranked on the components scorable for all of them, with ties broken by your location preference. Company domain resolution is free. Work-email opt-in: up to +1 per confirmed candidate. The estimate is quoted and confirmed before running, and the actual total is reported afterwards.

## On v3
Enrichment, verification, scoring, school/degree checks, the advisory preset, and work-email lookup all work. Candidate discovery does not: v3 has no person search or school profiles yet, so you supply the candidate list; related profiles can be offered as unverified extra suggestions.

## Output preview

| Rank | Name | Current Title @ Company | Score (scored on) | Location | Evidence | Data Date |
|---|---|---|---|---|---|---|
| 1 | J. Doe | Staff Engineer @ Acme | 84 (90/100) | match | Engineer → Senior → Staff in 6 yrs; 31 months in role | 2026-12-15 |

Plus a CSV tracker and optional outreach drafts.
