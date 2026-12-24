---
name: talent-pool-map
description: Profile the talent pool for a role and location, from a people search or supplied profiles — seniority mix, employer and city concentration, tenure, feeder schools and top skills — plus employer headcount, growth and open-posting counts. Counts matching profiles with a people search. Use when asked "map this talent pool", "where do these people work", "market map for X in Y from this list", or "talent landscape".
---

# Talent Pool Map

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

The skill counts and samples people for a role and place with `enrichlayer_people_search` (see [Finding people](#finding-people)), or maps a pool the user supplies (profile URLs or a CSV/ATS/CRM export): seniority mix, employer and city concentration, tenure, schools and skills from those profiles, plus headcount, growth and open-posting counts for the top employers from their company profiles. All shares are shares of the profiles looked at, not of the market.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `profiles` | No | — | Profile URLs or usernames, pasted or from a CSV/ATS/CRM export. When left out, the skill searches (see [Finding people](#finding-people)) |
| `role` | Yes | — | Labels the map and sets the fit test (step 3). A specific title ("data engineer") is matched by keyword against the primary title; a role category ("tech executive") needs a one-line inclusion rule stated before lookups |
| `country` | No | none | ISO alpha-2; flags profiles whose `location.country` differs |
| `city` / `region` | No | none | Location focus; out-of-area profiles are listed separately, not dropped silently |
| `sample_size` | No | `10` | How many of the supplied profiles to look up (max 25 per run without a second confirmation) |
| `skills` | No | `true` | Include `careerInsight` (+1 per profile) for skills and tenure figures; `false` = 1 credit per profile |
| `employers` | No | top 5 from sample | Company URLs or domains to profile for headcount, growth and `jobs.count` |
| `demand_check` | No | `false` | Adds `jobs.count` per employer to the summary; no extra calls (comes with the employer profile) |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds the pool for a role and place when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 base, +1 `careerInsight` when included; `activities` 0; +9 if fetched live | One call per sampled profile: `experience[]`, `education[]`, `location`, `careerInsight.skills`, `careerInsight.seniority` |
| `enrichlayer_company_enrich` | 1 base (no paid sections asked); +9 if fetched live | Employer signals: `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count` |
| `enrichlayer_company_logo_search` | 0 | Resolve an employer domain to its company URL (`domain.resolved` must equal the domain) |
| `enrichlayer_company_search` | 0 | Resolve an employer given by name; say when several match |
| `enrichlayer_results_more` | Same as the profile lookup that produced the cursor | Read `experience` when it was left out of a long answer (step 3) |

Estimate (defaults, stored copies), quoted as a range:
- Profiles: 10 × 2 (base + `careerInsight`) = 20
- `enrichlayer_results_more` allowance: up to one page per profile, same price as that profile's lookup = 0–20 (long executive histories often need it)
- Employer profiles: 5 × 1 = 5; a role-category fit rule (step 3) adds 1 per further employer whose `industries[]` must be checked
- → **~25–45 stored**. Without skills: **~15–25**. Lite (profiles only, no employers, no skills): **~10–20**. Worst case, every lookup and page fetched live (+9 each): **up to ~270**.

404s and errors are free. `enrichlayer_credits_check` reads the remaining balance for free; report the actual total from summed `creditCost`.

## Workflow

1. **Inputs.** If the user gave a role and place but no profiles, count the pool, then offer a sample (see [Finding people](#finding-people)). Do not guess profile URLs, build them from names, or treat `relatedProfiles[]` as a found pool.
2. Normalize the list (dedupe usernames, drop non-profile URLs), take the first `sample_size`, quote the estimate range with the live-fetch worst case, and wait for confirmation (> 5 paid calls or > 20 credits). If the user pre-approved a cap and the top of the stored range fits under it, put estimate, worst case and cap on the first line of the answer and proceed without waiting; if it does not fit, stop and ask.
3. **Profiles:** `enrichlayer_people_profile_enrich(profile=<url>, careerInsight="include")` for each (omit `careerInsight` when `skills=false`). Keep the default `maxAgeSeconds`. Stamp each with `meta.updatedAt`.
   - **Missing `experience`:** if `experience` is named in `more`, call `enrichlayer_results_more(cursor)` for that profile and read one page only; if the primary role is on it, stop. When pages remain unread, count other affiliations as `currentCompanies.length − 1`, flag "experience partly read" and set `experience_read` to `"partial"`. If the confirmed budget does not allow it, fall back to `jobTitle` + `currentCompanies`, resolve those names with `enrichlayer_company_search` (0 credits), and mark the profile "experience not read" in every row it affects.
   - Ongoing = `experience[]` entries with no `endDate`; a year-only `endDate` in the current or a future year is approximate ongoing, labelled `"approx (year-only)"`.
   - **Primary current role** = the ongoing entry whose `title` equals `jobTitle`, else the ongoing entry at the first `currentCompanies` employer. Use only the primary role for fit, seniority, tenure and employer ranking. Count all other ongoing entries as "other current affiliations (board, founder, advisory)", reported separately.
   - **Fit:** for a specific title, keyword-match the primary title. For a role category, state the rule and the industry list up front and apply it to every profile. Industries come from `enrichlayer_company_enrich` `industries[]`, matching **any** entry (not only `primary: true`). For "tech executive":
     - `fit` = exec bucket and any primary-employer `industries[]` entry is in the stated tech list;
     - `borderline` (kept in shares, reason listed) = exec bucket and another ongoing entry with exec-level `seniority` or title (founder, board, chair, CxO) is at a tech-industry employer;
     - `out` only when no ongoing role is at a tech employer.
     Each profile is `fit`, `borderline` or `out` (excluded from shares, listed with reason). Profiles outside `country` / `city` / `region` are `out` and listed.
4. **Seniority mix:** bucket each in-scope profile from the primary role. `experience[].seniority` first: `Owner`, `Executive`, `Chief X Officer (CxO)` → exec; other values by the keywords below. Else title keywords: junior (junior, associate, intern), senior, staff+ (staff, lead, principal), manager+ (manager, head, director), exec (founder, co-founder, owner, partner, CEO, president, chair, board, chief, VP, CxO abbreviations such as CTO/CFO/COO). Anything else is "untagged" — never present it as "mid". Report counts and share of the in-scope list.
5. **Employer concentration:** rank by primary-role `company.url` of in-scope (fit + borderline) profiles (normalize trailing slash and `www.`); same-name companies with different URLs stay separate. Take `employers` if given (resolve domains with `enrichlayer_company_logo_search(q=<domain>)`, names with `enrichlayer_company_search(q=<name>)`), else the 5 most common. If that yields fewer than requested, fill remaining slots by count of ongoing affiliations across all supplied profiles, labelled "affiliation, not primary", before any out-of-scope primary employer. Also report **employer reach**: profiles with any ongoing role at each profiled employer. Break ties by taking one employer per profile in supplied order, so the set covers as many people as possible. Resolve a missing URL with `enrichlayer_company_search(q=<name>)` and say when several match. List the tied employers not profiled.
6. **Employer signals:** `enrichlayer_company_enrich(url=<company url>)` per employer. Report `companySize.employeeCount` (all employee profiles, not role headcount), `companySize.range`, `headcountGrowthMetrics.annualGrowthRate` / `trend`, and with `demand_check` the `jobs.count`. `jobs.count` is a posting count only: no titles, so it cannot say how many openings are for `role`; 0 means none listed on the profile. For a past headcount use the `employeeCountOverTime[]` point nearest the wanted date and show its own date; never interpolate.
7. **City concentration:** group in-scope profiles by `location.city` (fall back to `location.rawLocationString`).
8. Aggregate the sample (directional only):
   - **Tenure**: mean and median months in the primary role = today − its `startDate` (year-only start = approx, label it); cross-check with `careerInsight.seniority.currentTenureYears` when present.
   - **Feeder schools**: count of `education[].school.name` (group by `school.url` when present). Exclude entries whose `degreeName` contains "Honorary" and report them as a separate count. Secondary schools (identifiable by name, e.g. "High School", "Lakeside School") are excluded and counted separately too.
   - **Top skills**: frequency count across profiles that returned `careerInsight.skills`, top 10; state how many profiles returned skills.
   - **Small in-scope set:** when in-scope is fewer than 3 or under half the supplied list, report every aggregate (seniority, employers, cities, tenure, schools, skills) in two columns, "in scope" and "all supplied", and lead the answer with the fit outcome plus the one-line rule change that would widen it.
9. Write 3–5 takeaways, leading with what the list shows (e.g. "Of 10 supplied profiles, 4 are senior; AlphaCo employs 3 of them and lists 12 open postings"), and give the pool count with its filters when it was searched, and state that market share is not measured.

Never fabricate signals or fields; small samples are directional — say so. Stamp every claim with `meta.updatedAt`.

### Finding people

Use this when `profiles` is empty, or to report the pool size. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Pool size (count only): `enrichlayer_people_search(filters={"location": {"countryCode": ["PT"], "city": ["Lisbon"]}, "currentRole": {"title": "ios (developer OR engineer)"}}, pageSize=0)`
   - Sample: `enrichlayer_people_search(filters={"location": {"countryCode": ["PT"], "city": ["Lisbon"]}, "currentRole": {"title": "ios (developer OR engineer)"}}, pageSize=25)`
   `pageSize=0` returns only `totalCount`; it uses one free result. Report it as "about N profiles match these filters", with the filters and date, not as the size of the market. The first page is not a random sample: say so. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 2 credits per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Per profile (one line each):

| Name | Primary title | Primary employer | Bucket | City | Tenure | `updatedAt` | Flags |
|---|---|---|---|---|---|---|---|
| A. Example | Staff Data Engineer | AlphaCo | staff+ | Toronto | 26 mo | 2026-11-02 | fit; +2 other affiliations |

Summary (one-line findings; no caveats in cells):

| Dimension | Finding | Basis |
|---|---|---|
| Pool size (market) | about <N> matching profiles, or not counted | — |
| Profiles mapped | 10 supplied, 8 fit, 1 borderline, 1 out | supplied list |
| Seniority mix | senior 4, staff+ 3, manager+ 2 (of 9) | primary-role seniority / title; all non-zero buckets |
| Top employers | AlphaCo (3; 1,240 employees, 12 open postings), BetaInc (2) | in-scope primary-role `company.url`, `companySize.employeeCount`, `jobs.count` |
| Employer reach | AlphaCo 4, BetaInc 2 | profiles with any ongoing role there |
| Top city | Toronto (7 of 9) | `location.city` |
| Median tenure | 26 months | primary role, 9 profiles |

**Data limits** (short bullets): profiles with "experience not read" or "partly read", approximate dates, borderline reasons, tied employers not profiled, honorary/secondary schools excluded.

JSON (`seniority`, `cities`, `schools`, `schools_excluded`, `skills`, `tenure_months` cover in-scope profiles; fill the `*_all_supplied` fields only when the small-sample rule triggers, else `null`):
```json
{"role":"","fit_rule":"","location":{"country":"","region":null,"city":null},"pool_size":null,"profiles_supplied":0,"profiles_in_scope":0,"profiles":[{"url":"","name":"","primary_title":"","primary_employer_url":"","bucket":"","city":"","tenure_months":null,"other_affiliations":0,"fit":"fit|borderline|out","reason":null,"experience_read":"full|partial|not read","updatedAt":""}],"employers":[{"name":"","url":"","basis":"primary|affiliation, not primary","profiles_in_scope":0,"profiles_supplied":0,"reach":0,"employeeCount":0,"annualGrowthRate":null,"trend":null,"jobs_count":null,"updatedAt":""}],"tied_employers_not_profiled":[],"cities":[{"name":"","count":0}],"seniority":{"junior":0,"senior":0,"staff_plus":0,"manager_plus":0,"exec":0,"untagged":0},"tenure_months":{"mean":0,"median":0},"schools":[{"name":"","count":0}],"schools_excluded":{"honorary":0,"secondary":0},"skills":[{"name":"","count":0}],"skills_profiles_returned":0,"cities_all_supplied":null,"seniority_all_supplied":null,"tenure_months_all_supplied":null,"schools_all_supplied":null,"schools_excluded_all_supplied":null,"skills_all_supplied":null,"estimate_credits":"","actual_credits":0}
```

## Error Handling

- **400**: bad parameter (malformed URL or username) — fix it or skip that entry and list it.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop and report what finished as a partial map.
- **404**: profile or company not found (free) — skip it and note the smaller sample.
- **409**: no fresh copy and the stored one is older than `maxAgeSeconds` (free) — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else partial map labelled partial.
- **No profiles supplied**: search by role and place (see [Finding people](#finding-people)); never invent pool data.
