---
name: deal-war-room
description: Build a self-contained, multi-tab HTML deal workspace (Overview, Stakeholders, Relationship Map, Signals, Plays) for one or more target accounts using Enrich Layer data plus an optional LinkedIn Connections.csv export. Use when asked to "build a deal room", "war room for this account", "deal workspace for <company>", or "turn this account dossier into a deal room".
---

# Deal War Room

Turn a target account (or a short list of accounts) into one offline HTML workspace that gives a deal team the account picture, buying committee, warm paths, dated signals, and next plays.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Company profile URL(s) or domain(s) | Yes | — | 1–5 accounts. Domains are resolved with `enrich_company_lookup`. |
| Buying-committee roles | No | `(VP OR Head OR Director OR Chief) AND (Engineering OR Operations OR Procurement OR Finance)` | Boolean string passed to `boolean_role_search`. |
| Stakeholder cap per account | No | 8 | Bounds `enrich_person_profile` calls. |
| Connections CSV path | No | none | LinkedIn `Connections.csv` export; parsed locally, never uploaded. |
| Work emails | No | off | Only when the user opts in; uses `enrich_work_email`. |
| Hiring keyword | No | none | Passed as `keyword` to `enrich_job_search`. |
| `dossier_json` | No | none | JSON output from `account-dossier` for the same account. Its company URL, firmographics, headcount, funding, `updates[]`, open roles, and (if `include_leaders` was on) leaders are reused, and the matching calls are skipped. |
| Output path | No | `deal-war-room.html` | HTML written by `scripts/build_war_room.py`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Use | Cost |
|---|---|---|
| `enrich_credit_balance` | Pre-flight balance check | 0 |
| `enrich_company_lookup` | Domain → company URL (`company_domain`) | 2 (charged even on a null match) |
| `enrich_company_profile` | Overview + dated `updates[]`, `funding_data="include"`, `extra="include"`, `use_cache="if-present"` | 1 + 1 per add-on = 3 (+1 if the `if-recent` default applies) |
| `enrich_employee_count` | Now and `at_date` 6 months ago, both with `use_cache="if-present"` + `coy_name_match="exclude"` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts) | 1 now + `at_date` snapshot 2 (Growth+) or 6 (other plans) = 3 or 7 per account |
| `enrich_employee_list` | Committee via `boolean_role_search`, `enrich_profiles="enrich"`, `page_size` ≤ 10 | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) = `10 + 7N`; optional executive-moves pull with `sort_by` adds `+50`/call and `+10`/employee |
| `enrich_person_profile` | Deeper background for top stakeholders (`use_cache="if-present"`) | 1 each (+1 with `use_cache="if-recent"`) |
| `enrich_job_search` | Open roles as hiring signals (`search_id` from company profile) | 2 per request |
| `enrich_work_email` | Optional work email | 3 deducted up front, refunded if not found; always async (HTTP 202) |

**Typical budget per account:** lookup 2 + profile 3 + counts 3 (Growth+) or 7 (other plans) + committee list (8 employees: `10 + 8×7`) 66 + jobs 2 ≈ **76 credits (Growth+) or 80 (other plans)**; with the optional executive-moves step (5 employees: `10 + 50 + 5×16` = 140) ≈ **216 or 220**; + up to 8 work emails (≤ 24). Rules:

- Call `enrich_credit_balance` before any multi-call batch; abort if the balance is below the estimate.
- Quote the estimate and get explicit user confirmation before any batch above 20 credits (one account already exceeds this).
- Skip `enrich_company_lookup` when the user supplies a company profile URL (avoids the charge-on-null cost).
- With `dossier_json`, skip lookup, profile, headcount, and job calls (saves 9 on Growth+ / 13 on other plans per account, plus the leader pull when the dossier included leaders); typical cost drops to the committee list (≈ 66).
- `enrich_employee_list` and `enrich_job_search` return a single page per MCP call; no cursors are exposed. Do not claim completeness.
- `enrich_work_email` always queues asynchronously (HTTP 202; 3 credits up front, refunded if not found; delivered via `callback_url` or the dashboard Work Email Lookup Logs). Mark rows `pending (async)` and continue; never guess an address.

