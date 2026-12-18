---
name: historical-headcount-audit
description: Reconstruct a company's headcount at specific past dates and optionally audit recent departures with Enrich Layer. Use for "what was their headcount before the layoff", "did they shrink after the acquisition", "quarterly headcount trend", or "who left recently".
---

# Historical Headcount Audit

Point-in-time headcount forensics: measure employee counts at chosen historical milestones and, on request, pair them with a recent-departures sample.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Company profile URL, or a domain/name to resolve. |
| `milestones` | No | Last 8 quarter-ends + today | List of `YYYY-MM-DD` dates with labels (e.g. `pre-Series B`, `post-acquisition`, `suspected layoff`). |
| `event_dates` | No | — | Known funding / M&A / restructuring dates; the skill derives −90/−30/+30/+90 day checkpoints. |
| `include_departures` | No | `false` | Opt-in departure audit (`enrich_employee_list`, `employment_status="past"`). |
| `max_events` | No | `6` | Cap on auto-derived anchor events (most recent first). |
| `departure_sample` | No | `10` | Number of recent leavers to list (`page_size`). |
| `departure_profiles` | No | `false` | If true, uses `enrich_profiles="enrich"` (caps `page_size` at 10). |
| `country` | No | — | Optional country filter for the departure audit. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null match) | Only if no profile URL is given. |
| `enrich_company_profile` | 1 base with `use_cache="if-present"` (+1 per `funding_data`/`acquisitions`) | Current context, funding and acquisition dates to anchor milestones. |
| `enrich_employee_count` | Always `use_cache="if-present"` + `coy_name_match="exclude"`: 1 for today; each `at_date` snapshot costs 2 (Growth+) or 6 (other plans), confirmed live. Omitting `use_cache` returns HTTP 400 on accounts defaulting to `if-recent`. | One call per milestone with `at_date`, plus one baseline call (1). |
| `enrich_employee_list` | 3/employee + `sort_by` (`+50`/call, `+10`/employee — e.g. 64 for a single enriched leaver); `country` `+3`/employee; `enrich_profiles="enrich"` `+1`/employee | Opt-in departure audit (`include_departures=true`), one page per call. |

Budget example (default, no departures): lookup (2) + profile with `funding_data` and `acquisitions` (3) + baseline count (1) + 9 `at_date` milestone counts (18 on Growth+, 54 on other plans) = **~24 credits (Growth+) or ~60 (other plans)**. Opt-in departures: 10 leavers without `sort_by` = 30 (filter `ends_at` locally); with `sort_by="recently-left"` `50 + 10×13` = 180. Adding `country` adds 30; `enrich_profiles="enrich"` adds 10.

