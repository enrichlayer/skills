---
name: historical-headcount-audit
description: Reconstruct a company's headcount around past milestones from its recorded employee-count history (companySize.employeeCountOverTime) and, on request, check a user-supplied list of profile URLs for recent departures. Use for "what was their headcount before the layoff", "did they shrink after the acquisition", "quarterly headcount trend", or "did these people leave".
---

# Historical Headcount Audit

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Point-in-time headcount forensics: read the company's recorded headcount series, match each chosen milestone to the nearest recorded point, and flag contractions or growth around funding, M&A or suspected layoffs. Reduced scope on v3: counts come only from the dates in `companySize.employeeCountOverTime` (no count at an arbitrary date), and the opt-in departure audit is a sample: profile URLs the user supplies, or past employees found with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or a domain/name to resolve (free). |
| `milestones` | No | Last 8 quarter-ends + latest point | List of `YYYY-MM-DD` dates with labels (e.g. `pre-Series B`, `post-acquisition`, `suspected layoff`). |
| `event_dates` | No | — | Known funding / M&A / restructuring dates; the skill derives −90/−30/+30/+90/+180 day checkpoints. |
| `max_events` | No | `6` | Cap on auto-derived anchor events shown (most recent first), for readability. |
| `max_gap_days` | No | `45` | A milestone with no recorded point within this many days shows `n/a`. |
| `include_departures` | No | `false` | Opt-in departure check on `departure_profiles`. |
| `departure_profiles` | No | — | Profile URLs of suspected leavers (pasted list, CSV or CRM export). When left out, the skill searches for past employees (see [Finding people](#finding-people)). |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds past employees when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Resolve a domain to the company profile URL. |
| `enrichlayer_company_search` | 0 | Resolve a name when no domain is given. |
| `enrichlayer_company_enrich` | 1 base; +1 `funding`, +1 `acquisitions` when non-empty; +9 if fetched live | One call returns `companySize.employeeCountOverTime[]`, `companySize.employeeCount`, `headcountGrowthMetrics`, funding round dates and acquisition dates. |
| `enrichlayer_results_more` | 1 per page (charged like the original lookup; check each page's `creditCost`) | Only if `employeeCountOverTime` or `funding.rounds` is left out of the answer and named in `more`. Long daily series page sequentially from the oldest point, typically 2 pages. |
| `enrichlayer_people_profile_enrich` | 1 base; +9 if fetched live | Opt-in departure check, one call per supplied or picked person. |

Every answer carries `creditCost`; sum it and report the actual total next to the estimate. 404s and errors are free.

Budget example (no departures): resolution (0) + profile with only the sections needed (`funding` only → 2; `funding` + `acquisitions` → 3) when the series comes back inline. Large companies with long daily histories need `enrichlayer_results_more` paging at +1 per page (typically 2) → quote **2–4** for funding-only, **3–5** with acquisitions; worst case +9 live. Every milestone reads from the same series, so more milestones cost nothing extra. Opt-in departures on 10 supplied profiles: +10 (worst case +100 live).

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy price and live worst case) and wait for confirmation before more than five paid calls or above 20 credits — in practice, before any departure check of 6+ profiles.
- Resolve names and domains with the free search tools; never guess a profile URL.
- Not available on v3 yet: headcount at an arbitrary past date. The skill uses the nearest recorded point (shown with its own date, never interpolated) and does not guess leavers.
- Counts are derived from public profile data and can lag real-world changes; treat them as directional.

## Workflow

1. **Estimate.** Default run: 3 credits when the series comes back inline (2 if funding-only); large companies with long daily histories need `enrichlayer_results_more` paging at +1 per page (sequential from the oldest point, typically 2) → quote 3–5, worst case +9 live. With `include_departures`: + 1 per supplied profile (worst case +10 each). Quote it; confirm if more than five paid calls or above 20 credits.
2. **Resolve.** URL given → use it. Domain → `enrichlayer_company_logo_search(q="acme.example")`, keep the match whose `domain.resolved` equals the domain. Name only → `enrichlayer_company_search(q="Acme")`, pick by domain, location and size, and say when several match. Stop if nothing matches (free).
3. **Fetch.** `enrichlayer_company_enrich(url="https://www.linkedin.com/company/acme-example", funding="include")`. Request `funding` only when funding events are needed and `acquisitions="include"` only when the user asks about M&A or gives no event type; a funding-rounds-only question omits `acquisitions`. If the user supplies all `event_dates`, request neither. Pass `maxAgeSeconds=604800` only if the user asks for this week's data (likely +9). If `more` names `employeeCountOverTime` or `funding.rounds`, re-quote and call `enrichlayer_results_more(cursor=...)` once per needed cursor.
4. **Anchor events.** Collect `funding.rounds[].announcedDate` (with `fundingType`), `acquisitions.acquired[].announcedDate`, `acquisitions.acquiredBy.announcedDate`, plus user `event_dates`. For "last round" questions, use `funding.summary.lastRoundDate` and `lastRoundType` when present; do not page `funding.rounds` unless earlier rounds or per-round details are needed. Year-only or month-only dates stay approximate: anchor on the first day of the period and mark the event `approx`.
5. **Build milestones.** Show at most `max_events` auto-derived events, most recent first; list any extra rounds and add them if the user asks (no extra cost). For each event date `E`, add `E−90d`, `E−30d`, `E` (label `event date`), `E+30d`, `E+90d`, `E+180d` (skip future dates). If no events and no `milestones`, use the last 8 calendar quarter-ends plus the latest recorded point. Deduplicate, sort ascending, format `YYYY-MM-DD`.
6. **Match to recorded points.** For each milestone take the `employeeCountOverTime[]` point with the nearest `date`; show that point's own date and the gap in days. On an exact tie take the earlier point and name the other in a note. Gap > `max_gap_days`, or milestone before the first point → `n/a`. Never interpolate between points. If two milestones map to the same point, keep both rows but note the shared point (the delta between them is not a measurement).
7. **Compute deltas.** For consecutive distinct points: `delta = value_t − value_{t−1}`, `pct = delta / value_{t−1} × 100` (1 decimal). For each event: `pre` = point matched to `E−30d`, `post` = point matched to `E+90d`, `event_impact_pct = (post − pre)/pre × 100`; skip when either is `n/a` or both map to the same point. Baseline pace, as % per 30 days using the matched points' own dates: `pre_pace_pct_30d` from `E−90d` → `E−30d`, `post_pace_pct_30d` from `E−30d` → `E+90d`.
8. **Flag patterns.** Flags are evaluated only on the matched milestone points. State the window in the Flags line ("no CONTRACTION within 2025-11-11 to 2026-08-09"); make no claims about the rest of the series unless the user asks for a full-history scan.
   - `CONTRACTION`: a drop ≤ −5% between points ~a quarter apart, or ≤ −8% within 90 days.
   - `POST_EVENT_GROWTH`: event_impact_pct ≥ +10% **and** post pace > pre pace.
   - `POST_MA_SHRINK`: event_impact_pct ≤ −5% after an acquisition.
   - `FLAT`: all deltas within ±2%.
   - `DATA_STEP`: a change of ±5% or more between points ≤ 10 days apart. Mark affected rows (and any delta spanning the step) and report it as a possible data artifact; do not speculate about the cause.
   For each event add a one-line read comparing paces: "growth accelerated / held / slowed after the event" (held = paces within ±0.5 pt).
   Also show `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `velocity`, `lastComputedAt`) when present, and `companySize.employeeCount` as today's listed employee profiles, labelled separately from the series.
9. **Departure check (opt-in, `include_departures=true`).** Use `departure_profiles`, or find past employees (see [Finding people](#finding-people)); with neither, skip this section. For each supplied or picked person: `enrichlayer_people_profile_enrich(profile="https://www.linkedin.com/in/example-cfo")`. Find `experience[]` entries whose `company.url` matches the company URL (normalize trailing slashes and `www.`; same-name companies are a different company). Classify: `left` (latest matching entry has `endDate`), `still current` (an entry with no `endDate`), `no match` (company not in history). Show `endDate` as given (`2026` → "2026 (year-only)"). Group leavers by `jobFunction`, else by `title`. Note the current employer from `currentCompanies[]`. This is a check of a list, not a census.
10. **Report.** Stamp each count with its recorded point date and the profile's `meta.updatedAt`. Report `creditCost` total vs estimate. Never fabricate points or fields; a missing series means "not on file".

### Finding people

Use this when `include_departures=true` and no `departure_profiles` were supplied. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"pastRole": {"company": {"profileUrl": ["<company profile URL>"]}}}, pageSize=25)`.
   Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Set `exclude={"currentRole": {"company": {"profileUrl": ["<company profile URL>"]}}}` to leave out people still there. The search cannot filter or sort by leaving date, so many picked people may have left long ago; say so before quoting. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Headcount audit — Acme (profile updated 2026-12-10 UTC)
| Milestone | Label | Point date | Gap | Headcount | Δ | Δ % |
|---|---|---|---|---|---|---|
| 2025-12-31 | Q4-25 | 2026-01-01 | 1d | 412 | — | — |
| 2026-03-31 | Q1-26 | 2026-04-01 | 1d | 398 | −14 | −3.4% |
| 2026-06-30 | post-layoff +30d | 2026-07-01 | 1d | 351 | −47 | −11.8% |
| 2026-08-15 | board check-in | — | >45d | n/a | — | — |

Current listed employee profiles: 344 · Growth metrics: annual −14.2%, trend declining (computed 2026-12-01)
Flags (within 2026-01-01 to 2026-07-01): CONTRACTION (Q2-26)
Series B (2026-02-10): impact −11.1% · pace pre +0.8%/30d → post −3.2%/30d — growth slowed after the event
Points come from recorded history only; no counts at arbitrary dates.

### Departure check (3 supplied profiles; not a full list)
| Name | Last title | Left | Function | Now at |
|---|---|---|---|---|
| Example CFO | CFO | 2026-05 | Finance | Example Co |

Credits: estimate 6 · actual 6 (sum of creditCost)
```

```json
{
  "company_url": "https://www.linkedin.com/company/acme-example",
  "updated_at": "2026-12-10T08:00:00Z",
  "series": [{"milestone": "2026-03-31", "label": "Q1-26", "point_date": "2026-04-01", "gap_days": 1, "headcount": 398, "delta": -14, "delta_pct": -3.4}],
  "events": [{"type": "funding", "funding_type": "series_b", "date": "2026-02-10", "pre": 405, "post": 360, "impact_pct": -11.1, "pre_pace_pct_30d": 0.8, "post_pace_pct_30d": -3.2, "read": "slowed"}],
  "employee_count_now": 344,
  "headcount_growth_metrics": {"annualGrowthRate": -0.142, "trend": "declining", "lastComputedAt": "2026-12-01"},
  "flags": ["CONTRACTION"],
  "departures": [{"profile_url": "https://www.linkedin.com/in/example-cfo", "title": "CFO", "ended": "2026-05", "function": "Finance", "status": "left"}],
  "not_available_on_v3": ["headcount at arbitrary dates"],
  "credits_estimate": 6,
  "credits_actual": 6
}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the input and retry once; not charged. |
| 401 | Invalid API key — ask the user to reconnect. |
| 403 | Out of credits or no access — stop and report what finished. |
| 404 | Company or person not found (free) — ask for a corrected URL; mark that departure row `not found`. |
| 409 | Fresh copy unavailable; stored copy older than `maxAgeSeconds`. Retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data's age. Not charged. |
| 429 | Back off exponentially, retry up to 3 times, then resume remaining departure profiles. |
| 5xx | Retry once; otherwise mark the row `retry_later`. Not charged. |
| Empty series | No `employeeCountOverTime` → say "headcount history not on file"; show `companySize.employeeCount` and `companySize.range` only, no deltas. |
