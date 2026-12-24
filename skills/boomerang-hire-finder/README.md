# Boomerang Hire Finder

Checks a list of former employees ("alumni") for people who left your company 6–36 months ago, have since grown into bigger roles elsewhere, and now work at companies whose headcount is flat or shrinking — the warmest re-hire candidates you have. You supply the alumni profile URLs (from your HRIS, ATS or a CSV export); every alum is verified against their actual work history, so same-name companies and anyone still holding a role at your company are filtered out. Employer trends come from the company's employee-count history, with the dates of the points compared.

## Example prompts

- "Here are 20 ex-employee profile URLs from our HRIS — which are boomerang candidates for acme.example?"
- "From this CSV of Acme alumni, which engineers left 6–24 months ago and now work somewhere that's shrinking?"
- "Check these Acme alumni for a re-hire campaign; only include people in the US and find their work emails."

## Credit estimate

| Scenario | Stored copies | Worst case (all live) |
|---|---|---|
| 10 alumni URLs, 5 employer checks (default) | 15–35 | 150+ |
| 20 alumni URLs, 5 employer checks | 25–65 | 250+ |
| Domain/name instead of company URL | +0 | +0 |
| Work email (opt-in) | +1 per shortlisted alum found | same |

Profiles looked up in the last 30 days are served from storage; a live fetch adds 9 credits. Long-career profiles can need 1–2 extra credits for additional work-history pages. Not-found lookups are free. `enrichlayer_credits_check` reads the remaining balance for free; the skill quotes the estimate, asks before spending, and reports the actual total.

## On v3

Profile verification, employer headcount trends and work emails work. Supply the alumni URLs, or let the skill find alumni with people search. Search cannot filter by leaving date, so some people it finds will fall outside the window.

## Output preview

```
| # | Alum | Role at Acme (left) | Current role @ employer | Employer 6m Δ | Priority |
|---|------|---------------------|-------------------------|---------------|----------|
| 1 | J. Doe | Senior Engineer (2025-03) | Staff Engineer @ globex.example | −8% (2026-06-01 → 2026-12-01) | HIGH |
```
