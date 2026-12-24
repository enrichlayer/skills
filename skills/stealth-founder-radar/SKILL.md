---
name: stealth-founder-radar
description: Find or screen alumni of chosen feeder companies or labs for people who recently started stealth or founder roles, and group likely co-founders by shared new-company URL (then start month and city). Works from a people search or a supplied list of profile URLs. Use when asked for "stealth founders", "who just left X to start something", "founder radar", or "new startups from ex-X employees".
---

# Stealth Founder Radar

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Check alumni of specified feeder companies for recent stealth/founder role starts, with co-founder pairing. The candidates come from profile URLs the user supplies (a CSV/CRM export, an alumni list, or URLs they collected) or from `enrichlayer_people_search` (see [Finding people](#finding-people)); the skill verifies each one and finds the founders among them.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidates` | No | — | Profile URLs or usernames, pasted or from a CSV/CRM export. When left out, the skill searches (see [Finding people](#finding-people)) |
| `feeders` | Yes | — | Company names and/or company profile URLs |
| `window_start` | No | today − 6 months | Earliest new-role `startDate` (YYYY-MM-DD) |
| `country` | No | none | ISO alpha-2; local filter on `location.country` |
| `city` / `region` | No | none | Local filter on `location.city` / `location.state` |
| `radar_size` | No | all candidates | Cap on profiles looked up; every paid lookup is used in the output |
| `check_companies` | No | `false` | Opt-in: open each new-company URL to confirm it has a profile |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds people who left the feeder companies when none are supplied (teasers only) |
| `enrichlayer_company_search` | 0 | Resolve feeder names to company URLs |
| `enrichlayer_people_profile_enrich` | 1 per profile (stored copy, no sections); 404 free; +9 if fetched live | Verify current role, dates, feeder history, new-company URL |
| `enrichlayer_company_enrich` | 1 per company (no sections); +9 if fetched live | Optional (`check_companies`): confirm new company, `foundedYear`, `companySize.range` |
| `enrichlayer_results_more` | Same as the lookup (1 per page stored, 10 live) | When `experience` is named in `more`: read every page |

No sections are requested. Profiles with long experience lists (common for senior people) cost +1 per `enrichlayer_results_more` page. Quote the estimate as N, plus up to about N extra for long profiles, and the live worst case separately.

Estimate (`radar_size=10`): 10 × 1 = **10 credits** (stored copy), plus up to ~10 for `enrichlayer_results_more` pages on long profiles. Worst case if all 10 must be fetched live: 10 × 10 = 100 (live `enrichlayer_results_more` pages +10 each). Optional `check_companies` for 3 new-company URLs: +3 (worst case +30). Example list of 5 candidates: 5 credits, up to ~10 with paging, 50 live. Quote the estimate and wait for confirmation (more than five paid calls or above 20 credits). `enrichlayer_credits_check` reads the remaining balance for free; report the actual total from the summed `creditCost`.

## Workflow

1. **Candidates.** Take the user's profile URLs (dedupe, normalize trailing slashes and `www.`). If none are given, resolve the feeders (step 2), then search (see [Finding people](#finding-people)). Do not guess names or URLs.
2. **Feeders.** Company URLs as given; names → `enrichlayer_company_search(q="<name>")` (free). It returns up to 10 fuzzy matches: take the single result whose `companyName` equals the feeder name (case-insensitive). Ask only if there is no exact match or more than one. Show the resolved feeder URLs in the output.
3. **Quote.** Count candidates (capped at `radar_size`), quote the stored-copy estimate, the `enrichlayer_results_more` allowance and the live-fetch worst case; wait for confirmation.
4. **Look up** each candidate: `enrichlayer_people_profile_enrich(profile="<url>")` (no sections). Keep the default `maxAgeSeconds` (30 days) unless the user asks for fresher data. A 404 is free: drop and note. If `experience` is named in `more`, read every page with `enrichlayer_results_more` before verifying; entries are not date-ordered, so a current role can sit on any page. If the extra pages would exceed the approved budget, stop and ask; if declined, mark the candidate `incomplete`, not `filtered`.
5. **Verify** from the full `experience[]` (all pages read):
   - Current role: an entry with no `endDate`. A year-only `endDate` in a future year: treat as current and label `"approx (year-only)"`.
   - New role: current entry whose `startDate` ≥ `window_start` and whose `title` or `company.name` contains Stealth, Founder, Co-Founder, Founding, or Building. Advisor, board and investor titles do not count. `headline` with the same terms supports it but is not enough alone.
   - Feeder history: an earlier entry whose `company.url` matches a feeder URL (normalized). Same-name companies are different companies.
   - Location: apply `country` / `city` / `region` against `location.country`, `location.city`, `location.state`, if given.
   - Drop non-matches (log as `filtered` with the reason). Near misses (optional): candidates whose feeder `endDate` or founder `startDate` falls within 90 days before `window_start`; list them labelled "outside window".
6. **Optional company check** (`check_companies=true`, quoted first): `enrichlayer_company_enrich(url="<new company url>")` once per distinct URL. Report `name`, `foundedYear`, `companySize.range` as returned; never assert funding.
7. **Pairing** (in this order):
   - Group verified people by the normalized `experience[].company.url` of their current founder role. Two or more sharing a URL → "co-founders (shared company URL)", basis `company_url`.
   - Only for people with no new-company URL (e.g. "Stealth" with no company page), group by (start year-month, `location.city`). Groups of 2–4 → "possible co-founders", basis `inferred (month + city)`. Year-only start dates are not paired by month.
8. **Signal score (0–10):** founder/co-founder title 3; new-role `startDate` recency 3 (within 30 days 3, 31–90 days 2, older 0; year-only dates 0); feeder seniority (`experience[].seniority` or title Senior/Staff/Lead/Director+) 2; feeder tenure ≥ 2 years (from that entry's `startDate`/`endDate`) 1; paired 1.
9. **Leads beyond the list (optional, no paid calls by default):** `relatedProfiles[]` of verified founders can be listed as unverified suggestions with their `headline`. Look any of them up only if the user asks, quoting 1 credit each first.

Never fabricate signals or fields; never assert a company exists or is funded unless returned. Stamp every claim with `meta.updatedAt`.

### Finding people

Use this when `candidates` is empty. One search per feeder. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"pastRole": {"company": {"profileUrl": ["<feeder profile URL>"]}}, "currentRole": {"title": "(founder OR cofounder OR stealth OR building)", "startDate": {"after": "<window start>"}}}, pageSize=25)`.
   Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. The start date is that of the new role, which is what the radar needs. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Name | New Role | New Company URL | Start (YYYY-MM) | City | Prior Feeder Role | Pair Group (basis) | Score | Updated |
|---|---|---|---|---|---|---|---|---|

If no founders are verified, omit the founders table: lead with the one-line no-match verdict, then the filtered table (Profile, Reason, Updated). Always list resolved feeder URLs; add Near misses and `incomplete` candidates when present.

JSON:
```json
{"window_start":"YYYY-MM-DD","feeders":[{"name":"","url":""}],"founders":[{"fullName":"","profile_url":"","new_title":"","new_company":null,"new_company_url":null,"startDate":"YYYY-MM","city":null,"feeder":"","feeder_title":"","pair_group":null,"score":0,"updatedAt":"YYYY-MM-DD"}],"pairs":[{"group":"G1","start":"YYYY-MM","city":"","members":[],"basis":"company_url | inferred (month + city)"}],"filtered":[{"fullName":"","profile_url":"","reason":"","updatedAt":"YYYY-MM-DD"}],"incomplete":[{"fullName":"","profile_url":"","pages_read":0,"pages_total":0,"updatedAt":"YYYY-MM-DD"}],"near_misses":[{"fullName":"","profile_url":"","date":"YYYY-MM","reason":"outside window"}],"suggestions":[{"url":"","name":"","headline":"","verified":false}],"credits":{"estimate":0,"worst_case":0,"actual":0},"not_on_v3":[]}
```

## Error Handling

- **400**: bad URL or parameter — fix the input and retry once; otherwise skip and note.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, report what finished and the credits used so far.
- **404**: profile or company not found (free) — drop and note.
- **409**: fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`; label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else return the partial list.
- **No matches**: report "no stealth starts found among the people checked"; suggest a wider `window_start` or a larger list. Run no further search unless the user asks.
