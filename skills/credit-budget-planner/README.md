# Credit Budget Planner

Know the cost before you spend. Describe any Enrich Layer workflow and get a step-by-step best/expected/worst credit estimate in v3 prices, with the stored-copy figure and the live-fetch worst case side by side, plus concrete ways to make it cheaper. Costs **0 credits**.

## Example prompts

- "How many credits to enrich these 200 profile URLs and get their work emails?"
- "I have 600 credits. Can I enrich 400 companies with funding data?"
- "Make this account-research workflow cheaper."

## Credit estimate

- 0 credits: the planner calls no tool.
- Example plan, 200 people from a CSV with work emails: about 368 credits expected from stored copies (200 best, 1,200 stored worst assuming up to 5 work emails per person), up to 3,000 if every profile has to be fetched live (+9 each). Base profile + `find_work_emails(limit=1)` caps it at 2 stored / 11 live per person; with full names + company domains, `find_work_emails(limit=1)` alone costs 0–1 per person with no live surcharge.
- With a stated budget, each route gets a verdict: fits even if live, fits only if served from storage, or does not fit.
- The planner only estimates: it never runs the plan, even when you give it real URLs or a budget.

## Prices it applies

- `get_person_profile`: 1 base; +1 per phone number, personal email or work email returned; +1 `socialLink` when returned; +1 `careerInsight`; +1 `developerProfile`; `activities` free
- `get_company_profile`: 1 base, which already includes headcount history, growth metrics, open-job count, similar companies and technologies; +1 each for `funding`, `exits`, `acquisitions`, `extra` when they return data; `activities` free
- +9 per profile fetched live (not looked up in 30 days, or a small `maxAgeSeconds`)
- `find_work_emails`: 1, 0 when not found; `validate_email`: 1
- `get_company_posts`, `search_companies`, `search_company_logos`: free
- `get_more`: priced like the lookup that produced it (post pages free)
- 404s and errors: free

## Output preview

| Step | Tool | Best | Expected | Worst (stored) | Worst (live) |
|---|---|---|---|---|---|
| Profiles + work email | `get_person_profile` | 200 | 320 | 1,200 | 3,000 |
| Fill email gaps | `find_work_emails` | 0 | 48 | — (inside row above) | — |
| **Total** | | **200** | **368** | **1,200** | **3,000** |

**On v3:** all per-call pricing and optimization works. There is no credit-balance tool, so the planner compares against a balance you tell it. Steps that relied on person search, employee lists, role lookup, job search, school profiles, reverse phone or filtered company search are flagged as not available yet and priced from the profile URLs, company domains or CSV export you supply instead.
