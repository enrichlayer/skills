---
name: breakout-startups
description: Rank a user-supplied list of young startups (names, domains, profile URLs, a CSV/CRM export, or the similar companies of a few seed startups) by dated 6-month headcount growth from Enrich Layer company profiles, with funding recency and open-job counts beside the score. Use when asked to "find breakout startups", "which of these startups are growing fastest", or "rank this sourcing list of rising startups". Filtered company discovery is not available on v3 yet.
---

# Breakout Startups

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Rank a bounded cohort of young companies and surface the ones whose growth is real, recent, and still accelerating.

**Reduced scope on v3:** v3 has no filtered company search (sector, city, founding year, size, funding) and no job search, so the user supplies the cohort. The skill does not discover the cohort itself: the user supplies the companies (names, domains, profile URLs or a CSV/CRM export), or 1–5 seed startups whose `similarCompanies[]` become the candidates. Ranking, HQ/age/size filters, headcount growth, funding recency and open-job counts all still work. A recent-hire sample and a contractor/intern check are available on request (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Company list | Yes, unless seeds are given | — | Names, domains, company profile URLs, or a CSV/CRM export with one of those columns |
| Seed companies | Instead of a list | — | 1–5 startups like the ones wanted; their `similarCompanies[]` become the candidates |
| Sector and/or city/country | No | — | Applied as filters on the supplied companies (`industries[]`, `categories[]`, `location`), not as a search |
| Founded after year | No | current year − 6 | Checked against `foundedYear` |
| Employee bounds | No | 11–500 | Checked against `employeeCount` from the free resolution step, then `companySize.range`; keep the 11 floor unless pre-seed is explicitly requested |
| Cohort size | No | 15 | Max companies profiled in one run; quote before going higher |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | Finds recent hires for the noise check when none are supplied (teasers only) | 0; each person returned uses one of the plan's free results |
| `enrichlayer_company_search` | `q=<company name>` | 0 |
| `enrichlayer_company_logo_search` | `q=<domain>` | 0 |
| `enrichlayer_company_enrich` (seeds) | `url` | 1 (+9 if fetched live) |
| `enrichlayer_company_enrich` (cohort) | `url`, `funding="include"`, `activities="include"` | 1 base + 1 when `funding` returns data; `activities` 0 (+9 if fetched live) |
| `enrichlayer_results_more` | `cursor` | Same as the profile call that produced it; only when `employeeCountOverTime` or `funding.rounds` was left out and the score needs it |

**Estimate (default cohort 15):** resolution 0 + 15 profiles × (1 base + 1 funding) = **~30 credits** on stored copies (15 when no company has funding on file). Worst case if every profile has to be fetched live: +9 each, **~165**. With seeds instead of a list: +1 per seed (3 seeds → ~33 total, worst case ~195). `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate, wait for confirmation, and report the actual total from the summed `creditCost`.

## Workflow

1. **Get the cohort.** If the user asked to "find" startups by sector/city/stage without a list, say: "Filtered company search is not available on v3 yet. Send a list of companies (names, domains, profile URLs or a CSV/CRM export) or 1–5 seed startups, and I'll rank them." Do not guess company names to fill the cohort.
2. **Resolve for free.** Names → `enrichlayer_company_search(q=<name>)`; pick by domain, location and size, and say when several match. Domains → `enrichlayer_company_logo_search(q=<domain>)`; keep the match whose `domain.resolved` equals the domain. Profile URLs are used as given. Unresolved entries are listed, not guessed.
   - **Free pre-filter:** drop results whose `location.country` differs from the target country or whose `employeeCount` is outside the employee bounds, and note how many were dropped, before any paid call.
3. **Seeds (instead of a list):** `enrichlayer_company_enrich(url=<seed url>)` per seed. Collect `similarCompanies[]` (dedupe by `url`, drop the seeds themselves). Their `location` has only `rawLocationString`: drop candidates whose text clearly names another country. These are suggestions, not matches; step 5 verifies them.
4. Cap the cohort at the cohort size, show the list and filters, quote the estimate (step above), and wait for confirmation.
5. For each company: `enrichlayer_company_enrich(url=..., funding="include", activities="include")`. Then filter on the profile (already paid, note each drop):
   - HQ: `location` with `type: "hq"` must match the target country/city when set.
   - Age: `foundedYear` ≥ founded-after year; a missing `foundedYear` is kept and labelled "founded: not on file".
   - Size: `companySize.range` overlaps the employee bounds.
   - Sector: `industries[]` / `categories[]` match when a sector was given.
6. **Growth.** From `companySize.employeeCountOverTime[]`: "now" = latest point; "then" = the point nearest today − 182 days. Show both points with their own dates; never interpolate. Growth% = (now − then) / then × 100. Skip companies with fewer than 10 employees at "then" (noisy base). With fewer than two points, mark "no headcount history", show `headcountGrowthMetrics.trend` / `velocity` as given, and rank them below companies with a measured growth.
7. **Noise filters** (flag, then demote):
   - *Sparse history*: the "then" point is more than 60 days from today − 182 days.
   - *Mismatch*: headcount up > 30% but `jobs.count` is 0 (say the company may recruit elsewhere).
   - *Rebrand/merge suspicion*: growth > 150% in 6m — verify with the user before ranking.
   - The contractor/intern skew and recent-hire checks run only on request, for the top-ranked companies (see [Finding people](#finding-people)). Otherwise say they were not run.
8. **Breakout score (0–100), identical for every company:** 6m headcount growth (80, linear from 0% → 0 to +100% → 80, capped) + a funding round dated in the last 18 months from `funding.summary.lastRoundDate` or `funding.rounds[].announcedDate` (20). Subtract 15 per noise flag. Show `jobs.count`, `funding.summary.totalFundingAmountUsd` and the latest `activities.posts[].publishedDate` beside the score as evidence.
9. Header line: **"Ranked N of M supplied companies"** (or "of M candidates from K seeds"), plus "D dropped: <reason>" per filter.

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the point's own date.

### Finding people

Use this only when the user asks for the contractor/intern skew or recent-hire check, on the top-ranked companies. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Recent hires: `enrichlayer_people_search(filters={"currentRole": {"startDate": {"after": "<date 6 months ago>"}, "company": {"name": "<company name>"}}}, pageSize=10)`
   - Contractors and interns (count only): `enrichlayer_people_search(filters={"currentRole": {"title": "intern OR contractor OR freelance", "company": {"name": "<company name>"}}}, pageSize=0)`
   - Everyone (count only): `enrichlayer_people_search(filters={"currentRole": {"company": {"name": "<company name>"}}}, pageSize=0)`
   `pageSize=0` returns only `totalCount`; each such search uses one free result. Company `name` can match other firms, so treat counts as approximate and check `currentRoles[].company.domain` on the hires returned. The teasers are enough for this check; look up a profile only if the user asks. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Rank | Company | Founded | HQ country | Employees (then → now, with dates) | 6m growth | Open jobs (`jobs.count`) | Last round | Flags | Score | As of |
|---|---|---|---|---|---|---|---|---|---|---|

Preceded by "Ranked N of M supplied companies" and followed by the filter set used and JSON:

```json
{"as_of": "YYYY-MM-DD", "source": "user list | similarCompanies of seeds", "filters": {}, "cohort_size": 0, "supplied_count": 0, "dropped": {"hq_mismatch": 0, "size": 0, "founded": 0, "sector": 0, "unresolved": 0}, "ranked": [{"name": "", "url": "", "foundedYear": 0, "hq_country": "", "employees_then": {"date": "", "value": 0}, "employees_now": {"date": "", "value": 0}, "growth_6m_pct": 0.0, "headcountGrowthMetrics": {"trend": null, "velocity": null}, "jobs_count": null, "funding": {"totalFundingAmountUsd": null, "lastRoundDate": null, "lastRoundType": null}, "flags": [], "score": 0, "updatedAt": ""}], "credits": {"estimate": 0, "actual": 0}}
```

Fields not on file are `null` and shown as "not on file", never 0.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. section not `"include"`, malformed URL) — fix the call; not charged. |
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits or no access — stop and return the ranking so far, marked partial, with credits used. |
| 404 | Company profile not found (free) — drop from cohort with a note. |
| 409 | Fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`; label the row with the data's age. Not charged. |
| 429 | Back off 2s/4s/8s; continue. |
| 5xx | Retry once; then leave the company's metrics null and note it. |
| No list or seeds given | Say filtered company search is not available on v3 yet; ask for a list or seeds. Make no paid calls. |
| Empty `funding` / missing `employeeCountOverTime` | Show "not on file", never 0. |
| Empty cohort after filters | Report it, list the drop reasons, and suggest loosening one filter at a time; never fill with guesses. |
