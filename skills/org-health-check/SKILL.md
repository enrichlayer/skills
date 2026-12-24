---
name: org-health-check
description: Produce an organizational health scorecard for a company — headcount curve from dated employee-count points, funding recency, open job postings, and an opt-in leadership-departure check on profiles the user supplies — with a plain-language verdict. Use when asked "is X healthy", "org health", "are they shrinking", "should a candidate join X", or "company due diligence on headcount".
---

# Org Health Check

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Score a company's organizational health from one dated Enrich Layer company profile: the headcount curve in `companySize.employeeCountOverTime`, funding recency, and the open-posting count, with an opt-in leadership-departure check. The leadership check covers leader profile URLs the user supplies or leaders found with `enrichlayer_people_search` (see [Finding people](#finding-people)), and is reported next to the score, not in it.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `acme.example`) or company profile URL (used directly) |
| `company_name` | No | none | Helps pick the right match when resolving a domain |
| `include_leadership_moves` | No | `false` | Opt-in. Needs `leader_profiles` |
| `leader_profiles` | With `include_leadership_moves` | none | Profile URLs of current or former leaders (e.g. from a CRM export or org chart). 1 credit each |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds current and past leaders when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (skipped for a URL input) |
| `enrichlayer_company_search` | 0 | Name fallback when the domain has no match |
| `enrichlayer_company_enrich` | 1 base; `funding="include"` +1 when funding data comes back; +9 if fetched live | Headcount curve, growth metrics, `jobs.count`, funding |
| `enrichlayer_results_more` | Same as the company lookup, per page | Pages of `employeeCountOverTime` when it is listed in `more` |
| `enrichlayer_people_profile_enrich` | 1 base per profile; +9 if fetched live | Leadership check on supplied or picked profiles |

Estimate (default): profile 1 + funding 1 → **2 credits** (1 when no funding is on file), **typically 4–5 for large companies whose curve is paged**; domain resolution is free. Worst case 11 (plus paging) if the company has to be fetched live. For companies with a long history, `companySize.employeeCountOverTime` may be listed in `more` instead of `data`: read it with `enrichlayer_results_more(cursor=...)` (charged per page like the original lookup) until a page covers today − 18m, then stop. Never call the same cursor twice. Opt-in leadership check adds 1 per supplied profile (10 profiles → 10; worst case 100 if all are fetched live). 404s and errors are free. Quote the estimate and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.

Not available on v3 yet: headcount at arbitrary past dates (the curve uses the nearest `employeeCountOverTime` points), and job search (hiring uses `jobs.count`, the open-posting count, with no titles or posting dates).

## Workflow

