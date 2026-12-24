---
name: credit-budget-planner
description: Estimate the Enrich Layer credit cost of a planned workflow before running it, at 0 credits, using v3 per-tool and per-section prices, stored-copy vs live-fetch worst case, and cheaper equivalents; compares against a stated budget or the live credit balance. Use when asked "how many credits will this cost", "can I afford this enrichment", "plan my credit budget", or "make this workflow cheaper".
---

# Credit Budget Planner

Price a planned Enrich Layer workflow call by call with v3 prices, compare it to a stated budget or the live balance, and suggest cheaper equivalents, spending zero credits. The only tool it calls is `enrichlayer_credits_check`, which is free. Steps that need a capability v3 does not have yet (job search, school profiles, reverse phone, filtered company search) are flagged as not available and priced only from the user-supplied input that replaces them.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `plan` | Yes | — | Workflow in words or steps (e.g. "enrich 200 people from this CSV of profile URLs, get work emails"). |
| `volumes` | No | inferred | Record counts per step; ask if not inferable. |
| `expected_match_rate` | No | `0.6` | Share of records where an optional section or email lookup returns data. Drives the expected column. |
| `items_per_record` | No | `1` | Contact items expected per person (phones, personal or work emails). The worst case uses `max(items_per_record, 5)`. |
| `freshness` | No | stored | `stored` (default `maxAgeSeconds`, 30 days) or `live` (small `maxAgeSeconds`, +9 per profile). |
| `budget` | No | — | Credits the user wants to spend. Without it, the balance from `enrichlayer_credits_check` is used. |

## Tools & Credit Budget

This skill calls only `enrichlayer_credits_check` (free) and spends **0 credits**. It prices the plan; it does not execute it.

v3 prices applied (10 tools on `https://mcp.enrichlayer.com/mcp`):

| Tool | Cost |
|---|---|
| `enrichlayer_people_profile_enrich` | 1 base. +1 `socialLink` when a GitHub, Facebook or X URL comes back; +1 per phone number, +1 per personal email, +1 per work email returned; +1 `careerInsight`; +1 `developerProfile`; `activities` 0. +9 when fetched live. |
| `enrichlayer_company_enrich` | 1 base (includes `companySize.employeeCountOverTime`, `headcountGrowthMetrics`, `jobs.count`, `similarCompanies`, `technologies`, `categories`). +1 each for `funding`, `exits`, `acquisitions`, `extra` only when that section comes back non-empty; `activities` 0. +9 when fetched live. |
| `enrichlayer_people_search` | 0 credits. Each person returned uses one of the plan's free results; `pageSize=0` returns only the count. Beta, with a low rate limit. |
| `enrichlayer_company_posts` | 0 (pages too). |
| `enrichlayer_company_search` | 0. |
| `enrichlayer_company_logo_search` | 0. |
| `enrichlayer_work_contact_find` | 1; 0 when the person is not found. |
| `enrichlayer_contact_validate` | 1. |
| `enrichlayer_credits_check` | 0. |
| `enrichlayer_results_more` | Same as the lookup that produced the cursor; 0 for `enrichlayer_company_posts` pages. |

- Errors (400, 401, 403, 404, 409, 429, 5xx) are never charged. A 404 on a profile lookup is free, so unknown URLs lower the real total; do not subtract them unless the user gives a miss rate.
- Live fetch: a profile not looked up in the last 30 days, or any call with a small `maxAgeSeconds`, adds +9 and can take up to 5 minutes. Whether a profile is served from storage cannot be known before the call, so every figure is quoted as stored / live (step 4).
- Every answer carries `creditCost`. If the plan is later run (separately confirmed), the actual total is the sum of `creditCost`, reported next to this estimate.

Not available on v3 yet (no tool, nothing to price): job search or job profiles, school profiles, reverse phone lookup, filtered company search (location, industry, size, founding year, funding), and headcount at an arbitrary past date. For these steps the planner states what the user must supply instead (profile URLs, company URLs or domains, a CSV or CRM export, seed companies) and prices only the v3 calls on that input.

**Per-record ceilings (stored copy / live):**

- Work email only, from full name + company domain: `enrichlayer_work_contact_find(full_name, domain, limit=1)` alone, 0–1 / 0–1 (no profile call, no live surcharge). The cheapest route when only a work email is needed.
- Person, base only: 1 / 10.
- Person with `workEmail="include"`: 1 + N / 10 + N, where N is every work address on file; this is uncapped, and people with several current roles can return 5–10.
- Person base + `enrichlayer_work_contact_find(full_name, domain, limit=1)`: 1–2 / 10–11, a hard cap.
- Company with `funding="include"`: 1–2 / 10–11.
- Company with all four paid sections: 1–5 / 10–14.
- Headcount history, open-job count, similar companies, technologies: inside the 1-credit company base; no extra call.

## Workflow

