---
name: credit-budget-planner
description: Estimate the Enrich Layer credit cost of a planned workflow before running it, at 0 credits, using v3 per-tool and per-section prices, stored-copy vs live-fetch worst case, and cheaper equivalents; compares against a balance the user states, since there is no balance tool. Use when asked "how many credits will this cost", "can I afford this enrichment", "plan my credit budget", or "make this workflow cheaper".
---

# Credit Budget Planner

Price a planned Enrich Layer workflow call by call with v3 prices, compare it to a budget the user states, and suggest cheaper equivalents, spending zero credits. On v3 there is no credit-balance tool, so the skill cannot read the live balance; it uses the figure the user gives. Steps that need a capability v3 does not have yet (person search, employee lists, role lookup, job search, school profiles, reverse phone, filtered company search) are flagged as not available and priced only from the user-supplied input that replaces them.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `plan` | Yes | — | Workflow in words or steps (e.g. "enrich 200 people from this CSV of profile URLs, get work emails"). |
| `volumes` | No | inferred | Record counts per step; ask if not inferable. |
| `expected_match_rate` | No | `0.6` | Share of records where an optional section or email lookup returns data. Drives the expected column. |
| `items_per_record` | No | `1` | Contact items expected per person (phones, personal or work emails) for the worst case. |
| `freshness` | No | stored | `stored` (default `maxAgeSeconds`, 30 days) or `live` (small `maxAgeSeconds`, +9 per profile). |
| `budget` | No | — | Credits the user says they have. Without it, report totals only and never claim a balance. |

## Tools & Credit Budget

This skill calls no tool and spends **0 credits**. It prices the plan; it does not execute it.

v3 prices applied (8 tools on `https://mcp.enrichlayer.com/mcp`):

| Tool | Cost |
|---|---|
| `get_person_profile` | 1 base. +1 `socialLink` when a GitHub, Facebook or X URL comes back; +1 per phone number, +1 per personal email, +1 per work email returned; +1 `careerInsight`; +1 `developerProfile`; `activities` 0. +9 when fetched live. |
| `get_company_profile` | 1 base (includes `companySize.employeeCountOverTime`, `headcountGrowthMetrics`, `jobs.count`, `similarCompanies`, `technologies`, `categories`). +1 each for `funding`, `exits`, `acquisitions`, `extra` only when that section comes back non-empty; `activities` 0. +9 when fetched live. |
| `get_company_posts` | 0 (pages too). |
| `search_companies` | 0. |
| `search_company_logos` | 0. |
| `find_work_emails` | 1; 0 when the person is not found. |
| `validate_email` | 1. |
| `get_more` | Same as the lookup that produced the cursor; 0 for `get_company_posts` pages. |

- Errors (400, 401, 403, 404, 409, 429, 5xx) are never charged. A 404 on a profile lookup is free, so unknown URLs lower the real total; do not subtract them unless the user gives a miss rate.
- Live fetch: a profile not looked up in the last 30 days, or any call with a small `maxAgeSeconds`, adds +9 and can take up to 5 minutes. The stored-copy estimate is the main figure; the live-fetch worst case is always stated next to it.
- Every answer carries `creditCost`. When the plan is run, the actual total is the sum of `creditCost`, reported next to this estimate.

Not available on v3 yet (no tool, nothing to price): person search, employee lists or employee search, role lookup, job search or job profiles, school profiles or student lists, reverse phone lookup, filtered company search (location, industry, size, founding year, funding), headcount at an arbitrary past date, and credit balance. For these steps the planner states what the user must supply instead (profile URLs, company URLs or domains, a CSV or CRM export, seed companies) and prices only the v3 calls on that input.

**Per-record ceilings (stored copy / live):**

- Person, base only: 1 / 10.
- Person with `workEmail="include"`: 1–2 / 10–11 (one work email assumed; +1 per extra address).
- Company with `funding="include"`: 1–2 / 10–11.
- Company with all four paid sections: 1–5 / 10–14.
- Headcount history, open-job count, similar companies, technologies: inside the 1-credit company base; no extra call.

## Workflow

1. **Parse the plan** into ordered steps; map each to one v3 tool and the exact sections it needs, written as a call, e.g. `get_person_profile(profile=<url>, workEmail="include")` or `get_company_profile(url=<url>, funding="include")`. If a step needs a capability v3 does not have, mark it "not available on v3 yet", say which input replaces it (e.g. "person search → your CSV of profile URLs"), and price 0 for that step. Never invent a tool, guess inputs, or add paid calls to imitate it.
2. **Fill volumes:** per step, `calls` and items per call. Propagate counts (e.g. 200 profile URLs in the CSV → 200 profile calls; people with no work email from step 1 → `find_work_emails` calls).
3. **Price each step** with `m = expected_match_rate`:
   - Base per call: `calls × 1` in every column (profiles, `find_work_emails` when found, `validate_email`).
   - Conditional sections (`funding`, `exits`, `acquisitions`, `extra`, `socialLink`): best 0, expected `calls × m`, worst `calls × 1` each.
   - Per-item sections (`phoneNumber`, `personalEmail`, `workEmail`): best 0, expected `calls × m × 1`, worst `calls × items_per_record`.
   - Always-charged sections (`careerInsight`, `developerProfile`): `calls × 1` in every column.
   - `find_work_emails`: best 0 (not found), expected `calls × m`, worst `calls`.
   - Free tools and `activities`: 0.
   - `get_more`: price each page like the original lookup; plan it only when the output needs the left-out list.