1. Quote the estimate (2 credits, typically 4–5 for a large company whose curve is paged, worst case 11 if fetched live, plus 1 per leader profile if opted in); wait for confirmation. If `include_leadership_moves=true` but no `leader_profiles` were given, find leaders (see [Finding people](#finding-people)); if none are picked, skip the check.
2. Resolve the company. A company profile URL is used directly. A domain: `enrichlayer_company_logo_search(q="acme.example")` and keep the match whose `domain.resolved` equals the domain; if none, `enrichlayer_company_search(q=<company_name>)` and pick by domain, location and size, saying when several match. No match → stop and ask for the URL (nothing was charged).
3. `enrichlayer_company_enrich(url=..., funding="include")` → `companySize.employeeCountOverTime[]`, `companySize.employeeCount`, `headcountGrowthMetrics`, `jobs.count`, `funding.summary` (`lastRoundDate`, `lastRoundType`, `totalFundingAmountUsd` when present), `meta.updatedAt`. If `employeeCountOverTime` is named in `more`, page it with `enrichlayer_results_more` as described above (stop once a page reaches today − 18m). Keep the default freshness; pass `maxAgeSeconds=604800` only when the user asks for fresh data, and quote the +9 worst case.
4. Headcount curve: from `employeeCountOverTime[]`, take the point nearest each target (today − 18m, − 12m, − 6m) and the latest point. Show each point's own `date`, never the target date. If the nearest point is more than 60 days from its target, record `null` for that target. Never interpolate. Compute 6-month deltas and the 18-month change %. Show `headcountGrowthMetrics` (`trend`, `annualGrowthRate`, `velocity` if present, `lastComputedAt`) and `companySize.employeeCount` next to the latest point as a cross-check, unscored. Report the peak and any drop over 3% inside the last 6 months, each with its own point dates (unscored). Curve points carry their own dates and can be newer than `meta.updatedAt`; stamp each with its own date. If `employeeCountOverTime` is not on file, report the trend as unknown.
5. Leadership (opt-in, supplied or picked profiles): `enrichlayer_people_profile_enrich(profile=...)` for each URL in `leader_profiles`. A 404 is free; mark it "not found". Normalize the target URL (trailing slash, `www.`) and keep people whose `experience[]` has an entry at that `company.url` with a leadership `title` (VP, Vice President, Chief, Head, Director) or `isDecisionMaker`, and an `endDate` within the last 12 months. **Mandatory:** drop anyone who still has ANY `experience[]` entry at the target `company.url` with no `endDate` — that is an internal move, not a departure. A year-only `endDate` counts only when the whole year lies inside the 12-month window; otherwise list it as `"approx (year-only)"` and do not count it. Report leaders left per 100 employees (`companySize.employeeCount`) and state that it covers only the N checked profiles, not every leader. This check is not scored.
6. Hiring: `jobs_open = jobs.count`, the open postings on the company profile (not postings in the past month; no titles). Stamp it with the jobs data's own date when the response carries one (else `meta.updatedAt`), and say so when that date is more than 60 days old. Exactly 1,000 → report "1,000+ (may be capped)". Compute postings per 100 employees (`jobs.count` / `companySize.employeeCount` × 100). If the response also carries an earlier dated count, show the direction (unscored); never invent one. 0 → "none listed on the profile; the company may recruit elsewhere". Field missing → `hiring=unknown`.
7. **Scorecard (0–100)**, points shown as whole numbers:
   - Headcount trend 40: 18m change > +15% → 40; 0..15% → 27; −10..0% → 13; < −10% → 0.
   - Momentum 25: latest 6m delta ≥ prior → 25; latest positive but smaller than prior → 17; latest ≤ 0 while prior > 0 → 8; both ≤ 0 → 0.
   - Hiring activity 15: ≥ 2 postings per 100 employees → 15; > 0 → 10; 0 → 0; unknown → 8.
   - Funding recency 20: `funding.summary.lastRoundDate` ≤ 24 months → 20; older or no funding on file → 6. A year-only date is approximate.
   - A `null` metric is dropped and the remaining weights are rescaled to 100; say which metric was dropped.
8. Verdict: ≥75 "Healthy", 50–74 "Stable with watch-outs", 30–49 "Under strain", < 30 "Contracting". Cite the 2–3 strongest data points and always add the caveat: "verified headcount can lag announced layoffs".

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date. Any field that is `null` in the JSON must be named "not on file" in the prose.

### Finding people

Use this when `include_leadership_moves=true` and no `leader_profiles` were supplied. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Past leaders: `enrichlayer_people_search(filters={"pastRole": {"title": "(chief OR vp OR president)", "company": {"profileUrl": ["<company profile URL>"]}}}, pageSize=10)`
   - Current leaders: `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR president)", "company": {"name": "<company name>"}}}, pageSize=10)`
   Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. The search cannot filter by leaving date; the departure window is checked on the profile. A past title at the company can also mean a promotion. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Metric | Value | Points | As Of |
|---|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 40/40 | 2026-12-01 |
| Momentum (6m deltas) | +60 vs +30 | 25/25 | 2026-12-01 |
| Open postings | 14 (`jobs.count`; 2.7 per 100 employees) | 15/15 | 2026-12-15 |
| Last round | Series B, 2025-09; total raised $X (or "total not on file") | 20/20 | 2025-09 |

Headcount curve (nearest `employeeCountOverTime` points):

| Target | Point date | Employees |
|---|---|---|
| today − 18m | 2025-06-01 | 420 |

Leadership check (unscored, checked profiles only): `2 of 8 checked leaders left in the last 12 months (0.4 per 100 employees)`.

JSON:
```json
{"company":{"url":"","domain":""},"headcount":[{"target":"YYYY-MM-DD","date":"YYYY-MM-DD","count":0}],"headcount_growth_metrics":{"trend":null,"annual_growth_rate":null,"last_computed_at":null},"leadership_moves_checked":false,"leader_profiles_checked":0,"leaders_left_12m":null,"jobs_open":null,"jobs_as_of":null,"jobs_per_100_employees":null,"funding":{"last_round_type":null,"last_round_date":null,"total_funding_usd":null},"score":0,"verdict":"","caveats":["verified headcount can lag announced layoffs"],"updated_at":"YYYY-MM-DDTHH:MM:SSZ","credits":{"estimate":2,"actual":0}}
```

## Error Handling

- **400**: bad parameter — fix the call (URL format, section values) and retry once.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, drop the leadership check first, and report what finished.
- **404**: company or leader profile not found (free) — ask for the company URL; mark a leader "not found".
- **409**: no fresh copy and the stored one is older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else partial scorecard with missing metrics marked `unknown`.
- **Leader still has an active entry at the company**: drop them — internal move, not a departure.
- **No curve point near a target date / field not on file**: record `null` and rescale the remaining weights; never interpolate or read a missing field as 0.
