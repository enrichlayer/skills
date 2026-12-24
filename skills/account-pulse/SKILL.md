---
name: account-pulse
description: Checks up to 25 accounts for dated 30-day buying triggers (funding rounds, company posts, and role changes of buyers you supply) with Enrich Layer for about 1–2 credits per account from stored copies, plus current open-posting counts as context, and writes an evidence-cited opener for each triggered account. Buyers come from profile URLs you provide, because v3 has no role lookup or employee list yet. Use when the user says "what changed at my accounts", "account pulse", or "find buying triggers this month".
---

# Account Pulse

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Scan a short account list for verifiable buying triggers from the last 30 days and pair each triggered account with a cited opener.

Reduced on v3: there is no role lookup, employee list or job search yet. The skill does not find a buyer, list recent joiners or leavers, or count postings by function or date. Buyers come from profile URLs the user supplies (from a CRM export or CSV); a supplied buyer who started or left the role inside the window counts as a trigger. Hiring is shown as the current open-posting count (`jobs.count`), which is context, not a dated trigger.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `domains` or `company_urls` | Yes | — | Up to 25 accounts. |
| `buying_function` | Yes | — | e.g. `security`, `finance`, `revops`. Used to word the opener and to check a supplied buyer's title; it does not drive a role search (not available on v3). |
| `buyer_urls` | No | — | Person profile URLs per account (e.g. from a CRM export). Without them, the Buyer column reads "not supplied". |
| `window_days` | No | 30 | Trigger look-back window. |
| `max_age_days` | No | 7 | Oldest stored copy accepted (`maxAgeSeconds = max_age_days × 86400`). 7 keeps the 30-day window current; older copies can miss recent events, smaller values force more live fetches. If the user asks for stored copies or lowest cost, set `max_age_days=30` (2592000) (the footer notes that events after each As of date may be missing). |
| `include_email` | No | `false` | Opt-in work email for each supplied buyer on a triggered account. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | only when given a domain |
| `enrichlayer_company_enrich(url=<url>, funding="include", activities="include", maxAgeSeconds=<max_age_days × 86400>)` | 1 base; +1 when `funding` returns data; `activities` 0; +9 when fetched live | 1–2 (up to 11 live) |
| `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)` | 0 | only when every post returned in `activities.posts[]` falls inside the window (whatever the count) |
| `enrichlayer_results_more(cursor=<funding.rounds cursor>)` | same as the profile lookup | only when `funding.summary.lastRoundDate` ≥ cutoff |
| `enrichlayer_people_profile_enrich(profile=<buyer url>, maxAgeSeconds=<max_age_days × 86400>)` | 1 base; +9 when fetched live | 1 per supplied buyer |
| `enrichlayer_people_profile_enrich(..., workEmail="include")` (opt-in) | +1 per work email returned | 0–1 |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` (opt-in fallback) | 1 (0 when not found) | only when `workEmail` returned none |

- Default estimate from stored copies ≈ **1–2 credits per account** (25 accounts ≈ 25–50), plus 1 per supplied buyer. Worst case adds +9 for every profile fetched live (25 accounts ≈ up to 275, before buyers); with `max_age_days=7`, accounts not looked up this week are likely to be fetched live.
- Example: 10 accounts, 4 return funding data, 3 supplied buyers → 10 + 4 + 3 = **17 credits** from stored copies; worst case 17 + 13 × 9 = 134.
- Domain resolution, activities and the post archive are free. 404s and errors are not charged.
- Quote the estimate and wait for confirmation before running. There is no credit-balance tool; never claim to know the remaining balance. Report the actual total as the sum of `creditCost` across all calls.

## Workflow

1. Cap at 25 accounts, dedupe. Show the estimate (stored copy and live worst case); confirm. If the user pre-approves a budget, compute the live worst case (estimate + 9 × number of profiles). If it exceeds the budget, raise `max_age_days` to 30. If the worst case still exceeds the budget with `max_age_days=30`, proceed only in order of priority (companies first, then buyers). Before each call, check running `creditCost` sum + that call's maximum (11 for a company, 10 for a person) ≤ budget; skip and list any call that fails the check. State in the footer that the worst case exceeded the budget and how it was handled.
2. Resolve domains only when no company URL was given: `enrichlayer_company_logo_search(q=<domain>)`, keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. No exact match → list the account as unresolved (0 credits).
3. `cutoff` = today − `window_days` (e.g. 2026-12-15 − 30 = 2026-11-15).
4. `enrichlayer_company_enrich(url=<url>, funding="include", activities="include", maxAgeSeconds=<max_age_days × 86400>)`. Triggers:
   - Funding: `funding.rounds[]` with `announcedDate` ≥ cutoff (detail from `fundingType`, `moneyRaisedUsd`, lead investors with `isLead`). If `funding.rounds` is listed in `more`, do not page. Use `funding.summary.lastRoundDate` when present: before the cutoff → "no funding in window (last round <date>)"; on or after the cutoff → call `enrichlayer_results_more` once for round detail and quote its cost. Neither present → funding "not on file".
   - Company posts: `activities.posts[]` with `publishedDate` ≥ cutoff. If every post returned is inside the window (whatever the count), the sample does not reach the cutoff: call `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)` (free) and use those posts instead. Read page 1 only; if all 50 are inside the window, report "50+ posts (first page only)" and do not page further. If the oldest post read is still on or after the cutoff, state "posts checked back to <oldest date> only".
   - Two trigger tiers. **Function**: funding, supplied-buyer role changes, incidents, and posts whose title relates to `buying_function` (including launches that plausibly touch it). **General**: other company events (acquisition, expansion, leadership change). List at most 3 qualifying posts per account. Launches unrelated to `buying_function` are not triggers; report them as "N general launches in window". Other posts are reported as "N posts in window, none relevant".
   - Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD` strings; a year- or month-only date counts only if the whole period is ≥ cutoff, otherwise label it "approx" and do not use it as the opener's trigger.
   - Stamp the account with `meta.updatedAt`.