Never call any Enrich Layer tool except `enrichlayer_credits_check` in this skill, even when the user supplies real URLs, domains or a budget; URLs given "to price" are counted, not fetched. A stated budget is not approval to spend. End with the estimate and ask for confirmation; execution belongs to a separate turn or skill.

1. **Parse the plan** into ordered steps; map each to one v3 tool and the exact sections it needs, written as a call, e.g. `enrichlayer_people_profile_enrich(profile=<url>, workEmail="include")` or `enrichlayer_company_enrich(url=<url>, funding="include")`. If a step needs a capability v3 does not have, mark it "not available on v3 yet", say which input replaces it (e.g. "school profile → your CSV of alumni profile URLs", or full names + company domains when only work emails are needed), and price 0 for that step. Never invent a tool, guess inputs, or add paid calls to imitate it.
2. **Fill volumes:** per step, `calls` and items per call. Propagate counts (e.g. 200 profile URLs in the CSV → 200 profile calls; people with no work email from step 1 → `enrichlayer_work_contact_find` calls). When the target people are unknown, price finding them with `enrichlayer_people_search` at 0 credits and still price the target volume (e.g. 1 person × 4 companies = 4 profile calls + up to 4 `enrichlayer_work_contact_find`) as its own table rows, with the note "people from a search or a supplied list". Price any sample URLs as a separate labelled scenario, and run the budget check on the target plan. When gap fill is priced for profiles with no supplied domain, note that the domain comes from the profile's current company (`enrichlayer_company_logo_search`, 0 credits) and that the step is skipped if none resolves.
3. **Price each step** with `m = expected_match_rate`. Compute expected values unrounded, sum them, then round totals up to whole credits; show per-step expected values to one decimal at most, consistently.
   - Base per call: `calls × 1` in every column (profiles, `enrichlayer_work_contact_find` when found, `enrichlayer_contact_validate`).
   - Conditional sections (`funding`, `exits`, `acquisitions`, `extra`, `socialLink`): best 0, expected `calls × m`, worst `calls × 1` each.
   - Per-item sections (`phoneNumber`, `personalEmail`, `workEmail`): best 0, expected `calls × m × 1`, worst `calls × max(items_per_record, 5)`; label the 5 as an assumption, since items are uncapped.
   - Always-charged sections (`careerInsight`, `developerProfile`): `calls × 1` in every column.
   - `enrichlayer_work_contact_find` gap fill: expected calls = profile calls × (1 − m); expected credits = those calls × m; best 0. It runs only where `workEmail` returned nothing, so worst total per person = `max(1 + W, 2)` (W = worst-case email count); do not add gap-fill worst on top of the per-item worst.
   - Free tools and `activities`: 0.
   - `enrichlayer_results_more`: price each page like the original lookup; plan it only when the output needs the left-out list.
4. **Live-fetch worst case:** add `9 × profile calls` to the stored worst, and compute the minimum all-live cost (`profile calls × 10`). Stored vs live cannot be known before the call; for user-supplied profiles with no evidence of a lookup in the last 30 days, treat live as plausible and say so. If `freshness="live"` or a monitor plan uses `maxAgeSeconds=604800`, make live the main figure and say why.
5. **Budget check:** use the stated `budget`; without one, call `enrichlayer_credits_check` and use `creditBalance` (it can lag a few minutes behind the latest calls). Compare it to expected, stored worst, live worst and the minimum all-live cost, and give a three-state verdict per route: **fits even if live** (live worst ≤ budget), **fits only if served from storage** (stored worst ≤ budget < live worst), **does not fit** (stored worst > budget). Never lead with a stored-only "yes". When it does not fit, propose the largest volume that fits (`budget ÷ worst per record`, rounded down, stored and live). Every recommended route and next-step option quotes both worst figures (e.g. "capped: 8 stored / 44 live"). If the balance cannot be read, give totals only.
6. **Optimize:** list only optimizations that change this plan's totals, each with a numeric delta against the priced plan; omit tips that do not apply. Candidates:
   - Work email only, and the user can supply full name + company domain: skip `enrichlayer_people_profile_enrich` and use `enrichlayer_work_contact_find(full_name, domain, limit=1)`, 0–1 per person, no live surcharge. Offer this first when the user supplies domains.
   - Keep the default `maxAgeSeconds` (30 days) unless fresh data is required: saves up to 9 per profile.
   - Ask only for sections the output uses; `activities` is free, every other section is not.
   - For total funding only, `extra="include"` gives `funding.summary.totalFundingAmountUsd`; add `funding="include"` only when `funding.rounds[]` is needed.
   - Resolve names and domains with `enrichlayer_company_search(q=<name>)` or `enrichlayer_company_logo_search(q=<domain>)` at 0 before paid lookups; dedupe URLs and domains.
   - Read company posts with `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)` (0) instead of paging `activities` with `enrichlayer_results_more`.
   - Take headcount history from `companySize.employeeCountOverTime`, growth from `headcountGrowthMetrics`, open-posting counts from `jobs.count`, all inside the 1-credit company base.
   - When cost must be capped, fetch the base profile (1) and call `enrichlayer_work_contact_find(full_name, domain, limit=1)` (1 flat per call, 0 if not found), for a hard cap of 2 stored / 11 live per person. Use `workEmail="include"` only when all addresses are wanted.
   - Do not call `enrichlayer_contact_validate` on `enrichlayer_work_contact_find` candidates: they already carry `validity`. Addresses from `workEmail="include"` may carry no `validity` verdict; if the user needs verified addresses, add an optional row `enrichlayer_contact_validate` × addresses kept (1 each), or prefer `enrichlayer_work_contact_find`. Classify well-known free and disposable domains locally before any paid email call.
