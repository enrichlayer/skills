---
name: call-prep-brief
description: Produces a crisp one-screen, dated brief for an upcoming conversation in one of three modes — inbound triage, pre-call brief, or discovery call plan — from the attendee's profile, their company's funding and updates, and recent job postings. Use for "prep me for my call", "who is this inbound lead", "discovery plan for tomorrow's meeting", or "call brief".
---

# Call Prep Brief

Give a seller a one-screen, source-dated read on a person and their company, shaped for triage, a pre-call brief, or a discovery plan.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | Yes | `pre-call` | `triage`, `pre-call`, or `discovery`. |
| `attendee` | Yes | — | Profile URL (preferred) or work email. |
| `extra_attendees` | No | — | Up to 3 more profile URLs (pre-call / discovery only). |
| `our_offer` | No | — | One line on what you sell; used to tailor questions. |
| `meeting_date` | No | today | Used for "days since" math. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight when more than one attendee or mode `discovery`. |
| `enrich_disposable_email` | 0 | Triage: flag disposable or free email before spending. |
| `enrich_reverse_email` | 3 (charged on null with `lookup_depth="deep"`) | Email → profile when no URL; use `lookup_depth="superficial"` to avoid null charges. |
| `enrich_person_profile` | 1 base, `skills="include"` 0, `use_cache="if-recent"` +1 (no `extra` — its fields came back all-null live) | Attendee career, `activities`, `articles`. |
| `enrich_company_profile` | 1 base, `funding_data="include"` +1, `use_cache="if-recent"` +1 | Funding and `updates[]`, plus `search_id`. |
| `enrich_job_search` | 2 per request (single page) | Hiring in the past month. |

**Estimates:** triage 0–5 credits · pre-call ≈ 1 + 2 + 2 = **5** per attendee company with `use_cache="if-present"` (+1 per extra attendee), or **7** (+2 per extra attendee) when the account default `use_cache="if-recent"` applies (new accounts default to it, adding 1 to each person and company profile) · discovery ≈ 5–13. Confirm with the user above 20 credits (e.g. 4 attendees at 4 companies).

Charge-on-null: always try `lookup_depth="superficial"` first on `enrich_reverse_email`; only use `"deep"` with user consent.

## Workflow

1. **Pre-flight.** For multi-attendee or discovery runs, `enrich_credit_balance` and quote the estimate.
2. **Resolve the attendee.**
   - URL given → go to step 3.
   - Email given → `enrich_disposable_email(email=<email>)`. If `is_disposable_email` is true, triage ends with "low-quality lead" (0 credits). Otherwise `enrich_reverse_email(email=<email>, lookup_depth="superficial")`. No match → report and stop.
3. **Person.** `enrich_person_profile(profile_url=<url>, skills="include")`. Date each activity for 0 credits: a `link` containing `urn:li:activity:<id>` decodes as `BigInt(id) >> 22n` = Unix epoch ms → UTC `YYYY-MM-DD` (for reshares this is the original post date); non-decodable items are `undated` and are never given a date or called recent. Lead with `activities[]` (live profiles carry up to ~38 rich posts — the best talking-point source), then `headline`, current role + `starts_at`, prior 3 roles from `experiences[]`, education, top skills. `articles[]` is often empty — use it only if present. **Never quote `summary` verbatim** (polluted/lorem-ipsum text has been observed on real profiles); do not paraphrase it either unless it is clearly coherent and corroborated by `experiences[]`. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)".
4. **Company.** From the current experience's company profile URL: `enrich_company_profile(url=<company url>, funding_data="include")`. Extract size, industry, last funding round + date, the newest dated `updates[]` with `posted_on` (a primary talking-point source), `search_id`.
5. **Hiring.** `enrich_job_search(search_id=<id>, when="past-month")` (retry once on HTTP 503); count = `len(job)` if `< 10` and no `next_page_no`, else `"10+"`; summarize by function and the 3 newest titles (`list_date` is an ISO `"YYYY-MM-DD"` string).
6. **Mode-specific synthesis:**
   - **triage:** fit verdict (`Pursue` / `Nurture` / `Disqualify`) from seniority (Director+ → strong), company size vs. ICP, and free/disposable email. Skip step 5 to save credits.
   - **pre-call:** 3 talking points, each tied to a dated fact (new role, funding, update, hiring trend); 1 rapport hook from `activities[]` first, then education; `articles[]` only if non-empty.
   - **discovery:** 5 open questions mapped to observed signals, likely pains for their function, and success criteria to confirm on the call.
7. **Date math.** Days in role = `meeting_date` − `starts_at`; days since funding = `meeting_date` − announced date.
8. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date. If `activities` or `articles` are empty, say "none on file" gracefully and fall back to `headline`, `experiences[]`, and company `updates[]`; never invent a post. Never quote `summary` verbatim.

## Output Format

```markdown
## Call Brief (pre-call) — Jane Doe, VP Ops @ Acme Corp — meeting 2026-12-16
| Fact | Detail | Date |
|---|---|---|
| Role | VP Operations, 74 days in role | started 2026-10-03 |
| Funding | Series C, $40M | 2026-09-12 |
| Hiring | 6 ops roles open | past month to 2026-12-15 |
| Post | Shared a piece on warehouse automation | 2026-12-09 (decoded from activity ID) or undated |

**Talking points:** 1) … 2) … 3) …
**Rapport hook:** …
```

```json
{
  "mode": "pre-call",
  "meeting_date": "2026-12-16",
  "attendee": {"name": "", "title": "", "profile_url": "", "starts_at": "", "days_in_role": 74},
  "company": {"name": "", "last_funding": {"type": "", "date": ""}, "updates": [{"posted_on": "", "summary": ""}]},
  "hiring": {"window": "past-month", "count": 6, "newest": [{"title": "", "posted_on": ""}]},
  "talking_points": [{"point": "", "source_date": ""}],
  "verdict": null,
  "credits_spent": 6
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits — return what was gathered and say which sections are missing. |
| 404 | Profile or company not found — continue with the remaining source and note the gap. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once; then mark the section "temporarily unavailable". |
| No reverse-email match | Report "not resolvable from email"; ask for a profile URL; do not guess. |
| Empty `articles[]` / `activities[]` | "none on file"; lean on `headline`, `experiences[]`, company `updates[]`. |
| Junk/placeholder `summary` | Ignore it; never quote `summary` in the brief. |
| No `search_id` / no jobs | Hiring line reads "no postings returned in the past month". |
