---
name: account-prioritizer
description: Prioritizes an existing territory, book, or CSV of account domains into Tier A / B / C using Enrich Layer funding, roughly 6-month headcount change from the employee-count history, and the open job postings count on the company profile. Use when the user says "prioritize my accounts", "tier my territory", or "which of these accounts should I work first".
---

# Account Prioritizer

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Deduplicate a list of account domains, enrich each with dated growth, funding, and hiring signals, and assign Tier A / B / C.

Not available on v3 yet: job search. Hiring is the open postings count shown on the company profile (`jobs.count`), not past-month postings, and it cannot be filtered by function, so `job_keyword` is not supported.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `domains` | Yes | — | Pasted list or CSV column (`domain` / `website`). Company profile URLs are also accepted and skip resolution. |
| `max_accounts` | No | 25 | Hard cap per batch; larger books run in batches of 25. |
| `funding_window_months` | No | 12 | How recent a round counts as "fresh". |

If the user asks for a `job_keyword` (e.g. "engineering hiring"), say that v3 has no job search yet, so hiring cannot be restricted to a function; score on the total `jobs.count` and label it as such.

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | 0 |
| `enrichlayer_company_search(q=<domain label>)` | 0 | 0 (fallback in step 3) |
| `enrichlayer_company_enrich(url=<url>, funding="include")` | 1 base + 1 when `funding` comes back non-empty; +9 if fetched live | 1–2 (worst case 11) |
| `enrichlayer_results_more(cursor=<employeeCountOverTime cursor>)` | Same as the profile lookup, per page | ≈ 2 when the series is paged |

- `jobs.count` and `headcountGrowthMetrics` come in the base profile. Long headcount series (large or old companies) are left out of `data` and listed in `more`; reading them takes paid `enrichlayer_results_more` pages, each charged like the lookup, and pages run oldest first, so the recent points are on the last page.
- Estimate ≈ **2 credits per account, plus about 2 per account whose series is paged** (25 accounts: 50 stored, up to 100 if every series is paged). Worst case +9 per account that must be fetched live. Quote the estimate and wait for confirmation before any batch over 20 credits or more than five paid calls.
- `enrichlayer_credits_check` reads the remaining balance for free; never state a balance you have not read with it. Sum `creditCost` from every answer and report the actual total next to the estimate.
- Domain resolution, misses and 404s are free. Still dedupe and validate domains first and skip free-mail domains (gmail.com etc.).

## Workflow

1. Parse domains, normalise (lowercase, strip protocol/`www.`/path), dedupe; report removed duplicates and invalid entries. Skip free-mail domains without any call.
2. Show `2 × count` credits (stored copies), plus about 2 per account whose headcount series is paged (up to `4 × count`), and the live worst case +9 per account; wait for confirmation if over 20 credits; split into batches of `max_accounts`.
3. `enrichlayer_company_logo_search(q=<domain>)` → keep the match whose `domain.resolved` equals the domain; take its `linkedinUrl`.
   - Several exact matches of the same brand (parent plus showcase or program pages) → take the one with the highest `employeeCount`. Ask only when the names are different brands.
   - Every exact match is an unrelated company (a shared host such as notion.so, a link shortener or a site builder), or no match → run `enrichlayer_company_search(q=<domain label>)` (free). If exactly one result's name equals the label and it is clearly the largest, profile it when it fits the approved budget, show its resolved domain, and flag `resolved_by_name`. Otherwise mark it Unresolved (0 credits), list the top candidates, and ask.
4. `enrichlayer_company_enrich(url=<linkedinUrl>, funding="include")` → `name`, `industries[]` (primary), `companySize.range`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count`, `funding.summary` (`lastRoundType`, `lastRoundDate`), `funding.rounds[]` (`fundingType`, `moneyRaisedUsd`, `announcedDate`), `companyType`, `meta.updatedAt`.
5. Headcount delta: from `employeeCountOverTime[]`, take the latest point as "now" and the point nearest today minus 6 months as "then". Show both points' own dates; never interpolate. Delta % = `(now − then)/then × 100`.
   - Series in `more` (not `data`): page it with `enrichlayer_results_more` within the approved budget. If paging would exceed it, do not page: score headcount 0, flag `headcount_history_not_fetched`, and show `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `lastComputedAt`) as context.
   - Series missing, one point, or "then" more than 2 months from the target date → score 0, flag `headcount_history_insufficient`, show `headcountGrowthMetrics.trend` (with `lastComputedAt`) as context only.
   - 6-month delta and `headcountGrowthMetrics.annualGrowthRate` or `trend` point in different directions → keep the score from the series, flag `headcount_signals_conflict`, and show both figures with their dates in the Why column.
6. Hiring: `jobs.count` = open postings listed on the company profile now. 0 → `"0 postings on profile (may recruit elsewhere)"` with flag `off_profile_hiring_possible`; never present it as "not hiring". Missing → "not on file", score 0, flag. Show postings per 100 employees (`jobs.count` / latest headcount) beside the raw count and use it as the tie-break within a tier. If `jobs.count` is a round ceiling value such as 1000, print it as "1,000+ (possibly capped)" and flag `postings_possibly_capped`.
7. Points use the shared bands also used by `icp-account-list` (High / Medium / Low / None): 6m delta ≥ 20% = 3, 5–19% = 2, 0–4% = 1, negative = 0; open postings ≥ 10 = 3, 3–9 = 2, 1–2 = 1, 0 = 0 (flagged); a round with `announcedDate` (or `funding.summary.lastRoundDate`) within `funding_window_months` = 2. Tier A ≥ 6, Tier B 3–5, Tier C ≤ 2. Unknown signals score 0 and are flagged. Always print `fundingType` so a debt round is visible as such. For `companyType` PUBLIC_COMPANY, show "public, funding recency not applicable" and flag `funding_signal_na`.
8. Never fabricate signals or fields; stamp every claim with its own date or `meta.updatedAt`. Report empty sections as "not on file".

## Output Format

Default is the table plus a one-line recommendation and the credits line (estimate vs summed `creditCost`). Produce CSV or JSON only when the user asks or the input was a file.

| Tier | Company | Domain | 6m delta (dates) | Open postings (per 100 employees) | Last round (type, date) | Points | Why | As of |
|---|---|---|---|---|---|---|---|---|

CSV: `tier,company,domain,company_url,headcount_now,headcount_now_date,headcount_then,headcount_then_date,delta_pct,open_postings,last_round_type,last_round_date,points,reasons,as_of`

JSON:

```json
{"summary": {"tier_a": 0, "tier_b": 0, "tier_c": 0, "unresolved": 0, "duplicates_removed": 0}, "accounts": [{"tier": "A", "domain": "", "points": 0, "reasons": [], "flags": [], "as_of": "YYYY-MM-DD"}], "credits_estimated": 0, "credits_used": 0}
```

`credits_used` is the summed `creditCost`.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the input, do not retry blindly. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop, output tiers for accounts completed. |
| 404 | Profile not found (free) — Tier "Unresolved", continue. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then flag the account `unavailable`. |
| No domain match / shared host | Try `enrichlayer_company_search` per step 3; else Tier "Unresolved" (0 credits), list candidates, suggest supplying the company URL. |
| No `funding` / no `jobs.count` / thin headcount history | Score 0 for that signal and flag; never infer. |
| `job_keyword` requested | Say v3 has no job search yet; use total `jobs.count` and do not estimate a per-function count. |
