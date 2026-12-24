# Credit Budget Planner

Know the cost before you spend. Describe any Enrich Layer workflow and get a step-by-step best/expected/worst credit estimate in v3 prices, with the stored-copy figure and the live-fetch worst case side by side, plus concrete ways to make it cheaper. Costs **0 credits**.

## Example prompts

- "How many credits to enrich these 200 profile URLs and get their work emails?"
- "I have 600 credits. Can I enrich 400 companies with funding data?"
- "Make this account-research workflow cheaper."

## Credit estimate

- 0 credits: the planner only calls the free balance check.
- Example plan, 200 people from a CSV with work emails: about 368 credits expected from stored copies (200 best, 1,200 stored worst assuming up to 5 work emails per person), up to 3,000 if every profile has to be fetched live (+9 each). Base profile + `enrichlayer_work_contact_find(limit=1)` caps it at 2 stored / 11 live per person; with full names + company domains, `enrichlayer_work_contact_find(limit=1)` alone costs 0–1 per person with no live surcharge.
- With a stated budget, each route gets a verdict: fits even if live, fits only if served from storage, or does not fit.
- The planner only estimates: it never runs the plan, even when you give it real URLs or a budget.

## Prices it applies

- `enrichlayer_people_profile_enrich`: 1 base; +1 per phone number, personal email or work email returned; +1 `socialLink` when returned; +1 `careerInsight`; +1 `developerProfile`; `activities` free
- `enrichlayer_company_enrich`: 1 base, which already includes headcount history, growth metrics, open-job count, similar companies and technologies; +1 each for `funding`, `exits`, `acquisitions`, `extra` when they return data; `activities` free
- +9 per profile fetched live (not looked up in 30 days, or a small `maxAgeSeconds`)
- `enrichlayer_work_contact_find`: 1, 0 when not found; `enrichlayer_contact_validate`: 1
- `enrichlayer_company_posts`, `enrichlayer_company_search`, `enrichlayer_company_logo_search`: free
- `enrichlayer_results_more`: priced like the lookup that produced it (post pages free)
- 404s and errors: free

## Output preview

| Step | Tool | Best | Expected | Worst (stored) | Worst (live) |
|---|---|---|---|---|---|
| Profiles + work email | `enrichlayer_people_profile_enrich` | 200 | 320 | 1,200 | 3,000 |
| Fill email gaps | `enrichlayer_work_contact_find` | 0 | 48 | — (inside row above) | — |
| **Total** | | **200** | **368** | **1,200** | **3,000** |

**On v3:** all per-call pricing and optimization works. `enrichlayer_credits_check` reads the remaining balance for free; the planner compares against it, or against a budget you give. Finding people with `enrichlayer_people_search` is priced at 0 credits (it uses the plan's free results). Steps that relied on job search, school profiles, reverse phone or filtered company search are flagged as not available yet and priced from the inputs you supply instead, such as company domains or a CSV export.
