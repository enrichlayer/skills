---
name: talent-pool-map
description: Map the talent pool for a role in a city or region — pool size, seniority mix, employer and city concentration from cheap count facets, plus tenure, feeder schools, and top skills from a small sample. Use when asked "how big is the talent pool for", "market map for X in Y", "where do these people work", or "talent landscape".
---

# Talent Pool Map

Measure a local talent market for one role with `page_size="1"` person-search count facets (`total_result_count`), plus a small enriched sample for qualitative detail.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role` | Yes | — | Becomes an unquoted grouped `current_role_title` boolean |
| `country` | Yes | — | ISO alpha-2 |
| `city` / `region` | No | none | Location focus for every facet |
| `cities` | No | none | Up to 5 cities to compare as count facets (3 credits each) |
| `employers` | No | top 5 from sample | Employer LinkedIn URLs to count as facets (3 credits each) |
| `skills` | No | none | Optional `skills` filter |
| `sample_size` | No | `10` | Profiles sampled for tenure, schools, and skills; used as both search `page_size` and the enrich count (`0` = counts only) |
| `demand_check` | No | `false` | Opt-in: sample hiring demand with `enrich_job_search` + `enrich_job_profile` (requires a numeric `geo_id`). |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_search` | 3 per URL returned | **Count facets** at `page_size="1"` (3 each; read `total_result_count`, ignore the URL) and one sample page — URLs only in MCP |
| `enrich_person_profile` | 1 with `use_cache="if-present"`, `skills="include"` +0 (+1 more under `if-recent`) | Follow-up for every sampled URL — tenure, schools, skills, current employer |
| `enrich_job_search` (opt-in) | 2 per page | Hiring demand: `len(job)`, or `"10+"` when `next_page_no` is present; retry once on 503 |
| `enrich_job_profile` (opt-in) | 2 each | `total_applicants` (competition), `seniority_level`, `employment_type` |

Estimate (defaults): pool count 3 + 5 seniority facets × 3 = 15 + sample search 10 × 3 = 30 + sample profiles 10 × 1 = 10 + 5 employer facets × 3 = 15 → **~73 credits**. Each city facet +3. Counts-only run (`sample_size=0`, employer facets from `employers` only): 3 + 15 + 3 × employers. Optional demand check: 2 + 3 × 2 = **+8**. Confirm (> 20).

## Workflow

1. Build an unquoted grouped `current_role_title` boolean (e.g. `(data AND engineer) OR (analytics AND engineer)`) — never wrap multi-word phrases in quotes (quoted phrases silently undercount live: 24 vs 307); show filters.
2. `enrich_credit_balance`; quote estimate; confirm.
3. **Pool size:** `enrich_person_search(country=<country>, current_role_title=<role>, city=<city>, region=<region>, skills=<skills>, page_size="1")` → `total_result_count` (omit filters not provided).
4. **Seniority facets** (same filters, `page_size="1"`, 3 each), `current_role_title` = `(<role>) AND (<bucket>)` for buckets: `(junior OR associate OR intern)`, `senior`, `(staff OR lead OR principal)`, `(manager OR head OR director)`, `(VP OR chief)`. Report each `total_result_count` and share of the pool; buckets can overlap and unmatched titles are "mid / untagged".
5. **Sample** (skip when `sample_size=0`): `enrich_person_search(country=<country>, current_role_title=<role>, city=<city>, region=<region>, skills=<skills>, page_size="<sample_size>")`, then `enrich_person_profile(profile_url=..., skills="include", use_cache="if-present")` for every returned URL. Current employer = the `experiences[]` entry with `ends_at == null`.
6. **Employer facets:** for each of `employers` (or the 5 most common current `company_linkedin_profile_url` values in the sample): `enrich_person_search(country=<country>, current_role_title=<role>, current_company_profile_url=<employer url>, city=<city>, page_size="1")` → employer headcount for the role and share of pool.
7. **City facets** (when `cities` is set): `enrich_person_search(country=<country>, current_role_title=<role>, city=<city>, page_size="1")` per city.
8. Aggregate the sample (directional only):
   - **Average tenure**: mean and median months in current role = today − `starts_at`. Treat a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) as current (clamp to today, label `"approx (year-only)"`).
   - **Feeder schools**: count of `education[].school`.
   - **Top skills**: frequency of `skills`, top 10.
   - **Demand vs supply (opt-in `demand_check`)**: `enrich_job_search(keyword=<role>, geo_id=<numeric geo_id>, when="past-month")`, then `enrich_job_profile(url=...)` on up to 3 listings for `total_applicants`. Report open roles (`len(job)` / `"10+"`) against the pool `total_result_count`; parse `list_date` as `"YYYY-MM-DD"`. Never guess a `geo_id` from a city name.
9. Write 3–5 takeaways, leading with facet counts (e.g. "2,140 in pool; 18% senior; AlphaCo employs 140"), then sample observations labelled as a sample.

Never fabricate signals or fields; small samples are directional — say so. Stamp every claim with its API date.

## Output Format

| Dimension | Finding | Sample Basis |
|---|---|---|
| Pool size | 2,140 | `total_result_count` |
| Senior share | 18% (385) | seniority facet |
| Top employers | AlphaCo (140), BetaInc (95) | employer facets |
| Median tenure | 26 months | 10-profile sample |

JSON:
```json
{"role":"","location":{"country":"","region":null,"city":null},"pool_total_result_count":0,"sample_size":0,"employers":[{"name":"","url":"","total_result_count":0}],"cities":[{"name":"","total_result_count":0}],"seniority":{"junior":0,"senior":0,"staff_plus":0,"manager_plus":0,"exec":0,"mid_untagged":0},"tenure_months":{"mean":0,"median":0},"schools":[{"name":"","count":0}],"skills":[{"name":"","count":0}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — offer a counts-only run (`sample_size=0`).
- **404**: sampled profile gone — skip it and note the smaller sample.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial map labelled partial.
- **Empty search**: broaden title boolean or drop city with approval; never invent pool data.
