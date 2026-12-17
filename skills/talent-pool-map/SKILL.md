---
name: talent-pool-map
description: Profile a user-supplied set of candidate profiles for a role and location — seniority mix, employer and city concentration, tenure, feeder schools and top skills — plus employer headcount, growth and open-posting counts. Market-wide pool size is not available on v3 yet (no person search). Use when asked "map this talent pool", "where do these people work", "market map for X in Y from this list", or "talent landscape".
---

# Talent Pool Map

**Reduced scope on v3.** v3 has no person search, so the skill cannot count everyone holding a role in a city or pull a sample itself. It maps a pool the user supplies (profile URLs or a CSV/ATS/CRM export): seniority mix, employer and city concentration, tenure, schools and skills from those profiles, plus headcount, growth and open-posting counts for the top employers from their company profiles. All shares are shares of the supplied list, not of the market.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `profiles` | Yes | — | Profile URLs or usernames, pasted or from a CSV/ATS/CRM export. Replaces the search step v3 does not have |
| `role` | Yes | — | Used to label the map and to flag supplied profiles whose `jobTitle` / current `experience[].title` does not match |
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
| `get_person_profile` | 1 base, +1 `careerInsight` when included; `activities` 0; +9 if fetched live | One call per sampled profile: `experience[]`, `education[]`, `location`, `careerInsight.skills`, `careerInsight.seniority` |
| `get_company_profile` | 1 base (no paid sections asked); +9 if fetched live | Employer signals: `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count` |
| `search_company_logos` | 0 | Resolve an employer domain to its company URL (`domain.resolved` must equal the domain) |
| `search_companies` | 0 | Resolve an employer given by name; say when several match |

Estimate (defaults, stored copies): 10 profiles × 2 (base + `careerInsight`) = 20 + 5 employer profiles × 1 = 5 → **~25 credits**. Without skills: 10 × 1 + 5 = **~15**. Lite (profiles only, no employers, no skills): **~10**. Worst case, every lookup fetched live: +9 each → 15 × 9 = **+135 (~160 total)**. 404s and errors are free. Quote the estimate and wait for confirmation (> 5 paid calls or > 20 credits). There is no balance check; report the actual total from summed `creditCost`.

## Workflow

1. **Inputs.** If the user gave a role and place but no profiles, say plainly: "Counting the talent pool for a role in a location needs person search, which v3 does not have yet." Ask for profile URLs or an export instead. Do not guess profile URLs, build them from names, or treat `relatedProfiles[]` as a found pool.
2. Normalize the list (dedupe usernames, drop non-profile URLs), take the first `sample_size`, quote the estimate with the live-fetch worst case, and wait for confirmation.
3. **Profiles:** `get_person_profile(profile=<url>, careerInsight="include")` for each (omit `careerInsight` when `skills=false`). Keep the default `maxAgeSeconds`. Stamp each with `meta.updatedAt`.
   - Current role = `experience[]` entries with no `endDate`. Treat a year-only `endDate` in the current or a future year as approximate current and label it `"approx (year-only)"`.
   - Flag profiles whose current title does not match `role`, or whose `location` is outside `country` / `city` / `region`; keep them out of the shares and list them.
4. **Seniority mix:** bucket each in-scope profile by current `experience[].seniority` when present, else by title keywords: junior (junior, associate, intern), senior, staff+ (staff, lead, principal), manager+ (manager, head, director), exec (VP, chief); anything else "mid / untagged". Report counts and share of the supplied list.
5. **Employer concentration:** group by current `experience[].company.url` (normalize trailing slash and `www.`); same-name companies with different URLs stay separate. Take `employers` if given (resolve domains with `search_company_logos(q=<domain>)`, names with `search_companies(q=<name>)`), else the 5 most common.
6. **Employer signals:** `get_company_profile(url=<company url>)` per employer. Report `companySize.employeeCount` (all employee profiles, not role headcount), `companySize.range`, `headcountGrowthMetrics.annualGrowthRate` / `trend`, and with `demand_check` the `jobs.count`. `jobs.count` is a posting count only: no titles, so it cannot say how many openings are for `role`; 0 means none listed on the profile. For a past headcount use the `employeeCountOverTime[]` point nearest the wanted date and show its own date; never interpolate.
7. **City concentration:** group in-scope profiles by `location.city` (fall back to `location.rawLocationString`).
8. Aggregate the sample (directional only):
   - **Tenure**: mean and median months in current role = today − current `experience[].startDate` (year-only start = approx, label it); cross-check with `careerInsight.seniority.currentTenureYears` when present.
   - **Feeder schools**: count of `education[].school.name` (group by `school.url` when present).
   - **Top skills**: frequency of `careerInsight.skills`, top 10.
9. Write 3–5 takeaways, leading with what the list shows (e.g. "Of 10 supplied profiles, 4 are senior; AlphaCo employs 3 of them and lists 12 open postings"), and state that pool size and market share are not measured on v3.

Never fabricate signals or fields; small samples are directional — say so. Stamp every claim with `meta.updatedAt`.

## Output Format

| Dimension | Finding | Basis |
|---|---|---|
| Pool size (market) | Not available on v3 (no person search) | — |
| Profiles mapped | 10 supplied, 9 in scope | supplied list |
| Senior share | 44% (4 of 9) | `experience[].seniority` / title |
| Top employers | AlphaCo (3; 1,240 employees, 12 open postings), BetaInc (2) | `experience[].company.url`, `companySize.employeeCount`, `jobs.count` |
| Top city | Toronto (7 of 9) | `location.city` |
| Median tenure | 26 months | 9-profile sample |

JSON:
```json
{"role":"","location":{"country":"","region":null,"city":null},"pool_size":"not available on v3","profiles_supplied":0,"profiles_in_scope":0,"out_of_scope":[{"url":"","reason":""}],"employers":[{"name":"","url":"","profiles_in_list":0,"employeeCount":0,"annualGrowthRate":null,"trend":null,"jobs_count":null,"updatedAt":""}],"cities":[{"name":"","count":0}],"seniority":{"junior":0,"senior":0,"staff_plus":0,"manager_plus":0,"exec":0,"mid_untagged":0},"tenure_months":{"mean":0,"median":0},"schools":[{"name":"","count":0}],"skills":[{"name":"","count":0}],"estimate_credits":0,"actual_credits":0,"updatedAt_range":["",""]}
```

## Error Handling

- **400**: bad parameter (malformed URL or username) — fix it or skip that entry and list it.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop and report what finished as a partial map.
- **404**: profile or company not found (free) — skip it and note the smaller sample.
- **409**: no fresh copy and the stored one is older than `maxAgeSeconds` (free) — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else partial map labelled partial.
- **No profiles supplied**: say person search is not on v3 yet and ask for a list; never invent pool data.
