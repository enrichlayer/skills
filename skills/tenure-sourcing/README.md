# Tenure Sourcing

Score people at a target company on whether they are likely at a natural move point — near 4-year vest completion, stuck in role, or past their usual tenure — weighted by whether the company is slowing. You supply the candidate profiles (a list or a CSV export); the skill confirms each person still works at the company in the right function and tenure band, then ranks them.

## Example prompts
- "Here are 10 engineers at acme.example (profile URLs below) — who is near their 4-year mark?"
- "Timing-based sourcing for these sales leaders at https://www.linkedin.com/company/acme-example (CSV attached)."
- "Which of these data scientists at acme.example might be open to a move?"

## Credit estimate
~11 credits for 10 candidates: 1 company profile (headcount trend included) + 10 person profiles at 1 each, with no paid sections. Up to ~21 if long work histories must be paged (+1 per profile). Worst case if every profile also needs a live fetch: 120 credits (+9 each). A user-set credit cap is respected: the run stops before exceeding it and returns partial results. Domain resolution is free; not-found profiles are free. Confirmed before running; the actual total is reported from each answer's `creditCost`.

## On v3
Works: headcount trend from the company's employee-count history, tenure math from work history, scoring and ranking. Needs user input: the candidate list itself, because person search (finding a team by company, title and role start date) is not available on v3 yet.

## Output preview

| Rank | Name | Title | Company Tenure | Role Tenure | Score | Reasons |
|---|---|---|---|---|---|---|
| 1 | K. Park | Senior Engineer | 47 mo | 33 mo | 83 | 4-year vest completion window, no promotion |

People well past the window (e.g. 10 years in) are listed separately under "Outside vest window", not ranked.
