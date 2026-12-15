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

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Notes |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight |
| `enrich_person_lookup` | 2 (charges on null unless `similarity_checks="skip"`) | Only when no `profile_url` |
| `enrich_person_profile` | 1 (+1 `if-recent`) | Always |
| `enrich_company_profile(funding_data="include")` | 2 (+1 `if-recent`) | Always |
| `enrich_job_search` | 2 | Single page per MCP call |
| `enrich_work_email` | 3 (refunded if not found) | Opt-in only; may be pending (async via `callback_url`) |

- Typical: **5–7 credits** (5 with `use_cache="if-present"`; 7 when the `if-recent` default — new accounts — adds 1 to both profile calls), **8–10** with email, +2 with lookup. Run `enrich_credit_balance` first; confirm if a multi-prospect batch exceeds 20 credits.

## Workflow

1. `enrich_credit_balance`.
2. No URL → `enrich_person_lookup(first_name, last_name, company_domain, similarity_checks="include")`; warn it charges on null.
3. `enrich_person_profile(profile_url)`: collect `activities[]` (title, link), `articles[]` (title, `published_date`), `experiences[]` (current role `starts_at`).
4. `enrich_company_profile(url=company_url, funding_data="include")`: `updates[]` (`posted_on`), `funding_data[]` (`announced_date`, `funding_type`), `search_id`.
5. `enrich_job_search(search_id, when="past-month", keyword=<prospect function>)`: keep job titles and `list_date`.
6. `cutoff` = today − `signal_window_days`. Candidate hooks must have a date ≥ cutoff (activities lack dates — use only if the user accepts "undated" and label it).
7. Pick one hook by priority: prospect article > new role (`starts_at` ≤ 90 days) > company funding > company update > relevant job listing.
8. Draft ≤ 120 words: subject ≤ 6 words; line 1 cites the hook with its date; 1–2 lines linking hook to `offer`; one soft CTA. No hook → role/priority fallback, labelled "fallback: no dated signal".
9. If `find_email=true`: `enrich_work_email(profile_url)`. If pending, return the draft with `email_status="pending"` and tell the user to retry later or supply a `callback_url`. Personal email/phone only if the user explicitly opts in.
10. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Field | Value |
|---|---|
| Hook | Article "…" (published 2026-11-30) |
| Subject | … |
| Body | … |
| Work email | found / pending / not found / not requested |

JSON:

```json
{"prospect": {"name": "", "title": "", "profile_url": ""}, "hook": {"type": "article|new_role|funding|update|job|fallback", "detail": "", "date": "YYYY-MM-DD", "source_field": ""}, "subject": "", "body": "", "work_email": {"status": "found|pending|not_found|not_requested", "value": null}, "as_of": "YYYY-MM-DD"}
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
| `enrich_work_email` pending | Return `pending`; never invent or pattern-guess an address. |
