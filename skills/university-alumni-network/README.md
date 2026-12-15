# University Alumni Network

Looks up a school with `enrich_school_profile`, finds alumni via `enrich_person_search` education and role filters, and enriches a shortlist with `enrich_person_profile`.

## Example prompts
- "Find 20 alumni of this school URL who are now engineering managers in Germany."
- "List MBA graduates of Example University working in venture capital in New York and enrich the top 5."
- "Who studied computer science at Example Tech and now works as a founder?"

## Credit estimate
1 (school) + 3 per alumni URL + 1–2 per enriched profile. 10 URLs + 3 enriched ≈ **34 credits** (each enrichment is `enrich_person_profile(..., use_cache="if-present")` at +1 — search results are URL-only, and `total_result_count` gives the full alumni count). `enrich_school_profile` is reliable at 1 credit; `founded_year` may be null.

## Output preview
| Profile | Current title | Company | Grad | Match |
|---|---|---|---|---|
| linkedin.com/in/jdoe | Senior PM | Example Co | 2019 | VERIFIED |
