---
name: stealth-founder-radar
description: Detect people from chosen feeder companies or labs who recently started stealth or founder roles, and group likely co-founders by shared new-company URL (then start month and city). Use when asked for "stealth founders", "who just left X to start something", "founder radar", or "new startups from ex-X employees".
---

# Stealth Founder Radar

Surface recent stealth/founder role starts among alumni of specified feeder companies, with co-founder pairing.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `feeders` | Yes | — | Company names and/or company profile URLs |
| `country` | Yes | — | ISO alpha-2 |
| `window_start` | No | today − 6 months | `current_role_after` (YYYY-MM-DD) |
| `city` / `region` | No | none | Location filter |
| `radar_size` | No | `10` | Used as both search `page_size` and the number of profiles enriched — every URL paid for is opened |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_search` | 3 per URL returned | Discovery — **URLs only in MCP** (`results[].profile` is `null`); every kept URL needs a follow-up `enrich_person_profile` |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 more under `if-recent`) | Verify role, dates, feeder history, new-company URL |

Estimate (`radar_size=10`): 10 × 3 = 30 per search + 10 × 1 (`enrich_person_profile(..., use_cache="if-present")`, budgeted explicitly because search is URL-only) = 10 → **~40 credits** (optional `headline` pass: up to +40 more, enriching only new URLs). Confirm (> 20).

## Workflow

1. Normalise feeders: prefer URLs → `past_company_profile_url` (one search per URL if multiple); names → unquoted `past_company_name` boolean (`AlphaLab OR (Beta AND AI)`). Never wrap multi-word phrases in quotes — quoted phrases silently undercount in person search (live: 24 vs 307).
2. `enrich_credit_balance`; quote estimate; confirm.
3. Primary search: `enrich_person_search(country, past_company_name=..., past_company_profile_url=..., current_role_after=window_start, current_role_title="Stealth OR Founder OR Co-Founder OR Building", city, region, page_size="<radar_size>")` (omit filters not provided).
4. Optional second pass (user opt-in): same filters but `headline="stealth OR (building AND something) OR founder"` instead of `current_role_title`. Dedupe URLs.
5. Enrich every returned (deduped) URL: `enrich_person_profile(profile_url=..., use_cache="if-present")`.
6. Verify: clamp any future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"` (treat the role as current); current experience `starts_at` ≥ `window_start` and title/company contains stealth/founder terms; a prior experience at a feeder. Drop non-matches (log as `filtered`).
7. **Pairing** (in this order):
   - First group verified people by the normalized `company_linkedin_profile_url` of their current (`ends_at == null`) founder role. Two or more people sharing a new-company URL → "co-founders (shared company URL)", basis `company_url`.
   - Only for people with no new-company URL (e.g. "Stealth" with no company page), group by (start year-month, city). Groups of 2–4 → "possible co-founders", basis `inferred (month + city)`.
8. Signal score (0–10): founder/co-founder title 3; stealth/founder `starts_at` recency 3 (within 30 days 3, 31–90 days 2, older 0); feeder seniority (Senior/Staff/Lead/Director+) 2; feeder tenure ≥ 2 years 1; paired 1.

Never fabricate signals or fields; never assert a company exists or is funded unless returned. Stamp every claim with its API date.

## Output Format

| Name | New Role | New Company URL | Start (YYYY-MM) | City | Prior Feeder Role | Pair Group (basis) | Score | API Date |
|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"window_start":"YYYY-MM-DD","founders":[{"name":"","profile_url":"","new_title":"","new_company":null,"new_company_url":null,"starts_at":"YYYY-MM","city":null,"feeder":"","feeder_title":"","pair_group":null,"score":0}],"pairs":[{"group":"G1","start":"YYYY-MM","city":"","members":[],"basis":"company_url | inferred (month + city)"}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — skip headline pass, lower `radar_size`.
- **404**: profile missing — drop and note.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial list.
- **Empty search**: widen window or remove city with approval; report "no stealth starts found" rather than inventing.
