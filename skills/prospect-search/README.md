# Prospect Search

Person-first lead qualifier: give it a list of profile URLs (a CSV or CRM export works), and it verifies each person currently holds the target role, scores their employers against your ICP, and optionally finds work emails for the best fits. Shared employers are scored once.

**On v3:** role verification, ICP scoring of employers, work emails and related-profile suggestions work. Finding people by title, location or keywords does not: person search is not available on v3 yet, so you supply the profile URLs.

## Example prompts
- "Here are 10 VP Sales profile URLs from our CRM export — verify they're still in role and score their companies against our ICP (50–500 employees, Series A+)."
- "Qualify this CSV of Heads of RevOps in the UK; emails for the top 3."
- "Check which of these profiles are still Data Engineering Managers in Berlin and score their fintech employers."

## Credit estimate
10 people with 10 unique employers ≈ 30 credits on stored copies (10 to verify profiles at 1 each, up to 20 to score companies at 1 base + 1 funding, funding only when your ICP has a funding criterion). Long profiles add 1 each to read their full experience; people with several current matching roles have up to 3 employers scored (+2 each). Worst case if every profile has to be fetched live: +9 each, ≈ 210. Work emails are opt-in at 1 each for the top N (0 when the person is not found). Not-found profiles and errors cost nothing. Company size is scored from the employee count on the profile rather than the size band.

## Output preview

| Rank | Name | Title | Company | ICP score | Email | As of (person / company) |
|---|---|---|---|---|---|---|
| 1 | Jane Doe | VP Sales | Acme (acme.example) | 4/4 | found | 2026-11-02 / 2026-11-20 |
| 2 | John Roe | VP Sales | Globex (globex.example) | 3/3 (+1 unknown) | not_requested | 2026-10-15 / 2026-12-01 |
