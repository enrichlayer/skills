---
name: talent-flow-report
description: Analyze where a company's recent hires came from (feeder companies) and where recent leavers went (destination companies), optionally by department, from a people search or a list of profile URLs the user supplies. Use when asked about "talent flow", "where do their people come from/go", "feeder companies", or "attrition destinations" for a company domain or company profile URL.
---

# Talent Flow Report

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Show a company's inbound feeders and outbound destinations from people who joined or left within a date window, verified from each profile's `experience[]`. The user supplies the people (profile URLs from an ATS/HRIS export, CRM export, or a list they collected), or the skill finds joiners and leavers with `enrichlayer_people_search` (see [Finding people](#finding-people)). It classifies each one, separates external hires from internal promotions, and aggregates the flows. Headcount context comes from `companySize.employeeCountOverTime` and `headcountGrowthMetrics`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `acme.example`) or company profile URL (skips resolution) |
| `company_name` | No | none | Helps pick the right match when resolving a name |
| `people` | Yes | — | Profile URLs or usernames (pasted list or CSV/CRM export) of people believed to have joined or left. Optional `direction` column (`joiner` / `leaver`) is a hint only; every profile is classified from `experience[]` |
| `window_months` | No | `12` | Movement window; `window_start = today − window_months` |
| `sample_size` | No | `25` | Max profiles looked up per direction hint (or 50 total for an unlabelled list); the rest are listed as not checked |
| `department` | No | none | Keywords matched locally against `experience[].title` and `jobFunction`, e.g. `engineer, developer, site reliability` |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds joiners and past employees when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (keep the match whose `domain.resolved` equals the domain) |
| `enrichlayer_company_search` | 0 | Name → company profile URL when only a name is given |
| `enrichlayer_company_enrich` | 1 (no sections needed) | `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count` for context |
| `enrichlayer_people_profile_enrich` | 1 per profile (no sections needed) | `experience[]` for feeder/destination and hire-type verification |
| `enrichlayer_results_more` | Same as the lookup that produced the cursor | Only if a profile's `experience[]` was left out of `data` |

Joiners are current employees with a role start in the window; leavers are past employees with a new role in the window (see [Finding people](#finding-people)). The skill does not guess names or open `relatedProfiles[]` as a substitute. 404s and errors are free.

Estimate (default 25 + 25 profiles, stored copies): company 1 + 50 profiles × 1 = **~51 credits**. Worst case if every record must be fetched live (+9 each): 51 × 10 = **~510**. 10 + 10 profiles → ~21 (worst case ~210). Profiles that turn out to be neither joiners nor leavers in the window are still charged. Quote the estimate and wait for confirmation (> 5 paid calls or > 20 credits).

## Workflow

1. Count the supplied profiles, dedupe them (normalize: lowercase, strip protocol, `www.`, query, trailing slash), cap at `sample_size` per direction, quote the estimate with the live-fetch worst case, and wait for confirmation. If no `people` list is given, resolve the company (step 2), then find joiners and leavers (see [Finding people](#finding-people)); do not continue with guessed people.
2. If a company profile URL was given, use it. Otherwise `enrichlayer_company_logo_search(q=<domain>)` and keep the match whose `domain.resolved` equals the domain; with only a name, `enrichlayer_company_search(q=<company_name>)` and say when several match. If nothing matches, stop (no credits spent) and ask for the company profile URL.
3. `enrichlayer_company_enrich(url=<company_url>)` for context: `companySize.employeeCount`, the `employeeCountOverTime[]` points nearest `window_start` and today (show each point's own `date`; never interpolate), `headcountGrowthMetrics.annualGrowthRate` / `trend`, and `jobs.count` (posting count only, no titles).
4. For each supplied profile: `enrichlayer_people_profile_enrich(profile=<url>)`. Treat a year-only `endDate` as approximate and label it `"approx (year-only)"`; a year-only end in the current year counts as inside the window. Match the target by `experience[].company.url` (normalize trailing slashes and `www.`); same-name companies are a different company. If `meta.experienceRestrictedOn` is set, mark the person "work history hidden" and skip them.
   - **Joiners — external hire vs internal promotion:** keep only people with an ongoing entry (no `endDate`) at the target URL whose `startDate` ≥ `window_start`. If the entry immediately before it is also at the target URL, it is an **internal promotion**: count it separately and exclude it from feeders. Otherwise it is an **external hire** and that prior employer (`company.name`, `company.url`) is the feeder.
   - **Leavers — mandatory still-employed check:** drop anyone who still has ANY ongoing entry at the target URL (internal movers). Keep those whose latest target entry has `endDate` ≥ `window_start`; the entry starting on/after that `endDate` is the destination (or `unknown`).
   - Anyone else (moved outside the window, never at the company) is listed as "outside window / no match", not counted.
5. Apply `department` keywords locally to the target-company `title` / `jobFunction` (joiners) or the last target-company title (leavers).
6. Aggregate counts per company; compute the median gap in days between previous end and new start (only where both dates have a month); list titles moving.
7. Summarise: top 3 feeders, top 3 destinations, net flow per company (joined-from − left-to), external hires vs internal promotions, the window covered, and how many supplied profiles were checked, classified, or excluded. State that results reflect the supplied list, not a census of the company's movements. Report the actual credit total from summed `creditCost` next to the estimate.

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the experience date.

### Finding people

Use this when no `people` list is given. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Joiners: `enrichlayer_people_search(filters={"currentRole": {"startDate": {"after": "<window start>"}, "company": {"name": "<company name>"}}}, pageSize=25)`
   - Leavers: `enrichlayer_people_search(filters={"pastRole": {"company": {"profileUrl": ["<company profile URL>"]}}, "currentRole": {"startDate": {"after": "<window start>"}}}, pageSize=25)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. For leavers the date is the start of the new role, so people with no new role are missed. Add `title` words for `department`. The people picked are a sample, not all moves: say so in the report. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Feeders:

| Feeder Company | Joiners | Example Titles | Latest Join Date |
|---|---|---|---|

Destinations:

| Destination Company | Leavers | Example Titles | Latest Leave Date |
|---|---|---|---|

JSON:
```json
{"company":{"url":"","domain":"","employeeCount":0,"employeeCountOverTime":[{"date":"YYYY-MM-DD","value":0}],"headcountGrowthMetrics":{"annualGrowthRate":0,"trend":""},"jobsCount":0},"window":{"from":"YYYY-MM","to":"YYYY-MM"},"feeders":[{"company":"","companyUrl":"","count":0,"titles":[]}],"destinations":[{"company":"","companyUrl":"","count":0,"titles":[]}],"net_flow":[{"company":"","net":0}],"input":{"supplied":0,"checked":0,"joiners":0,"leavers":0,"outside_window":0,"not_found":0,"history_hidden":0},"hire_type":{"external":0,"internal_promotion":0},"not_available_on_v3":[],"credits":{"estimate":0,"worst_case":0,"actual":0},"updatedAt":"YYYY-MM-DD"}
```

## Error Handling

- **No `people` list**: find joiners and leavers with a people search (see [Finding people](#finding-people)); do not guess people.
- **400**: bad parameter (e.g. malformed profile URL) — fix the input or skip that row and report it.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, report what finished and the credits used so far.
- **404**: company or profile not found (free) — ask for the company profile URL, or list the person as not found.
- **409**: fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age (not charged).
- **429**: back off 2s/4s/8s.
- **5xx**: retry once after 10s; else partial report.
- **Leaver still has an ongoing entry at the company**: drop it — internal move, not a departure.
- **Empty `experience[]` / no match**: say so plainly; do not infer flows from missing data.
