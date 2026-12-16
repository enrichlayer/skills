# Exec Slate

Find leadership candidates and prove they've actually scaled organizations: Enrich Layer headcount is checked at each candidate's start and end dates at prior companies.

## Example prompts
- "Build a VP Engineering slate in the US for a Series B fintech; show who scaled teams 3x."
- "Find CFO candidates in London who've been through a growth round."
- "Give me 6 Chief Product Officer candidates with verified scale-up experience."

## Credit estimate
Defaults (8 searched and all 8 enriched, 2 roles verified each): ~128 credits on Growth+ plans or ~256 on other plans (each `at_date` headcount snapshot costs 2 / 6). Every headcount snapshot uses `use_cache="if-present"` + `coy_name_match="exclude"`; search results are URL-only, so each enriched candidate costs a follow-up profile call. Scale is measured as company-wide headcount at the start and end of each role (not the candidate's own team). Title searches use unquoted grouped booleans so results aren't silently undercounted. Confirmed before running.

## Output preview

| Rank | Candidate | Verified Role | Headcount Start → End | Growth % | Score | API Date |
|---|---|---|---|---|---|---|
| 1 | A. Smith | VP Eng @ ExampleCo (2021-03 → 2024-06) | 80 → 410 | 413% | 88 | 2026-12-15 |
