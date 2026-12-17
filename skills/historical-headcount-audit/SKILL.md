---
name: historical-headcount-audit
description: Reconstruct a company's headcount around past milestones from its recorded employee-count history (companySize.employeeCountOverTime) and, on request, check a user-supplied list of profile URLs for recent departures. Use for "what was their headcount before the layoff", "did they shrink after the acquisition", "quarterly headcount trend", or "did these people leave".
---

# Historical Headcount Audit

Point-in-time headcount forensics: read the company's recorded headcount series, match each chosen milestone to the nearest recorded point, and flag contractions or growth around funding, M&A or suspected layoffs. Reduced scope on v3: counts come only from the dates in `companySize.employeeCountOverTime` (no count at an arbitrary date), and there is no employee list, so the departure audit only checks profile URLs the user supplies.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or a domain/name to resolve (free). |
| `milestones` | No | Last 8 quarter-ends + latest point | List of `YYYY-MM-DD` dates with labels (e.g. `pre-Series B`, `post-acquisition`, `suspected layoff`). |
| `event_dates` | No | — | Known funding / M&A / restructuring dates; the skill derives −90/−30/+30/+90/+180 day checkpoints. |
| `max_events` | No | `6` | Cap on auto-derived anchor events shown (most recent first), for readability. |
| `max_gap_days` | No | `45` | A milestone with no recorded point within this many days shows `n/a`. |
| `include_departures` | No | `false` | Opt-in departure check on `departure_profiles`. |
| `departure_profiles` | With `include_departures` | — | Profile URLs of suspected leavers (pasted list, CSV or CRM export). v3 has no employee list, so the skill cannot find leavers itself. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Resolve a domain to the company profile URL. |
| `search_companies` | 0 | Resolve a name when no domain is given. |
| `get_company_profile` | 1 base; +1 `funding`, +1 `acquisitions` when non-empty; +9 if fetched live | One call returns `companySize.employeeCountOverTime[]`, `companySize.employeeCount`, `headcountGrowthMetrics`, funding round dates and acquisition dates. |
| `get_more` | Same as `get_company_profile` | Only if `employeeCountOverTime` or `funding.rounds` is left out of the answer and named in `more`. |
| `get_person_profile` | 1 base; +9 if fetched live | Opt-in departure check, one call per supplied profile URL. |

Every answer carries `creditCost`; sum it and report the actual total next to the estimate. 404s and errors are free.

Budget example (default, no departures): resolution (0) + profile with `funding` and `acquisitions` (3) = **~3 credits** from the stored copy; worst case **12** if the profile has to be fetched live. Every milestone reads from the same series, so more milestones cost nothing extra. Opt-in departures on 10 supplied profiles: +10 (worst case +100 live) → **~13 credits**, worst case 112.

Guardrails:
- There is no credit-balance tool. Quote the estimate (stored-copy price and live worst case) and wait for confirmation before more than five paid calls or above 20 credits — in practice, before any departure check of 6+ profiles.
- Resolve names and domains with the free search tools; never guess a profile URL.
- Not available on v3 yet: headcount at an arbitrary past date and employee lists. The skill uses the nearest recorded point (shown with its own date, never interpolated) and only checks user-supplied profiles. It does not guess leavers or run extra paid calls to find them.
- Counts are derived from public profile data and can lag real-world changes; treat them as directional.

## Workflow

1. **Estimate.** Default run: 3 credits (worst case 12 live). With `include_departures`: + 1 per supplied profile (worst case +10 each). Quote it; confirm if more than five paid calls or above 20 credits.
2. **Resolve.** URL given → use it. Domain → `search_company_logos(q="acme.example")`, keep the match whose `domain.resolved` equals the domain. Name only → `search_companies(q="Acme")`, pick by domain, location and size, and say when several match. Stop if nothing matches (free).
3. **Fetch.** `get_company_profile(url="https://www.linkedin.com/company/acme-example", funding="include", acquisitions="include")`. Pass `maxAgeSeconds=604800` only if the user asks for this week's data (likely +9). If `more` names `employeeCountOverTime` or `funding.rounds`, re-quote and call `get_more(cursor=...)` once per needed cursor.
4. **Anchor events.** Collect `funding.rounds[].announcedDate` (with `fundingType`), `acquisitions.acquired[].announcedDate`, `acquisitions.acquiredBy.announcedDate`, plus user `event_dates`. Year-only or month-only dates stay approximate: anchor on the first day of the period and mark the event `approx`.
5. **Build milestones.** Show at most `max_events` auto-derived events, most recent first; list any extra rounds and add them if the user asks (no extra cost). For each event date `E`, add `E−90d`, `E−30d`, `E+30d`, `E+90d`, `E+180d` (skip future dates). If no events and no `milestones`, use the last 8 calendar quarter-ends plus the latest recorded point. Deduplicate, sort ascending, format `YYYY-MM-DD`.
6. **Match to recorded points.** For each milestone take the `employeeCountOverTime[]` point with the nearest `date`; show that point's own date and the gap in days. Gap > `max_gap_days`, or milestone before the first point → `n/a`. Never interpolate between points. If two milestones map to the same point, keep both rows but note the shared point (the delta between them is not a measurement).
7. **Compute deltas.** For consecutive distinct points: `delta = value_t − value_{t−1}`, `pct = delta / value_{t−1} × 100` (1 decimal). For each event: `pre` = point matched to `E−30d`, `post` = point matched to `E+90d`, `event_impact_pct = (post − pre)/pre × 100`; skip when either is `n/a` or both map to the same point.
8. **Flag patterns.**
   - `CONTRACTION`: any drop ≤ −5% between points ~a quarter apart, or ≤ −8% within 90 days.
   - `POST_EVENT_GROWTH`: event_impact_pct ≥ +10%.
   - `POST_MA_SHRINK`: event_impact_pct ≤ −5% after an acquisition.
   - `FLAT`: all deltas within ±2%.
   Also show `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `velocity`, `lastComputedAt`) when present, and `companySize.employeeCount` as today's listed employee profiles, labelled separately from the series.
9. **Departure check (opt-in, `include_departures=true`).** Not available on v3 yet: finding leavers (employee list). Say so, and ask for `departure_profiles` if none were supplied; without them, skip this section. For each URL: `get_person_profile(profile="https://www.linkedin.com/in/example-cfo")`. Find `experience[]` entries whose `company.url` matches the company URL (normalize trailing slashes and `www.`; same-name companies are a different company). Classify: `left` (latest matching entry has `endDate`), `still current` (an entry with no `endDate`), `no match` (company not in history). Show `endDate` as given (`2026` → "2026 (year-only)"). Group leavers by `jobFunction`, else by `title`. Note the current employer from `currentCompanies[]`. This is a check of the supplied list, not a census.
10. **Report.** Stamp each count with its recorded point date and the profile's `meta.updatedAt`. Report `creditCost` total vs estimate. Never fabricate points or fields; a missing series means "not on file".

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
Flags: CONTRACTION (Q2-26)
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
  "events": [{"type": "funding", "funding_type": "series_b", "date": "2026-02-10", "pre": 405, "post": 360, "impact_pct": -11.1}],
  "employee_count_now": 344,
  "headcount_growth_metrics": {"annualGrowthRate": -0.142, "trend": "declining", "lastComputedAt": "2026-12-01"},
  "flags": ["CONTRACTION"],
  "departures": [{"profile_url": "https://www.linkedin.com/in/example-cfo", "title": "CFO", "ended": "2026-05", "function": "Finance", "status": "left"}],
  "not_available_on_v3": ["headcount at arbitrary dates", "employee list for departures"],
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
