# Tenure Sourcing

Find people at a target company who are likely at a natural move point — near a 4-year vesting cliff, stuck in role, or past their usual tenure — weighted by whether the company is slowing.

## Example prompts
- "Who on example.com's engineering team is near their 4-year mark?"
- "Timing-based sourcing for sales leaders at ExampleCorp."
- "Find data scientists at example.ai who might be open to a move."

## Credit estimate
~83–85 credits on Growth+ or ~87–89 on other plans (current headcount 1 + `at_date` snapshot 2 / 6, 10 enriched employees via `boolean_role_search` 80, optional lookup 2); `country` adds 30. Headcount calls pass `use_cache="if-present"` + `coy_name_match="exclude"`; the team list is post-filtered by company URL with `ends_at == null`, and future year-only end dates are clamped. Confirmed before running.

## Output preview

| Rank | Name | Title | Company Tenure | Role Tenure | Score | Reasons |
|---|---|---|---|---|---|---|
| 1 | K. Park | Senior Engineer | 47 mo | 33 mo | 83 | Cliff window, no promotion |
