---
name: geo-expansion-radar
description: Checks a supplied list of companies for expansion into a target country or city with Enrich Layer — flags firms whose company profile lists no office there, scans their posts for mentions of the place, adds headcount growth and open-posting counts, and folds in job postings or local-staff profiles the user supplies (v3 has no job search by location or person search). Use when the user says "who is expanding into the UK", "companies hiring in Singapore without an office", or "new-market expansion signals" (EOR, payroll, international agencies, commercial real estate).
---

# Geo Expansion Radar

Find companies moving into a target geography where they have no office yet — the moment they need EOR, payroll, local agencies, or space.

**Reduced scope on v3:** v3 has no job search by location, no person search and no employee lists, so the skill cannot find postings in the target geo, count local staff or look up an expansion lead by itself. It checks each company's listed offices, scans its posts for the target place (free), and reports total open postings and headcount growth as context. Geo postings, local staff and leads come only from input the user supplies (a job-board export, profile URLs).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 1–20 domains or company profile URLs. The skill does not discover companies. |
| `target_country` | Yes | — | ISO alpha-2, e.g. `GB`, `DE`, `SG`. If the user names only a city that exists in several countries, ask. |
| `target_places` | No | country full name | Names to match in posts and supplied postings, e.g. `["United Kingdom", "UK", "London"]`. |
| `geo_postings` | No | — | User-supplied postings in the target geo (CSV or list: company, title, location, date) from a job board or ATS export. |
| `local_profiles` | No | — | User-supplied person profile URLs believed to work for a listed company in the target geo (local staff or expansion lead candidates). 1 credit each to verify. |
| `posts_window_days` | No | `180` | How far back post mentions count. |

A numeric location ID is not needed: no v3 tool takes one.

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed unquoted, sections as `"include"`.

| Step | Tool | Credits |
|---|---|---|
| 1 | `search_company_logos(q="<domain>")` (domains only) | 0 |
| 2 | `get_company_profile(url="<company_url>", activities="include")` | 1 per company (stored copy); `activities` free; +9 if fetched live |
| 3 | `get_company_posts(url="<company_url>", page=1, pageSize=50)` | 0 |
| 4 | `get_person_profile(profile="<profile_url>")` (only for `local_profiles`) | 1 per profile (stored copy); +9 if fetched live |

- Not available on v3 yet: job search by location, person search by company and country, employee lists. These steps are skipped unless the user supplies the data.
- Estimate: **1 credit per company** + **1 per supplied profile**. Domain resolution, posts and 404s are free. 20 companies = 20 credits; with 10 supplied profiles = 30 credits. Live-fetch worst case adds +9 per profile not refreshed in the last 30 days: 20 companies worst case = 200 credits.
- Quote the stored-copy estimate and the worst case, and wait for confirmation before more than five paid calls or above 20 credits.

## Workflow

