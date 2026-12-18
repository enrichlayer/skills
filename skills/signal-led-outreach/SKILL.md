---
name: signal-led-outreach
description: Drafts a concise cold email for one person grounded in a single verifiable, dated Enrich Layer signal (posts, articles, role change, company update, funding, or job listing), with opt-in work email lookup. Use when the user says "write a cold email to this person", "signal-based outreach", or "personalize an email from their LinkedIn".
---

# Signal-Led Outreach

Find one real, dated hook for a prospect and write a short email around it — or a clearly labelled role-based fallback when no recent hook exists.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `profile_url` | Yes* | — | LinkedIn person URL. *Or `first_name` + `last_name` + `company_domain`. |
| `company_url` | No | Current employer from profile | LinkedIn company URL. |
| `offer` | No | from `.enrichlayer/gtm-context.md` | One line on what you sell. |
| `signal_window_days` | No | 90 | Max age of a usable hook. |
| `find_email` | No | `false` | Opt-in `enrich_work_email`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Notes |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight |
| `enrich_person_lookup` | 2 (charges on null unless `similarity_checks="skip"`) | Only when no `profile_url` |
| `enrich_person_profile` | 1 (+1 `if-recent`) | Always |
| `enrich_company_profile(funding_data="include")` | 2 (+1 `if-recent`) | Always |
| `enrich_job_search` | 2 | Single page per MCP call (up to 10 jobs); retry once on 503 |
| `enrich_work_email` | 3 deducted up front (refunded if not found) | Opt-in only; always async (HTTP 202) → `pending (async)` via `callback_url` or dashboard logs |

- Typical: **5–7 credits** (5 with `use_cache="if-present"`; 7 when the `if-recent` default — new accounts — adds 1 to both profile calls), **8–10** with email, +2 with lookup. Run `enrich_credit_balance` first; confirm if a multi-prospect batch exceeds 20 credits.

## Workflow

1. `enrich_credit_balance`.
2. No URL → `enrich_person_lookup(first_name, last_name, company_domain, similarity_checks="include")`; warn it charges on null.
3. `enrich_person_profile(profile_url=<profile_url>)`: collect `activities[]` (title, link — the richest hook source; live profiles carry up to ~38 posts), `headline`, `experiences[]` (current role `starts_at`), and `articles[]` (title, `published_date`) — `articles[]` is often empty; skip it gracefully. **Never quote `summary` verbatim** (polluted/lorem-ipsum text has been observed on real profiles) and never build the hook from it.
4. `enrich_company_profile(url=<company_url>, funding_data="include")`: dated `updates[]` (`posted_on` — announcements and launches), `funding_data[]` (`announced_date`, `funding_type`), `search_id`.
5. `enrich_job_search(search_id=<search_id>, when="past-month", keyword=<prospect function>)`; retry once on HTTP 503. Keep job titles and `list_date` — an ISO `"YYYY-MM-DD"` string (not a `{day, month, year}` object).
6. Date every activity for 0 credits before filtering: `activities[]` carry no date field, but a LinkedIn `link` containing `urn:li:activity:<id>` (or `activity-<id>`) encodes its timestamp. Compute `BigInt(id) >> 22n` = Unix epoch milliseconds → UTC date `YYYY-MM-DD` (verified 11/11 against live `updates[].posted_on`). Caveat: for reshares and likes the ID is the original post's date, so it is an upper bound on activity age. Items whose `link` has no decodable ID are labelled `undated`.
7. `cutoff` = today − `signal_window_days`. Every hook, including decoded activities, must have a date ≥ cutoff. Never call an activity "recent" unless its decoded date passes the cutoff.
8. Pick one hook by priority: in-window decoded `activities[]` post relevant to `offer` > company `updates[]` (dated) > relevant job listing (`list_date`) > new role (`starts_at` ≤ 90 days) > company funding > prospect article (only if `articles[]` is non-empty) > `undated` activity (last resort; reference it as "your post on …" with no recency claim and label it `undated`).
9. Draft ≤ 120 words: subject ≤ 6 words; line 1 cites the hook with its date; 1–2 lines linking hook to `offer`; one soft CTA. No hook → role/priority fallback, labelled "fallback: no dated signal".
10. If `find_email=true`: `enrich_work_email(profile_url)`. The call always queues (HTTP 202): return the draft with `email_status="pending (async)"` and tell the user to retry later or supply a `callback_url`. Personal email/phone only if the user explicitly opts in.
11. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Field | Value |
|---|---|
| Hook | Post on warehouse automation (activity ID decoded: 2026-11-28) or company update (posted 2026-11-30) |
| Subject | … |
| Body | … |
| Work email | found / pending (async) / not found / not requested |

JSON:

```json
{"prospect": {"name": "", "title": "", "profile_url": ""}, "hook": {"type": "activity|update|job|new_role|funding|article|undated_activity|fallback", "detail": "", "date": "YYYY-MM-DD | undated", "date_source": "activity_id_decode|posted_on|list_date|starts_at|announced_date|published_date", "source_field": ""}, "subject": "", "body": "", "work_email": {"status": "found|pending (async)|not_found|not_requested", "value": null}, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return the draft without the email step. |
| 404 | Profile not found — ask for a correct URL. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; continue with remaining sources. |
| Null person lookup | Report no match (2 credits spent); do not guess a URL. |
| No dated signals | Labelled fallback draft. |
| Activity `link` without a decodable ID | Label `undated`; rank below every dated source; never call it recent. |
| Empty `articles[]` / `activities[]` | Skip that source silently and move down the priority list. |
| Junk `summary` | Ignore; never quote it. |
| `enrich_work_email` HTTP 202 | Return `pending (async)`; never invent or pattern-guess an address. |
