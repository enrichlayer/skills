---
name: stealth-founder-radar
description: Detect people from chosen feeder companies or labs who recently started stealth or founder roles, and group likely co-founder pairs by start month and city. Use when asked for "stealth founders", "who just left X to start something", "founder radar", or "new startups from ex-X employees".
---

# Stealth Founder Radar

Surface recent stealth/founder role starts among alumni of specified feeder companies, with co-founder pairing and public technical footprint.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `feeders` | Yes | — | Company names and/or company profile URLs |
| `country` | Yes | — | ISO alpha-2 |
| `window_start` | No | today − 6 months | `current_role_after` (YYYY-MM-DD) |
| `city` / `region` | No | none | Location filter |
| `search_cap` | No | `20` | URLs per search |
| `profile_cap` | No | `10` | Profiles enriched |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_search` | 3 per URL returned | Discovery — **URLs only in MCP** (`results[].profile` is `null`); every kept URL needs a follow-up `enrich_person_profile` |
| `enrich_person_profile` | 1 with `use_cache="if-present"`, `extra="include"` +1 (+1 more under `if-recent`) | Verify role, dates, feeder history; `extra.github_profile_id` is usually `null` live — report it only when present, else `"not on file"` |

Estimate: 20 × 3 = 60 per search (+60 for optional `headline` pass) + 10 × 2 (`enrich_person_profile(..., extra="include", use_cache="if-present")`, budgeted explicitly because search is URL-only) = 20 → **~80 credits (~140 with headline pass)**. Confirm (> 20).

## Workflow

1. Normalise feeders: names → `past_company_name` boolean (`"AlphaLab" OR "BetaAI"`); URLs → `past_company_profile_url` (one search per URL if multiple).
2. `enrich_credit_balance`; quote estimate; confirm.
3. Primary search: `enrich_person_search(country, past_company_name=..., past_company_profile_url=..., current_role_after=window_start, current_role_title="Stealth OR Founder OR Co-Founder OR Building", city, region, page_size=search_cap)`.
4. Optional second pass (user opt-in): same filters but `headline="stealth OR \"building something\" OR founder"` instead of `current_role_title`. Dedupe URLs.
5. Cap to `profile_cap`; `enrich_person_profile(profile_url=..., extra="include", use_cache="if-present")`.
6. Verify: clamp any future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"` (treat the role as current); current experience `starts_at` ≥ `window_start` and title/company contains stealth/founder terms; a prior experience at a feeder. Drop non-matches (log as `filtered`).
7. **Pairing**: group verified people by (start year-month, city). Groups of 2–4 with distinct prior feeders or the same feeder → "possible co-founders"; label as inferred.
8. Signal score (0–10): founder/co-founder title 3; stealth/founder `starts_at` recency 3 (within 30 days 3, 31–90 days 2, older 0); feeder seniority (Senior/Staff/Lead/Director+) 2; feeder tenure ≥ 2 years 1; paired 1. `github_profile_id` carries no weight (consistently `null` live) — show it when present, else `"not on file"`.

Never fabricate signals or fields; never assert a company exists or is funded unless returned. Stamp every claim with its API date.

## Output Format

| Name | New Role | Start (YYYY-MM) | City | Prior Feeder Role | GitHub ID | Pair Group | Score | API Date |
|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"window_start":"YYYY-MM-DD","founders":[{"name":"","profile_url":"","new_title":"","new_company":null,"starts_at":"YYYY-MM","city":null,"feeder":"","feeder_title":"","github_profile_id":"not on file","pair_group":null,"score":0}],"pairs":[{"group":"G1","start":"YYYY-MM","city":"","members":[],"basis":"inferred"}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — skip headline pass, lower caps.
- **404**: profile missing — drop and note.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial list.
- **Empty search**: widen window or remove city with approval; report "no stealth starts found" rather than inventing.
