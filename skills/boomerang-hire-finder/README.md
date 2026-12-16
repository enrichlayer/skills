# Boomerang Hire Finder

Finds former employees ("alumni") who left your company 6–36 months ago, have since grown into bigger roles elsewhere, and now work at companies whose headcount is flat or shrinking — the warmest re-hire candidates you have. Start from your own alumni list (1 credit per person) — or let the skill discover alumni by person search when you don't have one. Every alum is verified against their actual work history, so same-name companies and anyone still holding a role at your company are filtered out.

## Example prompts

- "Find boomerang hire candidates from acme.example who left in the last 3 years."
- "Which ex-Acme engineers left 6–24 months ago and now work somewhere that's shrinking?"
- "Here are 20 ex-employee LinkedIn URLs from our HRIS — which are boomerang candidates?"
- "Source our alumni for a re-hire campaign; only include people in the US and find their work emails."

## Credit estimate

| Scenario | Growth+ | Other plans |
|---|---|---|
| 10 alumni URLs you supply, 5 employer checks (default) | ~25 | ~45 |
| No alumni list: discover 10 by person search | ~55 | ~75 |
| Domain/name instead of URL | +2 | +2 |
| Work email (opt-in) | 3 per alum (refunded if not found) | same |

The skill always checks your balance first and asks before spending.

## Output preview

```
| # | Alum | Role at Acme (left) | Current role @ employer | Employer 6m Δ | Priority |
|---|------|---------------------|-------------------------|---------------|----------|
| 1 | J. Doe | Senior Engineer (2025-03) | Staff Engineer @ globex.example | −8% | HIGH |
```