7. **Gate:** end with the estimate and ask the user to confirm it; running more than five paid calls or above 20 credits needs that explicit confirmation. Do not run the plan in this turn.

### Later, if the user separately confirms and runs the plan

Sum `creditCost` across answers and report the actual total next to the estimate (add `"actual": <sum of creditCost>` next to `totals`). Never state a balance you have not read with `enrichlayer_credits_check`.

## Output Format

Plan: "Enrich 200 people from a CSV of profile URLs and get work emails" (`m = 0.6`, 1 work email per person).

| # | Step | Tool | Calls | Best | Expected | Worst (stored) | Worst (live) | Notes |
|---|---|---|---|---|---|---|---|---|
| 0 | Find the 200 people | — | — | 0 | 0 | 0 | 0 | Not priced: the user's CSV of profile URLs is used. `enrichlayer_people_search` can also find people for 0 credits |
| 1 | Profiles + work email | `enrichlayer_people_profile_enrich` | 200 | 200 | 320 | 1,200 | 3,000 | `workEmail="include"`, +1 per work email returned, uncapped; worst assumes 5 per person |
| 2 | Fill email gaps | `enrichlayer_work_contact_find` | ≤ 200 (200 × 0.4 = 80 expected) | 0 | 48 (80 × 0.6) | — | — | Runs only where row 1 found no work email; inside row 1 worst (`max(1 + 5, 2)` = 6 per person). 0 when not found; candidates carry `validity` |
| | **Total** | | | **200** | **368** | **1,200** | **3,000** | Minimum all-live: 2,000 |

Budget stated by the user: 1,000. CSV URLs are user-supplied with no sign of a recent lookup, so live is plausible. Verdict for this route: **does not fit** (1,200 stored / 3,000 live; even the all-live minimum of 2,000 exceeds it). About 166 people fit at 6 each stored, 66 at 15 each live. Routes:
- If the CSV also has full names + company domains: `enrichlayer_work_contact_find(limit=1)` only, 0–200 stored / 0–200 live → **fits even if live**.
- Capped: base profile + `enrichlayer_work_contact_find(limit=1)`, 400 stored / 2,200 live → **fits only if served from storage**.

Confirm before anything runs.

```json
{
  "budget": { "credits": 1000, "source": "user-stated | live balance" },
  "not_available_on_v3": [{ "step": "Find open roles", "capability": "job search", "replaced_by": "user export of job postings" }],
  "steps": [
    { "step": "Profiles + work email", "tool": "enrichlayer_people_profile_enrich", "calls": 200, "best": 200, "expected": 320, "worst_stored": 1200, "worst_live": 3000, "assumption": "up to 5 work emails per person" },
    { "step": "Fill email gaps", "tool": "enrichlayer_work_contact_find", "calls": 200, "expected_calls": 80, "best": 0, "expected": 48, "worst_stored": 0, "worst_live": 0, "note": "only where workEmail returned nothing; inside step 1 worst" }
  ],
  "totals": { "best": 200, "expected": 368, "worst_stored": 1200, "worst_live": 3000, "min_all_live": 2000 },
  "verdict": "does not fit",
  "routes": [
    { "route": "enrichlayer_work_contact_find(limit=1) only, needs full names + domains", "worst_stored": 200, "worst_live": 200, "verdict": "fits even if live" },
    { "route": "base profile + enrichlayer_work_contact_find(limit=1)", "worst_stored": 400, "worst_live": 2200, "verdict": "fits only if served from storage" }
  ],
  "savings": [
    { "change": "enrichlayer_work_contact_find(limit=1) only instead of profiles", "worst_stored_saved": 1000, "worst_live_saved": 2800 },
    { "change": "base profile + enrichlayer_work_contact_find(limit=1) instead of workEmail=\"include\"", "worst_stored_saved": 800, "worst_live_saved": 800 }
  ],
  "requires_confirmation": true
}
```

## Error Handling

The planner calls no paid tool; these rows say how each error affects the priced plan when it is run.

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
| "How many credits do I have left?" | Call `enrichlayer_credits_check` and report `creditBalance`, noting it can lag a few minutes behind the latest calls. |