## Workflow

1. **Collect inputs.** Normalize domains (strip scheme, `www.`). Compute `snapshot_date = today − 182 days` as `YYYY-MM-DD` (or the user's requested window). Keep `snapshot_date` and `growth_window_label` (e.g. `"6m growth"`, `"18m growth"`) in the payload aligned with the snapshot actually fetched so the HTML never labels an 18-month diff "6m growth".
2. **Pre-flight.** Call `enrich_credit_balance`; quote the per-account estimate × accounts; wait for confirmation if > 20 credits.
2b. **Import dossier (optional).** If `dossier_json` is supplied, validate that its `company.url` matches the account, then map `company` / `headcount` / `total_funding` / `funding` / `updates` / `open_roles` / `leaders` into the payload with their original dates, and skip steps 3–5 and 8 for that account. Leaders from the dossier seed the committee; pull only missing roles.
3. **Resolve.** For each domain, `enrich_company_lookup(company_domain=<domain>)`. If null, record "unresolved" and skip the account (credits are already spent; say so).
4. **Overview.** `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")`. Keep `name`, `industry`, `hq`, `company_size`, `funding_data[]`, dated `updates[]`, `search_id`, and `extra` fields only if present. Total funding = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and note `"partial (N undisclosed rounds)"` (individual rounds are often `null`).
5. **Headcount trend.** `enrich_employee_count(url=..., employment_status="current", use_cache="if-present", coy_name_match="exclude")` and the same with `at_date=<snapshot_date>` (same cache policy on both — never mix `if-present` and `if-recent`). Write `snapshot_date`, `overview.growth_pct`, and `overview.growth_window_label` to the payload. Growth % = (now − then) / then × 100; null if `then` is 0 or missing.
6. **Committee.** `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=<roles>, employment_status="current", enrich_profiles="enrich", page_size="<cap, max 10>")`. Do not pass `sort_by` here — the committee only needs functional leaders, and `sort_by` would add `+50`/call and `+10`/employee. Boolean rules: uppercase `AND`/`OR`/`NOT`, parentheses for grouping, quotes around multi-word titles.
   - *Strict company filter:* keep a profile only if its `experiences[]` contains an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null`. Same-name companies, subsidiaries, and parents are dropped so they can never appear as Champions. Set each kept stakeholder's `company` to the account name.
   - *Executive moves (opt-in only):* if the user explicitly asks for recent leadership changes, `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=<exec roles>, employment_status="current", sort_by="recently-joined", page_size="5")` (same company-URL post-filter) — quote its extra cost (`10 + 50 + 5×16` = 140) before running.
7. **Stakeholder depth (optional).** For the top stakeholders lacking detail, `enrich_person_profile(profile_url=..., use_cache="if-present")`. Never quote a person's `summary` verbatim in stakeholder notes or `overview.summary` (junk/placeholder text has been seen live) — write from `headline`, `experiences[]`, and `activities[]`. Assign a deal role from title only: Economic Buyer (Chief/VP with budget title), Champion (Director/Head in the user's domain), Evaluator (Manager/IC), Blocker risk (Procurement/Legal/Security). Label as "inferred from title".
8. **Hiring signals.** If `search_id` exists, `enrich_job_search(search_id=..., when="past-month", keyword=<optional>)`; retry once on HTTP 503. Each posting becomes a signal dated by its `list_date` (an ISO `"YYYY-MM-DD"` string); report `"10+"` open roles when `next_page_no` is present. 0 postings → note "0 LinkedIn postings (may recruit off-LinkedIn)".
8b. **Company update and funding signals (0 extra credits).** From the profile already fetched, add each `updates[]` item with `posted_on` in the last 90 days as a signal (`type="update"`, `detail` = ≤ 15-word paraphrase of `text`, `source="enrich_company_profile updates[]"`), and each `funding_data[]` round in the last 12 months (`type="funding"`, dated by `announced_date`).
9. **Warm paths (optional, local only).** `python3 scripts/parse_connections.py Connections.csv --stakeholders stakeholders.json --company "<Account Name>"` matches (stakeholders that omit `"company"` inherit `--company`, so `company_colleague` matches still work) by profile URL, normalized name, or same company + overlapping title. Map results strictly by `match_type`: `profile_url`, and `name` (companies match or one is unknown), are verified direct connections → stakeholder `connection` field and Relationship Map rows with `type="connected"`; `company_colleague` is someone you know who works at the account, not a connection to that stakeholder → `type="colleague_at_account"`; `name_only_unverified` (same name, different company) is never a warm path — omit it or list it as "unverified name match" for manual review.
10. **Work emails (opt-in).** `enrich_work_email(profile_url=...)` per chosen stakeholder; the call returns HTTP 202, so set `email_status` to `pending` (rendered "pending (async)") until the result arrives, then `found` or `not_found`.
11. **Plays.** Draft 2–4 plays tied to specific dated signals (e.g., "Hiring 6 data engineers since 2026-11 → lead with onboarding velocity"). Each play cites the signal it relies on.
12. **Render.** Write the JSON payload (schema below) and run `python3 scripts/build_war_room.py payload.json deal-war-room.html`.

Never fabricate signals, people, emails, or fields. Stamp every claim with its API retrieval date (`as_of` / `source_date`).

## Output Format

1. Markdown summary in chat: one row per account (`Account | Employees | 6m growth | Stakeholders | Warm paths | Open roles | As of`).
2. `payload.json`:

```json
{
  "generated_at": "YYYY-MM-DD",
  "accounts": [{
    "name": "", "domain": "", "as_of": "YYYY-MM-DD",
    "snapshot_date": "YYYY-MM-DD",
    "overview": {"industry": "", "hq": "", "employee_count": 0, "growth_pct": 0.0, "growth_window_label": "6m growth", "funding_total_usd": 0, "summary": "written from headline/experiences/updates, never a quoted person summary"},
    "stakeholders": [{"full_name": "", "company": "<Account Name>", "title": "", "role": "", "profile_url": "", "work_email": "", "email_status": "found|pending|not_found", "connection": "", "source_date": "YYYY-MM-DD"}],
    "relationships": [{"from": "", "to": "", "type": "connected|colleague_at_account|reports_to|former_colleague", "note": ""}],
    "signals": [{"date": "YYYY-MM-DD", "type": "hiring|headcount|funding|leadership|update", "detail": "", "source": "tool name"}],
    "plays": [{"title": "", "owner": "", "priority": "high|medium|low", "steps": [""]}]
  }]
}
```

3. `deal-war-room.html`: self-contained (inline CSS/JS, no CDN), account switcher, five working tabs, `#1E1E1E` / `#19F9D8` palette with light-mode fallback.

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing/invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop, report `enrich_credit_balance`. |
| 404 | Profile not found — mark the account/stakeholder as unavailable, continue. |
| 429 | Rate limited — back off (2s, 4s, 8s) up to 3 retries, then report partial results. |
| 503 | Upstream fetch failed — retry once; otherwise leave the section empty with a note. |
| Null lookup / empty list | Report "no match" explicitly (note credits charged); never substitute guesses. |
| `enrich_work_email` pending | Set `email_status="pending"`, render "pending (async)", offer a later re-check. Offer `enrich_personal_email` only on explicit opt-in. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Stakeholder fails company-URL post-filter | Drop it; never list same-name/subsidiary people as Champions. |
| Malformed CSV | `parse_connections.py` raises "No 'First Name,Last Name' header row" — ask for a fresh export. |
