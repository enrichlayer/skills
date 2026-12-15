# Credit Budget Planner

Know the cost before you spend. Describe any Enrich Layer workflow and get a step-by-step best/expected/worst credit estimate, compared against your live balance, plus concrete ways to make it cheaper. Costs **0 credits**.

## Example prompts

- "How many credits to find 200 VP Sales in Germany and get their work emails?"
- "I have 900 credits. How many of these 1,500 signups can I enrich with company data?"
- "Make this account-research workflow cheaper."

## Credit estimate

- 0 credits (only `enrich_credit_balance` is called)

## Output preview

| Step | Tool | Best | Expected | Worst |
|---|---|---|---|---|
| Profiles | `enrich_person_profile` | 200 | 200 | 200 |
| **Total** | | **200** | **920** | **1,400** |