5. Hiring context: report `jobs.count` in the Open postings column. It is not a trigger and says nothing about titles or the buying function. Missing → "not on file"; 0 → "0 postings listed (may recruit elsewhere)". Optional context: `headcountGrowthMetrics.trend` with `lastComputedAt`.
6. Buyer (supplied URLs only): finding a buyer by role, and listing recent joiners or departures, is not available on v3 yet. For each account with a supplied buyer URL, `enrichlayer_people_profile_enrich(profile=<buyer url>, maxAgeSeconds=<max_age_days × 86400>)`. Keep the person only if `experience[]` has an entry with no `endDate` whose `company.url` equals the account URL (normalize trailing slashes and `www.`). Role triggers on that entry:
   - New in role: `startDate` ≥ cutoff.
   - Departure: an `experience[]` entry at the account with `endDate` ≥ cutoff (the person is then not the buyer; report the departure).
   - Check the title against `buying_function`; a mismatch is reported, not dropped.
   No supplied buyer → Buyer "not supplied"; never guess names, titles or emails.
7. Opt-in email (triggered accounts with a verified buyer only): add `workEmail="include"` to the step-6 call; use addresses with `type: "work"` in `contactInformation.emails[]`. None returned → `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain.resolved>, limit=3)`; only `valid` counts as confirmed, `catchall` is labelled as such.
8. Never quote a person's `about` text verbatim.
9. Opener: one complete sentence of 35 words or fewer, with exactly one dated trigger plus one clause linking it to `buying_function`. No ellipses or placeholders, and no claims about the account beyond the cited trigger. Cite the trigger most related to `buying_function`; if none is, cite the newest. Describe the trigger only in words taken from its title or fields, and do not characterise the product or event beyond that. E.g. "Congrats on the Series B announced 2026-11-20; teams scaling that fast usually revisit how security reviews keep up with new hires." No trigger → "No verified trigger in window"; use a role-based opener and label it as such.
10. Count function and general triggers separately (qualifying posts up to 3). An account with only irrelevant posts or general launches gets "No verified trigger in window". Rank by function-trigger count, then general-trigger count, then the date of the cited trigger (newest first). Never fabricate signals or fields; stamp every claim with its date.

## Output Format

Default to the table plus up to 2 note lines per account. The Triggers cell holds only qualifying triggers; negative findings (no funding, irrelevant posts) go in the Funding column or a note. Label each trigger "function" or "general". Per-account notes cover only things that vary by account: window coverage, borderline posts, buyer check, stored-copy age. Emit JSON or CSV only when asked or when there are more than 10 accounts. State credits once, in the footer.

| Account | Triggers (tier, date) | Funding (last round date) | Open postings (current, all functions, undated) | Buyer | Title | Opener | As of |
|---|---|---|---|---|---|---|---|

JSON:

```json
[{"account": "", "company_url": "", "triggers": [{"type": "funding|post|new_in_role|departure", "tier": "function|general", "detail": "", "date": "YYYY-MM-DD", "source_field": "funding.rounds[].announcedDate | funding.summary.lastRoundDate | activities.posts[].publishedDate | posts[].publishedDate | experience[].startDate | experience[].endDate"}], "funding_last_round": "YYYY-MM-DD | not on file", "jobs_count": "12 | not on file", "buyer": {"name": "", "title": "", "title_matches_function": true, "role_trigger": "new_in_role | departure | none", "profile_url": "", "source": "supplied | not supplied", "work_email": "", "work_email_status": "not_requested | valid | catchall | not found"}, "opener": "", "as_of": "meta.updatedAt"}]
```

CSV: `account,function_trigger_count,general_trigger_count,top_trigger,top_trigger_date,funding_last_round,jobs_count,buyer_name,buyer_title,buyer_url,opener,as_of`

Footer: "Credits: estimated X (worst case W), actual Y (sum of `creditCost`). [If the worst case exceeded the budget: say so and list skipped calls.] Stored copies used; events after each account's As of date may be missing. Not available on v3 yet: buyer lookup by role, recent joiners/departures beyond supplied buyers, job postings by function or date."

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix and retry once; otherwise skip and list. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop and return accounts processed so far with credits spent. |
| 404 | Account or buyer not found — free; skip and list. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh copy — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| Freshness preference | Never lower `maxAgeSeconds` below the user's stated preference (e.g. "use stored copies" → 2592000). |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; mark the trigger source `unavailable`. |
| No trigger in window | List the account as "no verified trigger"; skip the opt-in email call. |
| Field missing | "not on file"; never read it as zero or none. |
| Buyer fails company-URL check | Drop it (same-name/subsidiary noise or moved on); say so. |
| Buyer or role search requested | Say role lookup and employee lists are not available on v3 yet; ask for profile URLs instead. |