Guardrails:
- Run `enrich_credit_balance` first; confirm with the user if the estimate exceeds 20 credits.
- `enrich_company_lookup` charges even when nothing matches — skip it when a URL is supplied.
- **Single-page limit:** `enrich_employee_list` returns one page per MCP call; with `enrich_profiles="enrich"`, `page_size` is capped at 10. The departure list is a recent sample, not a full census.
- Counts are derived from public profile data and can lag real-world changes; treat them as directional.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; estimate = profile + 1 baseline + (#milestones × 2 on Growth+ or × 6 on other plans) (+2 if lookup); only with `include_departures`: + departure_sample × 3 (or 50 + departure_sample × 13 with `sort_by`), `+3`/leaver with `country`, `+1`/leaver with `enrich_profiles="enrich"`. Confirm if > 20.
2. **Resolve.** If only a name/domain: `enrich_company_lookup(company_domain=..., company_name=...)`. Stop if null.
3. **Anchor events.** `enrich_company_profile(url=..., funding_data="include", acquisitions="include", use_cache="if-present")`. Collect announced funding round dates and acquisition dates from the response plus any user-supplied `event_dates`.
4. **Build milestones.** Keep at most `max_events` (default 6) auto-derived events, most recent first. If `funding_data[]` has more than 6 rounds, list the extra rounds, re-quote the estimate with them included, and add them only after the user confirms. For each event date `E`, add `E−90d`, `E−30d`, `E+30d`, `E+90d`, `E+180d` (skip future dates). If no events, use the last 8 calendar quarter-ends plus today. Deduplicate and sort ascending; format as `YYYY-MM-DD`.
5. **Measure.** For each milestone call `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date="YYYY-MM-DD", employment_status="current")`. Also call `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", employment_status="current")` once without `at_date` for today's baseline. Keep the same cache policy for every point — never mix policies within one series.
6. **Compute deltas.** For consecutive points: `delta = count_t − count_{t−1}`, `pct = delta / count_{t−1} × 100` (1 decimal). For each event: `pre = count(E−30d)`, `post = count(E+90d)`, `event_impact_pct = (post − pre)/pre × 100`.
7. **Flag patterns.**
   - `CONTRACTION`: any quarter-over-quarter drop ≤ −5% or any 90-day drop ≤ −8%.
   - `POST_EVENT_GROWTH`: event_impact_pct ≥ +10%.
   - `POST_MA_SHRINK`: event_impact_pct ≤ −5% after an acquisition.
   - `FLAT`: all deltas within ±2%.
8. **Departure audit (opt-in, `include_departures=true`).** Default (low cost): `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="past", page_size="<departure_sample>", enrich_profiles="skip"|"enrich", country=...)` and sort by `ends_at` locally. Add `sort_by="recently-left"` (`+50` per call, `+10` per employee) only if the user confirms the surcharge. Every row returned with `employment_status="past"` is a leaver: keep it even when its `ends_at` is a year-only `{day: 31, month: 12, year: YYYY}` placeholder — show the leave date as `"YYYY (year-only)"`. Year-only `ends_at` is only ignored when confirming *current* employment elsewhere, never as a reason to drop a past departure. Group leavers by title function (Eng, Sales, G&A, etc.) where titles are returned; note leave dates when present.
9. **Report.** Stamp each count with its `at_date` and the retrieval date. Never fabricate signals or fields; if a count is null, show `n/a` and exclude it from deltas.

## Output Format

```markdown
## Headcount audit — Example Co (retrieved 2026-12-15 UTC)
| Date | Label | Headcount | Δ | Δ % |
|---|---|---|---|---|
| 2025-12-31 | Q4-25 | 412 | — | — |
| 2026-03-31 | Q1-26 | 398 | −14 | −3.4% |
| 2026-06-30 | post-layoff +30d | 351 | −47 | −11.8% |

Flags: CONTRACTION (Q2-26)
### Recent departures (opt-in; sample of 10, one page)
| Name | Last title | Left | Function |
|---|---|---|---|
```

```json
{
  "company_url": "https://www.linkedin.com/company/example",
  "retrieved_at": "2026-12-15",
  "series": [{"date": "2026-03-31", "label": "Q1-26", "headcount": 398, "delta": -14, "delta_pct": -3.4}],
  "events": [{"type": "funding", "date": "2026-02-10", "pre": 405, "post": 360, "impact_pct": -11.1}],
  "flags": ["CONTRACTION"],
  "departures": [{"profile_url": "...", "title": "Account Executive", "ended": "2026-05", "function": "Sales"}],
  "credits_used_estimate": 54
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — ask user to reconnect. |
| 403 | Insufficient credits — stop and show balance. |
| 404 | Company URL not found — ask for a corrected URL. |
| 429 | Back off exponentially, retry up to 3 times, resume remaining milestones. |
| 503 | Retry once; otherwise mark the milestone `retry_later`. |
| Empty/null | Null count → `n/a`; empty departure list → "no recent leavers returned". Null lookup → stop (credits already spent; tell the user). |
| Pending `enrich_work_email` | Not used by this skill. |