1. **Validate the geography:** `target_country` must be an ISO alpha-2 code. A city alone that is ambiguous (e.g. "London" could be GB or CA) → ask which country. Build `target_places` from the country full name plus any cities the user gave. Quote the estimate and wait for confirmation.
2. **Resolve domains (free):** `search_company_logos(q="<domain>")`; keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. No match → list under `unresolved`.
3. **Profile:** `get_company_profile(url="<company_url>", activities="include")`. Read `location` (`type: "hq"`), `locations[]` (`country`, `countryFullName`, `city`, `type`), `companySize.range`, `companySize.employeeCount`, `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `lastComputedAt`), `jobs.count`, `meta.updatedAt`. Set `has_target_office` when any `locations[].country` equals `target_country`, or `countryFullName`/`city` matches `target_places`.
4. **Post mentions (free):** `get_company_posts(url="<company_url>", page=1, pageSize=50)`. Keep posts within `posts_window_days` whose `title` mentions a `target_places` name (word match, case-insensitive). Record count, latest `publishedDate` and up to 3 `url`s. Undated posts do not count toward the window.
5. **Geo hiring:** v3 cannot search postings by location. If `geo_postings` is supplied, count rows per company whose location matches `target_places`, keep the latest date and up to 3 titles, and label the source "user-supplied". Otherwise report `not checked (no job search by location on v3)`. `jobs.count` is the company's total open postings on its profile — show it as context, never as postings in the target geo.
6. **Local staff / lead (only `local_profiles`):** v3 cannot list employees or search people by country. For each supplied URL, `get_person_profile(profile="<profile_url>")`. Count it only if an `experience[]` entry with no `endDate` has a `company.url` matching the company (normalize trailing slash and `www.`) and `location.country` equals `target_country`. Report `verified_local_staff` as "at least N of M supplied", never as a headcount. Pick a lead from verified profiles by `title`/`seniority`/`isDecisionMaker`; never quote `about`. Without `local_profiles`, report `not checked (no person search on v3)` and do not guess names.
7. **Signal and rank:**
   - `NO OFFICE + GEO POSTINGS` — no target office, ≥ 1 supplied posting in the geo.
   - `NO OFFICE + POST MENTIONS` — no target office, ≥ 1 recent post naming the place.
   - `NO OFFICE (no geo evidence)` — no target office, nothing else found or checked.
   - `HAS OFFICE` — target listed in `locations[]`.
   Rank in that order; within a tier, higher `headcountGrowthMetrics.quarterlyGrowthRate` first. Stamp every claim with `meta.updatedAt`, a post's `publishedDate` or the supplied posting date. Sum `creditCost` for the actual total.

## Output Format

Target: `<target_country>` (`<target_places>`). Not checked on v3: geo job search, local staff search (unless supplied).

| Rank | Company | HQ | Office in target? | Geo postings (supplied) | Post mentions | Open postings (all geos) | Headcount trend | Verified local staff | Signal | Lead |
|---|---|---|---|---|---|---|---|---|---|---|

JSON:

```json
{"target": {"country": "", "places": []}, "companies": [{"name": "", "url": "", "hq_country": "", "has_target_office": false, "target_offices": [], "geo_postings": {"source": "user-supplied|not checked", "count": null, "latest_date": "YYYY-MM-DD", "sample_titles": []}, "post_mentions": {"count": 0, "latest_published_date": "YYYY-MM-DD", "urls": []}, "jobs_count_all_geos": null, "company_size_range": [], "headcount_growth": {"quarterlyGrowthRate": null, "annualGrowthRate": null, "trend": null, "lastComputedAt": ""}, "verified_local_staff": {"verified": null, "supplied": null}, "signal": "NO OFFICE + GEO POSTINGS|NO OFFICE + POST MENTIONS|NO OFFICE (no geo evidence)|HAS OFFICE", "lead": null, "as_of": "meta.updatedAt"}], "not_available_on_v3": ["job search by location", "person search", "employee list"], "unresolved": [], "credits_estimate": 0, "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| Missing or ambiguous `target_country` | Stop before spending; ask for the ISO country code. |
| User asks for geo postings or local staff without supplying them | Say v3 has no job search by location or person search; run the office and post checks; offer to use a postings export or profile URLs. Never treat `jobs.count` as geo postings. |
| 400 | Bad parameter (e.g. `pageSize` > 100, malformed URL) — fix and retry once; not charged. |
| 401 | Invalid key — reconnect; nothing charged. |
| 403 | Out of credits or no access — stop and return rows so far with the `creditCost` total. |
| 404 | Company or profile not found — free; drop and note. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh one — retry with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age; not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark the company `unknown (5xx)`; not charged. |
| No `search_company_logos` match for a domain | Free; list under `unresolved`. |
| No `locations[]` on file | Report `offices not on file`, not "no office"; signal from other evidence only. |
| Empty post archive | `0 post mentions`; continue. |
