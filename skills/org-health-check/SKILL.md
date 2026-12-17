---
name: org-health-check
description: Produce an organizational health scorecard for a company — headcount curve from dated employee-count points, funding recency, open job postings, and an opt-in leadership-departure check on profiles the user supplies — with a plain-language verdict. Use when asked "is X healthy", "org health", "are they shrinking", "should a candidate join X", or "company due diligence on headcount".
---

# Org Health Check

Score a company's organizational health from one dated Enrich Layer company profile: the headcount curve in `companySize.employeeCountOverTime`, funding recency, and the open-posting count, with an opt-in leadership-departure check. v3 has no employee list, so the leadership check covers only leader profile URLs the user supplies and is reported next to the score, not in it.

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
| `search_company_logos` | 0 | Domain → company profile URL (skipped for a URL input) |
| `search_companies` | 0 | Name fallback when the domain has no match |
| `get_company_profile` | 1 base; `funding="include"` +1 when funding data comes back; +9 if fetched live | Headcount curve, growth metrics, `jobs.count`, funding |
| `get_person_profile` | 1 base per profile; +9 if fetched live | Leadership check on user-supplied profiles only |

Estimate (default): profile 1 + funding 1 → **2 credits** (1 when no funding is on file); domain resolution is free. Worst case 11 if the company has to be fetched live. Opt-in leadership check adds 1 per supplied profile (10 profiles → 10; worst case 100 if all are fetched live). 404s and errors are free. Quote the estimate and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.

Not available on v3 yet: employee lists and leaver search (the leadership check needs `leader_profiles` from the user), headcount at arbitrary past dates (the curve uses the nearest `employeeCountOverTime` points), and job search (hiring uses `jobs.count`, the current open-posting count, with no titles or posting dates).

## Workflow

1. Quote the estimate (2 credits, worst case 11, plus 1 per leader profile if opted in); wait for confirmation. If `include_leadership_moves=true` but no `leader_profiles` were given, say that v3 cannot list a company's leavers and ask for profile URLs; without them, skip the check.
2. Resolve the company. A company profile URL is used directly. A domain: `search_company_logos(q="acme.example")` and keep the match whose `domain.resolved` equals the domain; if none, `search_companies(q=<company_name>)` and pick by domain, location and size, saying when several match. No match → stop and ask for the URL (nothing was charged).
3. `get_company_profile(url=..., funding="include")` → `companySize.employeeCountOverTime[]`, `companySize.employeeCount`, `headcountGrowthMetrics`, `jobs.count`, `funding.summary` (`lastRoundDate`, `lastRoundType`, `totalFundingAmountUsd`), `meta.updatedAt`. Keep the default freshness; pass `maxAgeSeconds=604800` only when the user asks for fresh data, and quote the +9 worst case.
4. Headcount curve: from `employeeCountOverTime[]`, take the point nearest each target (today − 18m, − 12m, − 6m) and the latest point. Show each point's own `date`, never the target date. If the nearest point is more than 60 days from its target, record `null` for that target. Never interpolate. Compute 6-month deltas and the 18-month change %. Show `headcountGrowthMetrics` (`trend`, `annualGrowthRate`, `lastComputedAt`) as a cross-check, unscored. If `employeeCountOverTime` is not on file, report the trend as unknown.
5. Leadership (opt-in, user-supplied profiles only): `get_person_profile(profile=...)` for each URL in `leader_profiles`. A 404 is free; mark it "not found". Normalize the target URL (trailing slash, `www.`) and keep people whose `experience[]` has an entry at that `company.url` with a leadership `title` (VP, Vice President, Chief, Head, Director) or `isDecisionMaker`, and an `endDate` within the last 12 months. **Mandatory:** drop anyone who still has ANY `experience[]` entry at the target `company.url` with no `endDate` — that is an internal move, not a departure. A year-only `endDate` counts only when the whole year lies inside the 12-month window; otherwise list it as `"approx (year-only)"` and do not count it. Report leaders left per 100 employees (`companySize.employeeCount`) and state that it covers only the N supplied profiles, not every leader. This check is not scored.
6. Hiring: `jobs_open = jobs.count`. It is the number of open postings on the company profile now, not postings in the past month, and carries no titles. 0 → "none listed on the profile; the company may recruit elsewhere". Field missing → `hiring=unknown`.
7. **Scorecard (0–100)**:
   - Headcount trend 40: 18m change > +15% → full; 0..15% → ⅔; −10..0% → ⅓; < −10% → 0.
   - Momentum 25: latest 6m delta ≥ prior 6m delta → full, else ⅓.
   - Hiring activity 15: `jobs.count` > 0 → full; 0 → 0; unknown → half.
   - Funding recency 20: `funding.summary.lastRoundDate` ≤ 24 months → 20; older or no funding on file → 6. A year-only date is approximate.
   - A `null` metric is dropped and the remaining weights are rescaled to 100; say which metric was dropped.
8. Verdict: ≥75 "Healthy", 50–74 "Stable with watch-outs", 30–49 "Under strain", < 30 "Contracting". Cite the 2–3 strongest data points and always add the caveat: "verified headcount can lag announced layoffs".

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date.

## Output Format

| Metric | Value | Points | As Of |
|---|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 40/40 | 2026-12-01 |
| Open postings | 14 (`jobs.count`) | 15/15 | 2026-12-15 |
| Last round | Series B, 2025-09 | 20/20 | 2025-09 |

Headcount curve (nearest `employeeCountOverTime` points):

| Target | Point date | Employees |
|---|---|---|
| today − 18m | 2025-06-01 | 420 |

Leadership check (unscored, user-supplied profiles only): `2 of 8 supplied leaders left in the last 12 months (0.4 per 100 employees)`.

JSON:
```json
{"company":{"url":"","domain":""},"headcount":[{"target":"YYYY-MM-DD","date":"YYYY-MM-DD","count":0}],"headcount_growth_metrics":{"trend":null,"annual_growth_rate":null,"last_computed_at":null},"leadership_moves_checked":false,"leader_profiles_checked":0,"leaders_left_12m":null,"jobs_open":null,"funding":{"last_round_type":null,"last_round_date":null,"total_funding_usd":null},"score":0,"verdict":"","caveats":["verified headcount can lag announced layoffs"],"updated_at":"YYYY-MM-DDTHH:MM:SSZ","credits":{"estimate":2,"actual":0}}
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
