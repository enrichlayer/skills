---
name: geo-expansion-radar
description: Checks a supplied list of companies for expansion into a target country or city with Enrich Layer — flags firms whose company profile lists no office there, scans their posts for mentions of the place, adds headcount growth and open-posting counts, and folds in job postings or local-staff profiles the user supplies (v3 has no job search by location), and can search for local staff. Use when the user says "who is expanding into the UK", "companies hiring in Singapore without an office", or "new-market expansion signals" (EOR, payroll, international agencies, commercial real estate).
---

# Geo Expansion Radar

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Find companies moving into a target geography where they have no office yet — the moment they need EOR, payroll, local agencies, or space.

**Reduced scope on v3:** v3 has no job search by location, so the skill cannot find postings in the target geo. Local staff and an expansion lead come from supplied profile URLs or `enrichlayer_people_search` (see [Finding people](#finding-people)). It checks each company's listed offices, scans its posts for the target place (free), and reports total open postings and headcount growth as context. Geo postings come only from input the user supplies (a job-board export).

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
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| 1 | `enrichlayer_company_logo_search(q="<domain>")`, fallback `enrichlayer_company_search(q="<domain root>")` (domains only) | 0 |
| 2 | `enrichlayer_company_enrich(url="<company_url>", activities="include")` | 1 per company (stored copy); `activities` free; +9 if fetched live |
| 3 | `enrichlayer_company_posts(url="<company_url>", page=1..6, pageSize=50)` | 0 |
| 4 | `enrichlayer_people_profile_enrich(profile="<profile_url>")` (for `local_profiles` or picked people) | 1 per profile (stored copy); +9 if fetched live |

- Not available on v3 yet: job search by location. This step is skipped unless the user supplies the data.
- Estimate: **1 credit per company** + **1 per supplied profile**. Domain resolution, posts and 404s are free. 20 companies = 20 credits; with 10 supplied profiles = 30 credits. Live-fetch worst case adds +9 per profile not refreshed in the last 30 days: 20 companies worst case = 200 credits.
- Quote the stored-copy estimate and the worst case, and wait for confirmation before more than five paid calls or above 20 credits.

## Workflow

1. **Validate the geography:** `target_country` must be an ISO alpha-2 code. A city alone that is ambiguous (e.g. "London" could be GB or CA) → ask which country. Build `target_places` from the country full name plus any cities the user gave. Quote the estimate and wait for confirmation.
2. **Resolve domains (free):** `enrichlayer_company_logo_search(q="<domain>")`. Many tenants can share a domain (sites hosted on notion.so, vercel.com, etc.), so:
   a. Keep matches whose `domain.original` equals the input domain; among them prefer the one whose `companyName` matches the domain root (`vercel.com` → "Vercel" among hosted tenants), then the highest `employeeCount`. Use its `linkedinUrl`.
   b. No plausible match (e.g. `notion.so` returns only unrelated tenants) → `enrichlayer_company_search(q="<domain root>")` (free) and pick by name, domain and size.
   c. After step 3, confirm the profile's `websiteUrl` host (or `domain.resolved`) equals the input domain. If it differs, keep the candidate only when it came from `enrichlayer_company_search`, its `companyName` equals the domain root exactly, and either the host's root label equals the input's (`notion.so` → profile on `notion.com`) or the input domain appears in the profile's `aliases[]`. Mark it "matched by name; domain on file is <host>" in the row and in `resolution_note`; ask no confirmation question. Otherwise discard it and try the next candidate.
   d. List under `unresolved` only when both searches fail; name the candidates seen.
3. **Profile:** `enrichlayer_company_enrich(url="<company_url>", activities="include")`. Read `description`, `tagline`, `websiteUrl`, `location` (`type: "hq"`), `locations[]` (`country`, `countryFullName`, `city`, `type`), `companySize.range`, `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `lastComputedAt`), `jobs.count`, `meta.updatedAt`. Set `has_target_office` when any `locations[].country` equals `target_country`, or `countryFullName`/`city` matches `target_places`. If there is no target office but `description`/`tagline` says remote-first or distributed, or an `expansion-announced` post (step 4) names an office or hub there, show the office as "none listed (remote-first / profile may lag, as of `meta.updatedAt`)" instead of a plain No.
   **Headcount:** show `companySize.employeeCount` with `meta.updatedAt`. Use `annualGrowthRate` for trend. If quarterly and annual rates have opposite signs, or `employeeCountOverTime` has a single step change above ~20%, label the trend "series discontinuity, treat as unreliable" and do not rank on it.
4. **Post mentions (free):** `enrichlayer_company_posts(url="<company_url>", page=1, pageSize=50)`, then `page=2, 3, …` until the oldest `publishedDate` on a page is older than `posts_window_days`, the archive ends, or 6 pages are read. Keep posts within the window whose `title` mentions a `target_places` name (word match, case-insensitive); undated posts do not count. Classify each:
   - `expansion-announced` — office, hub, entity, new team, opening, "launching in" or "moving to" the place.
   - `expansion-hiring` — roles or hiring in the place, including the place in a list of hiring locations.
   - `incidental` — event or tour stop, customer story, list of cities.
   - `ambiguous` — cannot tell; rank with `incidental` and show the quote.
   "Coming to" / "starting in" counts as announced only when the same title names an office, hub, team, entity or hiring. If it names only an event, date, tour or tickets → `incidental`. If both → announced, quoting the words that name the office or hub.
   Record per type: count, latest `publishedDate`, up to 3 `url`s, and a short quote (≤ 15 words) from the best post. Record `scanned_back_to` (oldest date read); if the cap stopped the scan before the window start, report the count as "at least N".
5. **Geo hiring:** v3 cannot search postings by location. If `geo_postings` is supplied, count rows per company whose location matches `target_places`, keep the latest date and up to 3 titles, and label the source "user-supplied". Otherwise report `not checked (no job search by location on v3)`. `jobs.count` is the company's total open postings on its profile — show it as context, never as postings in the target geo. Absent → "not on file"; 0 → "0 on profile (roles on the company's own careers site are not counted)". Stamp it with the `jobs` section's own date if present, else `meta.updatedAt`, the same way in every row.
6. **Local staff / lead (on request):** use `local_profiles`, or search by company and country (see [Finding people](#finding-people)). For each supplied or picked person, `enrichlayer_people_profile_enrich(profile="<profile_url>")`. Count it only if an `experience[]` entry with no `endDate` has a `company.url` matching the company (normalize trailing slash and `www.`) and `location.country` equals `target_country`. Report `verified_local_staff` as "at least N of M checked", never as a headcount. Pick a lead from verified profiles by `title`/`seniority`/`isDecisionMaker`; never quote `about`. When the step was not asked for, report `not checked` and do not guess names.
7. **Signal and rank:**
   - `NO OFFICE + GEO POSTINGS` — no target office, ≥ 1 supplied posting in the geo.
   - `NO OFFICE + EXPANSION ANNOUNCED` — no target office, ≥ 1 `expansion-announced` post in the window.
   - `NO OFFICE + HIRING MENTION` — no target office, ≥ 1 `expansion-hiring` post, none announced.
   - `NO OFFICE + INCIDENTAL MENTION` — no target office, only `incidental` or `ambiguous` posts.
   - `NO OFFICE (no geo evidence)` — no target office, nothing else found or checked.
   - `HAS OFFICE` — target listed in `locations[]`.
   Rank in that order (announced always above hiring); within a tier, by count of that tier's post type, then most recent mention, then `annualGrowthRate` (skip when flagged unreliable). Stamp every claim with `meta.updatedAt`, a post's `publishedDate` or the supplied posting date. Sum `creditCost` for the actual total.

### Finding people

Use this when the user asks for local staff or an expansion lead and gave no `local_profiles`. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Count and sample of local staff: `enrichlayer_people_search(filters={"location": {"countryCode": ["<target_country>"]}, "currentRole": {"company": {"name": "<company name>"}}}, pageSize=5)`
   - Expansion lead: `enrichlayer_people_search(filters={"location": {"countryCode": ["<target_country>"]}, "currentRole": {"title": "(country manager) OR (general manager) OR (head OR vp OR director)", "company": {"name": "<company name>"}}}, pageSize=5)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. `totalCount` is people found with a location in the country, not a staff count: report it as "about N profiles", and not at all when the teasers show other companies. A count needs no profile lookup. Add `location.city` for a city target. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Lead with a one-line verdict per company, worded by its strongest class: announced → "Acme — announced entry into London: '<quote>' (`publishedDate`)"; hiring → "Initech — hiring in London, no office listed (may already have staff there): '<quote>' (`publishedDate`)"; otherwise "Globex — incidental mention only". Never write "likely entering" on hiring evidence alone.

Header: Target: `<target_country>` (`<target_places>`). Offices come from self-reported `locations[]` and can trail announcements. Not checked: geo job search (not available on v3), local staff (unless asked for).

| Rank | Company | HQ | Office in target? | Geo postings (supplied) | Post mentions (type, quote, scanned back to) | Open postings (all geos) | Headcount (annual trend) | Verified local staff | Signal | Lead |
|---|---|---|---|---|---|---|---|---|---|---|

Omit the Geo postings, Verified local staff and Lead columns when `geo_postings` / `local_profiles` were not supplied; the header line already says they were not checked. The Post mentions cell lists every non-zero type (e.g. "1 announced: '<quote>'; 4 incidental").

End after the table and at most 3 caveat bullets; offer a postings export or profile URLs in one line at most. Emit the JSON below only when the user asks for machine-readable output or supplies more than 5 companies (then keep unsupplied keys as `not checked`):

```json
{"target": {"country": "", "places": []}, "companies": [{"name": "", "url": "", "resolution_note": "", "hq_country": "", "has_target_office": false, "office_note": "", "target_offices": [], "geo_postings": {"source": "user-supplied|not checked", "count": null, "latest_date": "YYYY-MM-DD", "sample_titles": []}, "post_mentions": {"expansion_announced": {"count": 0, "latest_published_date": "", "quote": "", "urls": []}, "expansion_hiring": {"count": 0, "latest_published_date": "", "quote": "", "urls": []}, "incidental": {"count": 0, "latest_published_date": "", "quote": "", "urls": []}, "ambiguous": {"count": 0, "latest_published_date": "", "quote": "", "urls": []}, "count_is_lower_bound": false, "scanned_back_to": ""}, "jobs_count_all_geos": {"value": null, "as_of": ""}, "company_size_range": [], "employee_count": {"value": null, "as_of": ""}, "headcount_growth": {"quarterlyGrowthRate": null, "annualGrowthRate": null, "trend": null, "reliable": true, "lastComputedAt": ""}, "verified_local_staff": {"verified": null, "supplied": null}, "signal": "NO OFFICE + GEO POSTINGS|NO OFFICE + EXPANSION ANNOUNCED|NO OFFICE + HIRING MENTION|NO OFFICE + INCIDENTAL MENTION|NO OFFICE (no geo evidence)|HAS OFFICE", "lead": null, "as_of": "meta.updatedAt"}], "not_available_on_v3": ["job search by location"], "unresolved": [], "credits_estimate": 0, "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| Missing or ambiguous `target_country` | Stop before spending; ask for the ISO country code. |
| User asks for geo postings or local staff without supplying them | Say v3 has no job search by location; offer to use a postings export. Search for local staff (see [Finding people](#finding-people)) and run the office and post checks. Never treat `jobs.count` as geo postings. |
| 400 | Bad parameter (e.g. `pageSize` > 100, malformed URL) — fix and retry once; not charged. |
| 401 | Invalid key — reconnect; nothing charged. |
| 403 | Out of credits or no access — stop and return rows so far with the `creditCost` total. |
| 404 | Company or profile not found — free; drop and note. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh one — retry with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age; not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark the company `unknown (5xx)`; not charged. |
| No `enrichlayer_company_logo_search` match for a domain | Free; fall back to `enrichlayer_company_search(q="<domain root>")`; list under `unresolved` only if that fails too. |
| Hosted-site domain returns many tenants (e.g. vercel.com, notion.so) | Apply step 2a–c: `domain.original` match, name matches domain root, largest `employeeCount`, else `enrichlayer_company_search`; then confirm `websiteUrl` or keep a name match per 2c. Never stop at the first ambiguous list. |
| Post cap (6 pages) reached before window start | Report "at least N" and `scanned_back_to`. |
| No `locations[]` on file | Report `offices not on file`, not "no office"; signal from other evidence only. |
| Empty post archive | `0 post mentions`; continue. |