4. **Live-fetch worst case:** add `9 × profile calls` to the stored worst. If `freshness="live"` or a monitor plan uses `maxAgeSeconds=604800`, make that the main figure and say why.
5. **Budget check:** if the user stated a `budget`, compare it to expected, stored worst and live worst. When stored worst exceeds it, propose the largest volume that fits (`budget ÷ worst per record`, rounded down). Without a stated budget, say the balance cannot be read on v3 and give totals only.
6. **Optimize**, listing each saving with its credit delta:
   - Keep the default `maxAgeSeconds` (30 days) unless fresh data is required: saves up to 9 per profile.
   - Ask only for sections the output uses; `activities` is free, every other section is not.
   - For total funding only, `extra="include"` gives `funding.summary.totalFundingAmountUsd`; add `funding="include"` only when `funding.rounds[]` is needed.
   - Resolve names and domains with `search_companies(q=<name>)` or `search_company_logos(q=<domain>)` at 0 before paid lookups; dedupe URLs and domains.
   - Read company posts with `get_company_posts(url=<url>, page=1, pageSize=50)` (0) instead of paging `activities` with `get_more`.
   - Take headcount history from `companySize.employeeCountOverTime`, growth from `headcountGrowthMetrics`, open-posting counts from `jobs.count`, all inside the 1-credit company base.
   - Get work emails with `workEmail="include"` when the profile is already being fetched; use `find_work_emails` only for the gaps.
   - Do not call `validate_email` on `find_work_emails` candidates: they already carry `validity`. Classify well-known free and disposable domains locally before any paid email call.
7. **Gate:** state that running more than five paid calls or above 20 credits needs the user's explicit confirmation of the quoted estimate.
8. When the plan is run, sum `creditCost` across answers and report the actual total next to the estimate. Never claim a remaining balance.

## Output Format

Plan: "Enrich 200 people from a CSV of profile URLs and get work emails" (`m = 0.6`, 1 work email per person).

| # | Step | Tool | Calls | Best | Expected | Worst (stored) | Worst (live) | Notes |
|---|---|---|---|---|---|---|---|---|
| 0 | Find the 200 people | — | — | 0 | 0 | 0 | 0 | Person search is not available on v3 yet; uses the user's CSV of profile URLs |
| 1 | Profiles + work email | `get_person_profile` | 200 | 200 | 320 | 400 | 2,200 | `workEmail="include"`, +1 per work email returned |
| 2 | Fill email gaps | `find_work_emails` | ≤ 200 (≈ 80 expected) | 0 | 48 | 200 | 200 | 0 when not found; candidates carry `validity` |
| | **Total** | | | **200** | **368** | **600** | **2,400** | |

Budget stated by the user: 1,000 → expected and stored worst fit; live worst exceeds it by 1,400. At live worst (12 per person) about 83 people fit. Keep the default `maxAgeSeconds` to stay near the stored figure.

```json
{
  "budget": { "credits": 1000, "source": "user-stated" },
  "not_available_on_v3": [{ "step": "Find the 200 people", "capability": "person search", "replaced_by": "user CSV of profile URLs" }],
  "steps": [
    { "step": "Profiles + work email", "tool": "get_person_profile", "calls": 200, "best": 200, "expected": 320, "worst_stored": 400, "worst_live": 2200 },
    { "step": "Fill email gaps", "tool": "find_work_emails", "calls": 200, "best": 0, "expected": 48, "worst_stored": 200, "worst_live": 200 }
  ],
  "totals": { "best": 200, "expected": 368, "worst_stored": 600, "worst_live": 2400 },
  "savings": [{ "change": "keep default maxAgeSeconds instead of a live fetch", "credits_saved": 1800 }],
  "requires_confirmation": true
}
```

After a run, add `"actual": <sum of creditCost>` next to `totals`.

## Error Handling

The planner calls no tool; these rows say how each error affects the priced plan when it is run.

| Condition | Action |
|---|---|
| 400 | Bad parameter or identifier in a planned call: fix the call; not charged. |
| 401 | Invalid or missing key: the plan cannot run; the estimate still stands. |
| 403 | Out of credits or no access: stop, report what finished and the summed `creditCost` so far. |
| 404 | Profile not found: free; lowers the actual total below the estimate. |
| 409 | Fresh copy could not be fetched and the stored one is older than `maxAgeSeconds`: not charged; retry later or accept the stored copy (`maxAgeSeconds` ≥ `cachedProfileAgeSeconds`), which stays at the stored price. |
| 429 | Back off 1s/2s/4s and retry; not charged. |
| 5xx | Retry once; not charged. Report the step as incomplete if it fails again. |
| Step needs a missing v3 capability | Say it is not available on v3 yet, name the user-supplied input that replaces it, price 0 for it. |
| "How many credits do I have left?" | There is no credit-balance tool on v3; ask the user for their balance and never state one. |
