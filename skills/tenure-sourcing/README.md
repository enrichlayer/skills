# Tenure Sourcing

Find people at a target company who are likely at a natural move point — near 4-year vest completion, stuck in role, or past their usual tenure — weighted by whether the company is slowing. It searches the tenure band directly (current role started at least 30 months ago) instead of scoring whoever happens to be on a random employee page.

## Example prompts
- "Who on example.com's engineering team is near their 4-year mark?"
- "Timing-based sourcing for sales leaders at ExampleCorp."
- "Find data scientists at example.ai who might be open to a move."

## Credit estimate
~43–45 credits on Growth+ or ~47–49 on other plans (current headcount 1 + `at_date` snapshot 2 / 6, a 10-person person search 30, 10 profile checks 10, optional lookup 2). Headcount calls pass `use_cache="if-present"` + `coy_name_match="exclude"`; candidates are checked to still hold an active role at the company, and future year-only end dates are clamped. Confirmed before running.

## Output preview

| Rank | Name | Title | Company Tenure | Role Tenure | Score | Reasons |
|---|---|---|---|---|---|---|
| 1 | K. Park | Senior Engineer | 47 mo | 33 mo | 83 | 4-year vest completion window, no promotion |
