---
name: talent-shortlist
description: Rank candidates (a supplied list or CSV/ATS export, or people found by search) against a job description or role brief, verifying career progression, tenure, skills, school and feeder-company history with Enrich Layer profile enrichment, with an Advisory / Fractional preset for ex-operators of a feeder company. Use when asked to "rank these candidates", "build a shortlist from this list", "which of these engineers/designers/PMs fit this role", "verify these alumni", or "which of these are fractional CFO / advisor candidates from feeder company X".
---

# Talent Shortlist

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Convert a role brief plus a candidate list into a capped, credit-budgeted shortlist ranked by verified career progression, tenure, and skills, with a CSV tracker and opt-in outreach. The same chain covers alumni verification (school match from `education[]`) and the Advisory / Fractional preset (ex-operators of a feeder company who now hold active advisory or board roles).

The candidate pool comes from the user (profile URLs or usernames, a CSV/ATS export, referrals) or from `enrichlayer_people_search` (see [Finding people](#finding-people)); the skill enriches, verifies, and ranks it. Optional expansion uses `relatedProfiles[]` from the enriched profiles as unverified suggestions.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role_brief` | Yes | — | Job description, role title, or free-text brief |
| `candidates` | No | — | Profile URLs or usernames, or a CSV/ATS/CRM export with a profile URL column. When left out, the skill searches (see [Finding people](#finding-people)) |
| `country` / `state` / `city` | No | none | Checked locally against `location.country` / `location.state` (code or full name) / `location.city`; not a search filter. Say whether it is a hard requirement (filter) or a preference (tie-breaker); "prefer"/"ideally" = preference |
| `must_have_skills` | No | parsed from brief | Up to 5 skills matched against `careerInsight.skills` |
| `target_companies` | No | none | Company profile URLs or domains; matched against `experience[].company.url` |
| `school_filter` | No | none | School profile URL (preferred) or school name; matched against `education[].school.url` / `school.name` |
| `education_degree_name` | No | none | e.g. `MBA`; matched against `education[].degreeName` |
| `feeder_company` | No | none | Feeder company URL or domain (required by the Advisory / Fractional preset); resolve a domain with `enrichlayer_company_logo_search` (free) |
| `past_role_title` | No | none | Prior-title filter; the Advisory / Fractional preset defaults it to VP / Chief / Head / Director |
| `preset` | No | `none` | `none` / `advisory` (Advisory / Fractional Preset below) |
| `shortlist_size` | No | `10` | Max profiles enriched from the supplied list, in the user's order |
| `expand_related` | No | `false` | Offer `relatedProfiles[]` from enriched candidates as extra suggestions; each one verified costs a profile call |
| `contact_opt_in` | No | `none` | `none` / `work` / `work+personal` |
| `drafts_opt_in` | No | `false` | Generate outreach drafts |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds candidates for the brief when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 base, +1 `careerInsight` (skills, tenure), `activities` 0; +9 per profile fetched live | Enrich every candidate in the capped list |
| `enrichlayer_company_logo_search` | 0 | Resolve a feeder or target company domain to its profile URL |
| `enrichlayer_company_search` | 0 | Resolve a feeder or target company given by name |
| `enrichlayer_work_contact_find` | 1 (0 when the person is not found) | Opt-in `work` contact for confirmed top N |
| `enrichlayer_people_profile_enrich` with `personalEmail="include"` | 1 base + 1 per personal email returned | Opt-in `work+personal` only |
| `enrichlayer_results_more` | Observed 1 credit per `experience` page (base only); budget 1 × pages, quote 2 × pages as the upper bound | Page `experience[]` only, when it was left out of the answer |

Estimate (defaults, `shortlist_size=10`): 10 profiles × (1 base + 1 `careerInsight`) = **20 credits** from stored copies. Worst case if every profile must be fetched live: +9 each → **110 credits**. Paging, quoted as a separate line: long profiles (executives, 20+ roles) often leave `experience[]` out of the 24,000-byte answer; budget 1 credit per page (1 page per profile, up to 2 for executive briefs), upper bound 2 per page. Page `experience[]` only; never page `activities` or `relatedProfiles`. Say in the estimate that Activities will usually be `n/s` for long profiles (and always for VP+/C-level briefs, step 5). Company resolution is free. `expand_related`: +2 per suggestion verified (+9 each if live). Work-email opt-in: up to +1 per confirmed candidate. Personal-email opt-in: 1 + 1 per email returned per candidate.

Rules:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy estimate and the live-fetch worst case, and wait for explicit confirmation before more than five paid calls or above 20 credits.
- Use the default `maxAgeSeconds` (30 days); lower it only if the user asks for fresh data.
- A pre-approved credit cap counts as confirmation up to that cap. Still print the estimate first, state in both the estimate and the footer whether the live worst case including paging exceeds the cap, and stop and ask before any call that would cross it.
- Sum `creditCost` from every answer and report the actual total next to the estimate, including the observed `enrichlayer_results_more` charge per page.
- Do not request contact sections unless `contact_opt_in` is set. Never include `phoneNumber` in this skill.

## Workflow

1. **Parse the brief** into: target title variants, seniority, `must_have_skills`, location, and optional company/school/degree constraints. Show the parsed criteria to the user.
2. **Load the candidate pool** from `candidates`. Normalize URLs (lowercase, strip protocol, `www.`, query, trailing slash), dedupe, and cap at `shortlist_size` in the user's order. If no list is supplied, find candidates from the brief (see [Finding people](#finding-people)). Do not guess names or URLs.
3. **Resolve companies (free)**: for a feeder or target company given as a domain, `enrichlayer_company_logo_search(q="acme.example")`. Several rows can share `domain.resolved`; among them pick the row whose `companyName` equals the domain's brand label (microsoft.com → "Microsoft") and whose `linkedinUrl` slug matches it. If still tied take the higher `employeeCount`; if none matches by name, ask the user. Do not rely on result order or `domain.original`. By name, `enrichlayer_company_search(q="Acme")` and say when several match. Use the chosen `linkedinUrl` for `company.url` comparisons, and print the resolved company URLs with the parsed criteria.
4. **Quote the estimate** (stored copy, live worst case, paging line) and wait for confirmation.
5. **Enrich**: for each URL, `enrichlayer_people_profile_enrich(profile="<url>", careerInsight="include", activities="include")`; for VP+/C-level briefs pass `activities="exclude"` so `experience[]` is more likely to fit, and mark Activities `n/s` up front. Record `meta.updatedAt` as the data date. If `experience[]` was left out, page it with `enrichlayer_results_more` (see budget). If `meta.experienceRestrictedOn` is set, mark the work history as hidden. Check `location` against `country` / `state` / `city`: `match`, `unconfirmed` (not on file), or `outside`. A hard location requirement drops `outside` rows (listed in the footer); a preference only affects tie-breaks (step 7). A location on the primary current `experience[]` entry, when returned, may be cited as a labelled hint ("role location") but never changes `unconfirmed` to `match`.
   - **Primary current role:** the ongoing (no `endDate`) `experience[]` entry whose title and company match top-level `jobTitle` and `currentCompanies[0]`. If that does not resolve it, prefer ongoing entries whose title is not board / advisor / investor / trustee, then the most recent `startDate`. Never assume `experience[0]` is current. Report the count of other ongoing roles separately. If the only ongoing roles are board or investor roles, say so and score Role match on that basis.
   - **Founder / hybrid titles:** Founder/Co-Founder with an executive title (CEO, CTO, President) is operating. Founder combined only with Board/Chair, or Partner/LP/Investment Committee at an investment firm, is board/investor. Say which reading was applied in the Role cell.
   - **School match:** v3 has no school profiles, but a search can filter by `education.school` (see [Finding people](#finding-people)). Mark `VERIFIED` when `education[].school.url` matches the supplied school URL (or `school.name` matches a supplied name, labelled "by name"), and `education_degree_name` matches `degreeName` if given; otherwise `UNCONFIRMED`.
6. **Score** each candidate using only returned fields. If a component's source field is not on file, or was left out and not paged, mark it `n/s` (not scored) and exclude it from the denominator. Report `score` as points / `scorable_points`, normalised to 100, with a `scored_on` value (e.g. `70/100`). Never rank a candidate lower because a field is missing. When denominators differ, also compute `common_score`: points on only the components scorable for every candidate, out of their shared maximum (e.g. `40/60`).
   - Role match (0–25), from the primary current role's `title` and `seniority` / `jobFunction`: 25 = same function and seniority in an operating role; 15 = same seniority, adjacent function (e.g. CEO for a CTPO brief) or same function one level down; 5 = investor / board / other function.
   - Skills overlap (0–20): `careerInsight.skills` vs `must_have_skills`, matched case-insensitively, 4 pts per exact match; a close variant (e.g. SaaS for cloud computing) scores 2 and must be named in the Skills Match cell.
   - Career progression (0–25): `experience[]` shows rising seniority (e.g. Engineer → Senior → Staff/Lead → Manager+) in the brief's function — 25 for two or more step-ups, 15 for one, 5 for flat but relevant. Step-ups count fully only when the roles are in the brief's function (per `jobFunction`/title); rising seniority in an adjacent or general-management track is capped at 15 and labelled "adjacent-function progression". If, after excluding board/advisor/trustee/investor entries, `experience[]` has a single operating employer or entry, mark it `n/s` with the label "single operating entry on file, step-ups not verifiable", so thin data never lowers the score.
   - Employer caliber (0–10): count distinct target/feeder companies matched by `company.url` in any `experience[]` entry, past or current, in an operating (non-board/advisor) role — 10 for two or more, or for one held at VP+/CxO; 5 for one. Board or advisor seats count 5 at most and are labelled. Use an industry match (max 5) only when no target companies were supplied. Say in the evidence whether the match is current or past.
   - Activities (0–10): on-topic `activities.posts[]`, `activities.articles[]`, and `accomplishments.projects[]` — 2 each, max 10. `n/s` if `activities` was excluded or left out.
   - Tenure fit (0–10): months in the primary current role from its `startDate` to today (or `careerInsight.seniority.currentTenureYears`). IC/manager briefs: 18–48 months → 10, 12–17 or 49–72 → 5, else 0. VP+/C-level briefs: 24–120 months in the current operating role → 10, 12–23 or over 120 → 5, else 0. Never score tenure from a board, advisor or investor role: if the primary current role is one (no ongoing operating role), Tenure fit is 0, labelled "no current operating role". `n/s` only when `startDate` is not on file. A year-only `startDate` is approximate; label it `approx (year-only)`.
   - **No weight, bonus only:** `accomplishments.publications`, `accomplishments.patents`, and `certifications` are often missing. Show them as `"bonus"` when present, otherwise `"not on file"`; never penalize their absence.
   - **Never quote the person `about` text verbatim**; rely on `headline`, `experience[]`, and `activities.posts[]`.
7. **Rank** by `common_score` when denominators differ (normalised score otherwise, which then equals it); show the normalised score as a secondary column. Break ties in order: location (match > unconfirmed > outside, when a location was given), then a target-company match that is current and in an operating role, then the progression subscore, then the higher normalised score (more verified evidence), then the user's original order. If candidates tie on `common_score`, say in the first line that they are tied on verified data and name the tie-breaker that decided the order.
8. **Optional expansion** (`expand_related=true`): list `relatedProfiles[]` (`name`, `headline`, `location`, `url`) from the enriched candidates, deduped against the pool, as unverified suggestions. They are not ranked. Enrich only those the user picks, after quoting +2 each (+9 if live).

### Advisory / Fractional Preset (`preset=advisory`)

For "fractional CFO / advisor from feeder company" requests. Requires `feeder_company` and a supplied candidate list or a search for its past employees (see [Finding people](#finding-people)). Resolve a feeder domain with `enrichlayer_company_logo_search(q="acme.example")`.

- Keep a candidate only if BOTH hold (normalize URLs as above):
  - (a) **Real prior operator:** an `experience[]` entry whose `company.url` matches the feeder, with an `endDate`, whose `title` is VP / Chief / Head / Director level (or matches the supplied `past_role_title`).
  - (b) **Active advisory work:** at least one `experience[]` entry with no `endDate` whose `title` contains Advisor, Fractional, or Board — excluding `Financial Advisor`, `Wealth Advisor`, and `Customer Advisor` titles.
- Report the count of concurrent active (no `endDate`) advisory/board roles: several → established fractional practice; one plus a full-time operating job → limited availability.
- Score with the standard rubric, replacing Tenure fit with Operator seniority at the feeder (10 for Chief/VP, 5 for Head/Director).

9. **Opt-in contact** (only if requested, top N confirmed by user):
   - `work`: get the current employer's domain from `experience[].company.websiteUrl` or `enrichlayer_company_logo_search(q=<company name>)`, then `enrichlayer_work_contact_find(full_name="<fullName>", domain="acme.example", limit=3)`. Only `validity: "valid"` is confirmed; label `catchall` as unconfirmed. Not found costs 0.
   - `work+personal`: also `enrichlayer_people_profile_enrich(profile="<url>", personalEmail="include")` (1 base + 1 per email returned). Use addresses from `contactInformation.emails[]` with `type: "personal"`; drop any with `isDisposable: true`.
10. **Opt-in drafts**: 3–4 sentence messages citing one concrete, returned item (e.g. a specific role step-up or an on-topic post). No invented achievements.

Never fabricate signals or fields; if a field is missing, record `"not on file"` (and `n/s` for its score component). Stamp every claim with `meta.updatedAt` or the item's own date.

### Finding people

Use this when `candidates` is empty. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - build the filters from the brief: `enrichlayer_people_search(filters={"currentRole": {"title": "(machine learning) (researcher OR scientist)"}, "location": {"countryCode": ["GB"]}}, pageSize=25)`
   - Alumni of a feeder company: `enrichlayer_people_search(filters={"pastRole": {"company": {"profileUrl": ["<feeder profile URL>"]}}, "currentRole": {"title": "(fractional OR advisor OR consultant)"}}, pageSize=25)`
   Optional: `skills`, `education.school.name`, `education.degreeName`. Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Use must-haves as filters and score the rest on the profile. The search returns matches, not the best people: say so. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1–2 credits per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Always deliver the table, a subscores table (one row per candidate, one column per component, `n/s` never shown as 0) and the footer. CSV and JSON only when requested or when the pool is larger than 5.

| Rank | Name | Current Title @ Company | Common score | Score (scored on) | Location | Other ongoing roles | Target-company match | Evidence | Skills Match | Profile URL | Data Date |
|---|---|---|---|---|---|---|---|---|---|---|---|

Common score is shown only when denominators differ. Location is `match` / `unconfirmed` / `outside`. Other ongoing roles is a count. Evidence and Target-company match cells are capped at about 20 words each.

Footer: candidates supplied, enriched, filtered out (location / preset), not found; estimate vs actual credits (summed `creditCost`), with a separate paging line (`enrichlayer_results_more` pages and their credits); and a per-call list (tool, candidate, `creditCost`).

CSV tracker columns:
`rank,fullName,profile_url,current_title,current_company,other_ongoing_roles,common_score,score,scorable_points,role_match,skills_match,progression,employer_caliber,activities,tenure_fit,location_match,target_company_match,school_match,active_advisory_roles,bonus_fields,work_email,email_validity,updated_at,stage`

`bonus_fields` lists publications / patents / certifications on file. `stage` is `new` by default; the user updates it (`contacted`, `replied`, `interviewing`, `rejected`).

JSON per candidate:
```json
{"rank":1,"fullName":"","profile_url":"","common_score":"40/60","score":0,"scorable_points":100,"subscores":{"role":0,"skills":0,"progression":0,"employer_caliber":0,"activities":"n/s","tenure":0},"location_match":"match|unconfirmed|outside","target_company_match":"","evidence":[{"field":"experience","value":""}],"school_match":"VERIFIED|UNCONFIRMED|n/a","active_advisory_roles":null,"bonus_fields":{"publications":"not on file","patents":"not on file","certifications":"not on file"},"stage":"new","work_email":null,"email_validity":"not_requested","updated_at":"YYYY-MM-DD"}
```

## Error Handling

- **No candidate list**: find candidates with a people search (see [Finding people](#finding-people)); do not invent candidates or guess URLs.
- **400**: bad parameter (e.g. malformed URL) — fix the input or skip that row and log it.
- **401**: invalid/missing API key — stop and ask the user to reconnect the MCP server.
- **403**: out of credits or no access — stop, report what finished and the credits spent so far.
- **404**: profile not found (free) — skip candidate, log URL as `not_found`.
- **409**: fresh copy unavailable — retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: rate limited — back off (2s, 4s, 8s), then continue in smaller batches.
- **5xx**: upstream unavailable — retry once after 10s; otherwise return partial results labelled as partial.
- **Advisory preset without a feeder**: ask for the feeder company URL or domain; do not filter on current titles alone.
- **School given by name only**: match on `education[].school.name` and label matches "by name".
- **Work email `catchall` or not found**: report as unconfirmed / not found; never present it as deliverable.
