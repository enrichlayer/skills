---
name: contact-job-changes
description: Check whether CRM contacts are still at their recorded company, promoted, or moved, using Enrich Layer person data, and enrich new employers. Use for "which of my contacts changed jobs", "find stale CRM records", or "track champions who moved".
---

# Contact Job Changes

Classify each CRM contact as `STILL_THERE`, `PROMOTED`, `MOVED`, or `UNVERIFIED`, compute the stale rate, and enrich movers' new employers.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `contacts` | Yes | — | Rows with `profile_url`, or `{first_name, last_name, company, company_domain, title}`. |
| `recorded_title` | No | — | Title on file; needed to detect promotions. |
| `use_mover_fallback` | No | `true` | Use `enrich_person_search(past_company_name=...)` when lookup fails. |
| `profile_new_employer` | No | `true` | `enrich_company_profile` for movers' new companies. |
| `find_work_email` | No | `false` | Opt-in `enrich_work_email` for movers. |
| `max_contacts` | No | `50` | Hard cap per run. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_person_profile` | 1 base (+1 `use_cache="if-recent"`) | Rows with `profile_url`. |
| `enrich_person_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (no charge on null with `similarity_checks="skip"`) | Rows without URL; uses `company_domain` on record. |
| `enrich_person_search` | 3 per URL returned | Mover fallback; **URLs only** — cap `page_size` at 3. |
| `enrich_company_profile` | 1 with `use_cache="if-present"` (+1 opt-in `funding_data`) | New employer context. |
| `enrich_work_email` | 3 deducted upfront on HTTP 202 (refunded if not found) | Opt-in for movers; **async-only** — results arrive via `callback_url` or dashboard logs. |

Budget example: 40 contacts with URLs (40–80) + 8 movers' companies at 1 credit each with `use_cache="if-present"` (8) = **~48–88**; add 3 per enriched lookup row, up to 9 + 1 per fallback search, 3 per work email.

Guardrails:
- `enrich_credit_balance` first; confirm with the user if the estimate exceeds 20 credits.
- Person lookup always uses `similarity_checks="skip"` to avoid charge-on-null.
- `enrich_person_search` returns profile URLs only; each candidate must be confirmed with `enrich_person_profile` before being called a mover.
- Use `use_cache="if-recent"` when freshness matters (job changes); it adds 1 credit per profile — state this.
- `enrich_work_email` is async-only: it returns HTTP 202, deducts 3 credits upfront, and delivers later. Report `pending (async)` rather than guessing.
- `enrich_person_lookup` returns a `last_updated` ISO datetime and similarity scores; surface both so reviewers can judge freshness and match strength.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; estimate; confirm.
2. **Fetch current state.**
   - With URL: `enrich_person_profile(profile_url=..., use_cache="if-recent")`.
   - Without URL: `enrich_person_lookup(first_name=..., last_name=..., company_domain=<recorded>, title=..., similarity_checks="skip", enrich_profile="enrich")`.
3. **Mover fallback.** If lookup is null and `use_mover_fallback`: `enrich_person_search(first_name=..., last_name=..., past_company_name=<recorded company>, page_size="3")`. Results are URL-only in MCP (`results[].profile` is `null`): enrich at most one candidate whose name matches exactly via `enrich_person_profile(profile_url=..., use_cache="if-present")` (+1 credit); else `UNVERIFIED`.
4. **Classify** using the profile's experiences (entries with no end date are current). A future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) is a placeholder, not a confirmed departure: clamp it to today, treat the role as current, and label the date `"approx (year-only)"`:
   - `STILL_THERE`: a current role at the recorded company and title equivalent to the recorded title (or no recorded title).
   - `PROMOTED`: current role at recorded company, title differs and contains a higher seniority token (Intern < Associate < Manager < Senior Manager < Director < VP < C-level/Founder), or a newer role start date at the same company.
   - `MOVED`: recorded company role has an end date and a different current company exists.
   - `UNVERIFIED`: not found, ambiguous, or no current role.
5. **Stale rate.** `stale % = (MOVED + PROMOTED) / (total − UNVERIFIED) × 100`; also report `UNVERIFIED %`.
6. **New employer.** For each `MOVED`, `enrich_company_profile(url=<new company url>, use_cache="if-present")` (1 credit; omitting `use_cache` falls back to the `if-recent` default and costs more) — dedupe companies first. Add `funding_data="include"` (+1) only when the user wants funding context.
7. **Opt-in emails.** If `find_work_email`, `enrich_work_email(profile_url=...)` for movers only.
8. **Report.** Include start date of the new role and the retrieval date per row. Never fabricate signals or fields.

## Output Format

```markdown
## Job change check — 40 contacts (retrieved 2026-12-15 UTC)
Stale: 22.9% (8 of 35 verified) · Unverified: 12.5%
| Contact | Recorded | Status | Now | Since | New employer size / funding | Work email |
|---|---|---|---|---|---|---|
| Jane Doe | Example Co, Sales Manager | MOVED | Sample Ltd, Director of Sales | 2026-09 | 201-500 / Series B | pending (async) |
```

```json
{
  "retrieved_at": "2026-12-15",
  "summary": {"total": 40, "still_there": 27, "promoted": 2, "moved": 6, "unverified": 5, "stale_pct": 22.9},
  "contacts": [{"input": {"name": "Jane Doe", "company": "Example Co"}, "status": "MOVED", "profile_url": "...",
    "current_company": "Sample Ltd", "current_title": "Director of Sales", "role_start": "2026-09",
    "new_employer": {"url": "...", "size": "201-500", "last_round": "Series B"}, "work_email_status": "pending (async)"}],
  "credits_used_estimate": 60
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — stop. |
| 403 | Out of credits — stop and return partial results. |
| 404 | Profile gone/private → `UNVERIFIED`. |
| 429 | Back off and retry up to 3 times. |
| 503 | Retry once; else `UNVERIFIED (retry_later)`. |
| Empty/null | `UNVERIFIED`; never assume a move without a dated experience entry. |
| Pending `enrich_work_email` | Mark `pending (async)` (3 credits already deducted, refunded if not found); offer `callback_url` or a later dashboard re-check. |
