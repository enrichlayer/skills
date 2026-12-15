---
name: talent-pool-map
description: Map the talent pool for a role in a city or region — employer concentration, seniority mix, tenure, feeder schools, and top skills — from a credit-budgeted sample. Use when asked "how big is the talent pool for", "market map for X in Y", "where do these people work", or "talent landscape".
---

# Talent Pool Map

Estimate the shape of a local talent market for one role using Enrich Layer person search plus a sampled enrichment.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role` | Yes | — | Becomes `current_role_title` boolean |
| `country` | Yes | — | ISO alpha-2 |
| `city` / `region` | No | none | Location focus |
| `skills` | No | none | Optional `skills` filter |
| `search_cap` | No | `30` | URLs requested |
| `sample_size` | No | `12` | Profiles enriched |
| `demand_check` | No | `false` | Opt-in: sample hiring demand with `enrich_job_search` + `enrich_job_profile` (requires a numeric `geo_id`). |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_search` | 3 per URL returned | Pool discovery — **URLs + `total_result_count` only in MCP** (`results[].profile` is `null`) |
| `enrich_person_profile` | 1 with `use_cache="if-present"`, `extra="include"` +1, `skills="include"` +0 (+1 more under `if-recent`) | Mandatory follow-up for every sampled URL — the only source of seniority/tenure |
| `enrich_job_search` (opt-in) | 2 per page | Hiring demand: `len(job)`, or `"10+"` when `next_page_no` is present; retry once on 503 |
| `enrich_job_profile` (opt-in) | 2 each | `total_applicants` (competition), `seniority_level`, `employment_type` |

Estimate (defaults): 30 × 3 = 90 + 12 × 2 (`enrich_person_profile(..., use_cache="if-present")` follow-ups, budgeted explicitly because search returns no profile data) = 24 → **~114 credits**. Optional demand check: 2 + 3 × 2 = **+8**. Confirm (> 20). Offer a "lite" run (search 10, sample 6 → ~42).

## Workflow

1. Build `current_role_title` boolean (e.g. `"Data Engineer" OR "Analytics Engineer"`); show filters.
2. `enrich_credit_balance`; quote estimate; confirm.
3. `enrich_person_search(country, current_role_title, city, region, skills, page_size=search_cap)`. Record `total_result_count` as the full pool-size signal (the returned page is only `search_cap` URLs).
4. Randomly sample `sample_size` URLs (deterministic: every k-th URL, k = floor(returned / sample_size)).
5. `enrich_person_profile(profile_url=..., skills="include", extra="include", use_cache="if-present")` per sampled URL (+1 each, +1 for `extra`).
6. Aggregate:
   - **Employer concentration**: current employer counts; share of top 3.
   - **Seniority**: bucket current title — Intern/Junior, Mid, Senior, Lead/Staff/Principal, Manager+, Exec.
   - **Average tenure**: mean and median months in current role = today − `starts_at`. Treat a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) as current (clamp to today, label `"approx (year-only)"`).
   - **Demand vs supply (opt-in `demand_check`)**: `enrich_job_search(keyword=<role>, geo_id=<numeric geo_id>, when="past-month")`, then `enrich_job_profile(url=...)` on up to 3 listings for `total_applicants`. Report open roles (`len(job)` / `"10+"`) against `total_result_count`; parse `list_date` as `"YYYY-MM-DD"`. Never guess a `geo_id` from a city name.
   - **Feeder schools**: count of `education[].school`.
   - **Top skills**: frequency of `skills`, top 10.
7. Write 3–5 takeaways strictly from counts (e.g. "5 of 12 sampled work at 2 employers").

Never fabricate signals or fields; small samples are directional — say so. Stamp every claim with its API date.

## Output Format

| Dimension | Finding | Sample Basis |
|---|---|---|
| Top employers | AlphaCo (3), BetaInc (2) | 12 profiles |

JSON:
```json
{"role":"","location":{"country":"","region":null,"city":null},"urls_returned":0,"sample_size":0,"employers":[{"name":"","count":0}],"seniority":{"junior":0,"mid":0,"senior":0,"staff_plus":0,"manager_plus":0,"exec":0},"tenure_months":{"mean":0,"median":0},"schools":[{"name":"","count":0}],"skills":[{"name":"","count":0}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — offer lite run.
- **404**: sampled profile gone — replace with next URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial map labelled partial.
- **Empty search**: broaden title boolean or drop city with approval; never invent pool data.
