---
name: tenure-sourcing
description: Score a user-supplied list of people at a target company on move-readiness (4-year vest completion timing, role stagnation, historical move cadence) weighted by the company's headcount trend. Use when asked "who at X might be open to a move", "poach from", "timing-based sourcing", or "find people near their 4-year mark" and the user can provide profile URLs (list or CSV export).
---

# Tenure Sourcing

Reduced scope on v3: there is no person search yet, so the skill cannot find a team or filter it by tenure on its own. The user supplies the candidate profile URLs (a list or a CSV/ATS/CRM export); the skill checks each person still holds a role at the target company in the requested function and tenure band, then scores them on tenure and company momentum.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or domain (resolved free via `search_company_logos`) |
| `profiles` | Yes | — | Candidate profile URLs or usernames, or a CSV with a profile URL column. Not available on v3 yet: searching the company for these people |
| `function` | No | — | e.g. engineering, sales; filters locally on `experience[].title` / `jobFunction` of the current role |
| `tenure_floor_months` | No | `30` | Keep only people whose current role started at least this long ago |
| `max_candidates` | No | `10` | Profiles looked up per run; ask before going higher |
| `lookback_months` | No | `12` | Target window for headcount trend; the nearest `employeeCountOverTime` point is used |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Only if a domain was given instead of a URL |
| `get_company_profile` | 1 (no sections) | `companySize.employeeCountOverTime`, `companySize.employeeCount`, `headcountGrowthMetrics` |
| `get_person_profile` | 1 (no sections) | `experience[]` for tenure math |

No paid sections are needed: headcount history and growth metrics come with the base company profile, and tenure is computed from `experience[]`. Every call costs +9 when the profile must be fetched live (not looked up in the last 30 days). 404s and errors are free.

Estimate (10 profiles): company 1 + profiles 10 × 1 = **~11 credits** from stored copies; worst case if all 11 need a live fetch: 11 + 11 × 9 = **110 credits**. That is more than five paid calls: quote the estimate and wait for confirmation.

## Workflow

1. Quote the estimate (stored-copy total and live-fetch worst case); wait for confirmation.
2. Resolve the company URL: given, or `search_company_logos(q=<domain>)` and keep the match whose `domain.resolved` equals the domain (use its `linkedinUrl`). Several or no matches → ask for the URL.
3. Trend: `get_company_profile(url=<url>)`. From `companySize.employeeCountOverTime[]` take the latest point (now) and the point nearest today − `lookback_months` (then); show each point's own `date`, never interpolate. Change % = (now − then)/then × 100. Label: growing (> +5%), flat (−5..+5), slowing (< −5%). If the series has fewer than two points, use `headcountGrowthMetrics.trend` / `annualGrowthRate` and say so; if neither is on file, momentum is `null`.
4. Candidates: person search by company, title and role start date is not available on v3 yet. Use only the profiles the user supplied (dedupe, cap at `max_candidates`). Never guess profile URLs, and do not mine `relatedProfiles[]` to add people. For each: `get_person_profile(profile=<url>)`.
   **Strict post-filter:** keep only people with an `experience[]` entry whose normalized `company.url` matches the target URL and has no `endDate` (or a future year-only `endDate`, which counts as current: clamp it to today and label it `"approx (year-only)"`), whose current `title`/`jobFunction` matches `function` when given, and whose current role `startDate` is at least `tenure_floor_months` ago. List dropped people with the reason (left the company, other function, below tenure floor).
5. For each person compute (using clamped dates; year-only dates are approximate):
   - `company_tenure_months` = today − earliest `startDate` at the company.
   - `role_tenure_months` = today − current title `startDate`.
   - `avg_prior_tenure_months` = mean duration of previous completed `experience[]` entries (`startDate` to `endDate`).
6. **Score (0–100)**:
   - 4-year vest completion (0–35): company tenure 42–54 months (3.5–4.5y) → 35; 36–41 or 55–60 → 20; else 0.
   - Role stagnation (0–25): role tenure ≥ 30 months with no title change → 25; 24–29 → 15.
   - Move cadence (0–25): `company_tenure_months` ≥ `avg_prior_tenure_months` → 25; within 6 months below → 15.
   - Company momentum (0–15): slowing → 15, flat → 8, growing → 0.
7. Rank; state top reasons per person. Report the actual total from summed `creditCost` next to the estimate.

Signals are timing heuristics, not intent — label as such. Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date.

## Output Format

| Rank | Name | Title | Company Tenure | Role Tenure | Avg Prior Tenure | Score | Reasons | Updated |
|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"company":{"url":"","headcount_then":0,"headcount_then_date":"YYYY-MM-DD","headcount_now":0,"headcount_now_date":"YYYY-MM-DD","change_pct":0,"trend":"growing|flat|slowing","updatedAt":""},"candidates":[{"fullName":"","profile_url":"","title":"","company_tenure_months":0,"role_tenure_months":0,"avg_prior_tenure_months":0,"score":0,"reasons":[],"updatedAt":""}],"dropped":[{"profile_url":"","reason":""}],"credits":{"estimate":0,"actual":0}}
```

## Error Handling

- **400**: bad parameter or malformed URL — fix the input; not charged.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop and report what finished.
- **404**: company or person not found (free) — company: ask for the URL; person: list as "not found" and continue.
- **409**: fresh copy unavailable — retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else return partial results.
- **No profiles supplied**: say that finding the team is not available on v3 yet and ask for profile URLs or a CSV export; do not guess people.
- **Empty after filter**: report plainly; suggest a broader `function` or a lower `tenure_floor_months`; never invent candidates.
- **Missing dates**: exclude from that sub-score and mark `null`.
