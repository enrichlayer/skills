---
name: tenure-sourcing
description: Score a user-supplied list of people at a target company on move-readiness (4-year vest completion timing, role stagnation, historical move cadence) weighted by the company's headcount trend. Use when asked "who at X might be open to a move", "poach from", "timing-based sourcing", or "find people near their 4-year mark" and the user can provide profile URLs (list or CSV export).
---

# Tenure Sourcing

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

The user supplies the candidate profile URLs (a list or a CSV/ATS/CRM export), or the skill finds the team with `enrichlayer_people_search` (see [Finding people](#finding-people)). It checks each person still holds a role at the target company in the requested function and tenure band, then scores them on tenure and company momentum.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or domain (resolved free via `enrichlayer_company_logo_search`) |
| `profiles` | No | — | Candidate profile URLs or usernames, or a CSV with a profile URL column. When left out, the skill searches (see [Finding people](#finding-people)) |
| `function` | No | — | e.g. engineering, sales; filters locally on `experience[].title` / `jobFunction` of the current role |
| `tenure_floor_months` | No | `30` | Keep only people whose current role started at least this long ago |
| `tenure_ceiling_months` | No | `60` when the request is about the 4-year mark or vest timing; else none | People whose company tenure is above this go under "Outside vest window" instead of the ranking |
| `credit_cap` | No | — | Hard limit set by the user; see step 1 |
| `max_candidates` | No | `10` | Profiles looked up per run; ask before going higher |
| `lookback_months` | No | `12` | Target window for headcount trend; the nearest `employeeCountOverTime` point is used |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds people in the function and tenure band when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Only if a domain was given instead of a URL |
| `enrichlayer_company_enrich` | 1 (no sections) | `companySize.employeeCountOverTime`, `companySize.employeeCount`, `headcountGrowthMetrics` |
| `enrichlayer_people_profile_enrich` | 1 (no sections) | `experience[]` for tenure math |

No paid sections are needed: `headcountGrowthMetrics` comes with the base company profile (the dated `employeeCountOverTime` series too, unless it is too long and left out; see step 3), and tenure is computed from `experience[]`. Every call costs +9 when the profile must be fetched live (not looked up in the last 30 days). 404s and errors are free. Long lists (`experience[]` on senior profiles, headcount history on large companies) may be left out of `data` and cost one more lookup each via `enrichlayer_results_more`; add +1 per profile to the stated upper range.

Estimate (10 profiles): company 1 + profiles 10 × 1 = **~11 credits** from stored copies; upper range with `experience[]` paging: 11 + 10 = **21**; worst case if all 11 also need a live fetch: 21 + 11 × 9 = **120 credits**. That is more than five paid calls: quote the estimate and wait for confirmation.

## Workflow

1. Quote the estimate (stored-copy total, upper range with paging, live-fetch worst case); wait for confirmation. If the user sets a credit cap, keep a running sum of `creditCost` and stop before any call that could exceed it (assume +9 for a live fetch, +1 for an `enrichlayer_results_more` page); return partial results.
2. Resolve the company URL: given, or `enrichlayer_company_logo_search(q=<domain>)` and keep matches whose `domain.resolved` equals the domain (use `linkedinUrl`). If several share it, prefer the one whose `domain.original` or `companyName` is the root brand and whose `employeeCount` is largest by a clear margin (at least 10× the next); state which page was chosen and list the alternatives. Ask for the URL only when no match clearly dominates or there are none.
3. Trend: `enrichlayer_company_enrich(url=<url>)`. From `companySize.employeeCountOverTime[]` take the latest point (now) and the point nearest today − `lookback_months` (then); show each point's own `date`, never interpolate. Ignore a point that differs by more than 50% from both neighbours and say which point was skipped; never smooth or interpolate otherwise. Change % = (now − then)/then × 100. Label: growing (> +5%), flat (−5..+5), slowing (< −5%).
   If `companySize.employeeCountOverTime` is named in `more` instead of `data`, do not page it: use `headcountGrowthMetrics.trend` / `annualGrowthRate` from the base answer (map stable → flat), and say the dated series was not read. Page only if the user explicitly asks for dated headcount points, and quote the page count (items / ~640 per page, 1 credit each) first. Use the same metrics if the series has fewer than two points; if neither is on file, momentum is `null`.
4. Candidates: the profiles the user supplied, or people found by company, title and role start date (see [Finding people](#finding-people)); dedupe, cap at `max_candidates`. Never guess profile URLs, and do not mine `relatedProfiles[]` to add people. For each: `enrichlayer_people_profile_enrich(profile=<url>)`. Page `experience[]` via `enrichlayer_results_more` only if it is in `more` and the current stint or prior roles are not otherwise determinable.
   **Strict post-filter:** keep only people with an `experience[]` entry whose normalized `company.url` matches the target URL and has no `endDate` (or a future year-only `endDate`, which counts as current: clamp it to today and label it `"approx (year-only)"`), and whose current role `startDate` is at least `tenure_floor_months` ago. List dropped people with the reason (left the company, other function, below tenure floor).
   **Function match** (when `function` is given): match `jobFunction` of the current entry first. If absent, match title keywords, e.g. engineering: engineer, developer, SRE, architect, CTO, VP/Head of Engineering; sales: account executive, SDR/BDR, sales, CRO, VP/Head of Sales; design: designer, UX, UI, design lead. Match → `function_match: "yes"`; clear mismatch → drop as "other function"; neither decisive → keep with `function_match: "unverified"` and flag it. Never drop on a guess.
5. For each person compute (using clamped dates; year-only dates are approximate):
   - `company_tenure_months` = today − start of the current continuous stint (entries at the company separated by gaps of 12 months or less). Mention earlier stints separately; never count them.
   - `role_tenure_months` = today − current title `startDate`.
   - `avg_prior_tenure_months` = mean duration (`startDate` to `endDate`) of entries that ended before the current stint began, excluding `employmentType` Volunteer, Part-time or Internship and board, advisor, investor or author titles. If fewer than 2 qualify, set `null` and score cadence 0.
6. If `tenure_ceiling_months` applies and `company_tenure_months` exceeds it, or the vest sub-score is 0, do not rank the person: list them under "Outside vest window" with their tenure and `in_vest_window: false`. **Score (0–100)** the rest:
   - 4-year vest completion (0–35): company tenure 42–54 months (3.5–4.5y) → 35; 36–41 or 55–60 → 20; else 0.
   - Role stagnation (0–25): role tenure ≥ 30 months with no title change → 25; 24–29 → 15.
   - Move cadence (0–25): `company_tenure_months` ≥ `avg_prior_tenure_months` → 25; within 6 months below → 15.
   - Company momentum (0–15): slowing → 15, flat → 8, growing → 0.
7. Rank; state top reasons per person. The first line of the output states how many candidates are inside the 42–54 month window. Report the actual total from summed `creditCost` next to the estimate, itemizing any `enrichlayer_results_more` pages.

Signals are timing heuristics, not intent — label as such. Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date.

### Finding people

Use this when `profiles` is empty. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "sales", "startDate": {"after": "<today minus the longest tenure>", "before": "<today minus the shortest tenure>"}, "company": {"name": "<company name>"}}}, pageSize=25)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. The dates are those of the current role, not of joining the company: someone promoted recently can be missed, and company tenure is computed from the profile. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

First line: "N of M candidates are inside the 42–54 month window." Then the ranked table, then "Outside vest window" (name, title, company tenure).

| Rank | Name | Title | Company Tenure | Role Tenure | Avg Prior Tenure | Score | Reasons | Updated |
|---|---|---|---|---|---|---|---|---|

JSON (`headcount_then`/`now` fields are `null` when the series was not read; `trend_source` says which was used):
```json
{"company":{"url":"","headcount_then":0,"headcount_then_date":"YYYY-MM-DD","headcount_now":0,"headcount_now_date":"YYYY-MM-DD","change_pct":0,"trend":"growing|flat|slowing","trend_source":"employeeCountOverTime|headcountGrowthMetrics","skipped_points":[],"updatedAt":""},"candidates":[{"fullName":"","profile_url":"","title":"","company_tenure_months":0,"role_tenure_months":0,"avg_prior_tenure_months":0,"in_vest_window":true,"function_match":"yes|unverified","score":0,"reasons":[],"updatedAt":""}],"outside_vest_window":[{"fullName":"","profile_url":"","company_tenure_months":0,"in_vest_window":false}],"dropped":[{"profile_url":"","reason":""}],"credits":{"estimate":0,"actual":0}}
```

## Error Handling

- **400**: bad parameter or malformed URL — fix the input; not charged.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop and report what finished.
- **404**: company or person not found (free) — company: ask for the URL; person: list as "not found" and continue.
- **409**: fresh copy unavailable — retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else return partial results.
- **No profiles supplied**: find the team with a people search (see [Finding people](#finding-people)); do not guess people.
- **Empty after filter**: report plainly; suggest a broader `function` or a lower `tenure_floor_months`; never invent candidates.
- **Missing dates**: exclude from that sub-score and mark `null`.
