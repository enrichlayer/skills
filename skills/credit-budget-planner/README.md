# Credit Budget Planner

Know the cost before you spend. Describe any Enrich Layer workflow and get a step-by-step best/expected/worst credit estimate, compared against your live balance, plus concrete ways to make it cheaper. Costs **0 credits**.

## Example prompts

- "How many credits to find 200 VP Sales in Germany and get their work emails?"
- "I have 900 credits. How many of these 1,500 signups can I enrich with company data?"
- "Make this account-research workflow cheaper."

## Credit estimate

- 0 credits (only `enrich_credit_balance` is called)

## Surcharges it accounts for

- `enrich_employee_list`: `boolean_role_search` +10/call +3/employee; `sort_by` +50/call +10/employee; `country` +3/employee; `enrich_profiles="enrich"` +1/employee; `use_cache="if-recent"` +1 (Growth+) or +2/employee; `resolve_numeric_id` +2/call
- `enrich_employee_count(at_date=...)`: 2 credits per snapshot on Growth+, 6 on other plans
- `enrich_employee_search`: `country` +3/employee, `enrich_profiles="enrich"` +1/employee, `resolve_numeric_id` +2/call
- `enrich_personal_email(email_validation="precise")`: +1 per email; `enrich_school_profile`: `use_cache="if-recent"` +1, `live_fetch="force"` +9
- `enrich_profile="enrich"`: +1 on company/person/role lookups and reverse email
- Worked example: 3 employees with `boolean_role_search` + `sort_by` + `country` = `10 + 50 + 3×(3 + 3 + 10 + 3)` = 117 credits (120 with `enrich_profiles="enrich"`)

## Output preview

| Step | Tool | Best | Expected | Worst |
|---|---|---|---|---|
| Profiles | `enrich_person_profile` | 200 | 200 | 200 |
| **Total** | | **200** | **920** | **1,400** |
