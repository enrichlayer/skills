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
- `enrich_employee_count(url=..., use_cache="if-present")`: 1 credit; with `at_date` 2 per snapshot on Growth+, 6 on other plans (always pass `use_cache="if-present"` or `estimated_employee_count="include"` — omitting both returns HTTP 400 on `if-recent` accounts)
- `enrich_employee_search`: 10 per request + 6 per employee returned (URL-only), `enrich_profiles="enrich"` +1/employee, `resolve_numeric_id` +2/call
- `enrich_role_lookup`: 3 even when it returns `null` — budget an `enrich_employee_list(coy_name_match="exclude", ...)` role search instead
- `enrich_work_email`: 3 deducted upfront on the async 202 (refunded if not found); `enrich_disposable_email`: 0 but ~2 calls / 30s
- The job-count endpoint is excluded (unreliable 0/503 responses) — price `enrich_job_search` at 2 per page
- `enrich_credit_balance` lags 5–30 seconds behind charges; track a local running spend during batches
- `enrich_personal_email(email_validation="precise")`: +1 per email; `enrich_school_profile`: `use_cache="if-recent"` +1, `live_fetch="force"` +9
- `enrich_profile="enrich"`: +1 on company/person/role lookups and reverse email
- Worked example: 3 employees with `boolean_role_search` + `sort_by` + `country` = `10 + 50 + 3×(3 + 3 + 10 + 3)` = 117 credits (120 with `enrich_profiles="enrich"`)

## Output preview

| Step | Tool | Best | Expected | Worst |
|---|---|---|---|---|
| Profiles | `enrich_person_profile` | 200 | 200 | 200 |
| **Total** | | **200** | **920** | **1,400** |
