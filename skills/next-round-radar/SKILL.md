---
name: next-round-radar
description: Takes a user-supplied list of startups (names, domains, profile URLs, a CSV/CRM export, or seed companies), verifies which raised their prior round 12–24 months ago and have not raised since, and scores runway urgency from 6-month headcount growth and open postings. Use when a VC asks "who is about to raise", "next round radar", "Series A companies due for a B", or "which of these seed companies are coming back to market".
---

# Next Round Radar

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

This skill ranks companies that are likely to raise soon: their last round is 12–24 months old, they have not raised again since, and they are growing and hiring, so runway pressure is building. **Reduced scope on v3:** v3 has no filtered company search (by country, industry, funding date or amount), so the skill cannot discover candidates on its own. The user supplies the candidate list (names, domains, profile URLs, a CSV/CRM export) or seed companies whose `similarCompanies[]` become candidates; everything after that (round verification, headcount growth, postings, scoring) runs on v3.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes, unless `seeds` | — | Company names, domains, profile URLs, or a CSV/CRM export with one of those columns. Replaces the funding search v3 does not have. |
| `seeds` | No | — | 1–5 company profile URLs; their `similarCompanies[]` become candidates (source suggestions, not funding-filtered). |
| `country` | Yes | — | ISO alpha-2; checked against the HQ `location.country`. |
| `prior_stage` | Yes | — | `seed`, `series-a`, or `series-b`: the round they last raised. Checked against the latest `funding.rounds[].fundingType`. |
| `industry` | No | — | If given, rows whose `industries[]` do not match are flagged, not dropped. |
| `raised_months_ago_min` | No | `12` | Most recent edge of the prior-round window. |
| `raised_months_ago_max` | No | `24` | Oldest edge of the prior-round window. |
| `employee_count_min` | No | `11` | Floor to drop tiny shells. |
| `max_companies` | No | `10` | Cap on paid verifications per run. |
| `founder_urls` | No | — | Opt-in: founder/CEO profile URLs per company. When left out and founders are asked for, the skill searches (see [Finding people](#finding-people)). |
| `find_email` | No | `false` | Opt-in work email for supplied founders. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (N verified) |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds founders when none are supplied (teasers only) |
| `enrichlayer_company_logo_search(q=<domain>)` / `enrichlayer_company_search(q=<name>)` | 0 | resolve and pre-filter each input row |
| `enrichlayer_company_enrich(url=<seed>)` | 1 base (+9 if fetched live) | 1 × seeds (opt-in) |
| `enrichlayer_company_enrich(url=<url>, funding="include", extra="include")` | 1 base + 1 `funding` + 1 `extra` (each only when non-empty); +9 if fetched live | 3 × N |
| `enrichlayer_people_profile_enrich(profile=<founder url>)` | 1 base; +1 per work email returned with `workEmail="include"`; +9 if fetched live | opt-in |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when not found) | opt-in fallback |

- One company call returns everything scored: `funding.rounds[]`, `funding.summary`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count`, `location`. No separate headcount or job calls.
- **Estimate (10 candidates, no seeds, no founders):** 10 × 3 = **30 credits** from stored copies (~3 per company). Worst case if every profile must be fetched live: 10 × 12 = **120 credits**. Companies with no funding on file cost 1 and are dropped as `unverified`.
- Seeds add 1 each (10 worst case). Founders add 1 per supplied profile (+1 per work email returned; `enrichlayer_work_contact_find` fallback 1, free when not found).
- `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate and wait for confirmation before any paid batch (> 5 paid calls or > 20 credits). Report the actual total from the summed `creditCost`.

## Workflow

1. **Candidates.** If the user gave neither `companies` nor `seeds`, say plainly: "v3 cannot search companies by funding date, stage, country or industry yet; send a list of companies (names, domains, profile URLs or a CSV export) or 1–5 seed companies." Do not guess companies from memory and do not run any paid call.
2. **Seeds (optional).** `enrichlayer_company_enrich(url=<seed>)` per seed; collect `similarCompanies[].url`, dedupe, and label them "similar to <seed>" (suggestions; they still go through Steps 3–5).
3. **Resolve and pre-filter (free).** Domains: `enrichlayer_company_logo_search(q=<domain>)`, keep the match whose `domain.resolved` equals the domain. Names: `enrichlayer_company_search(q=<name>)`, pick by domain, location and size; flag rows with several plausible matches as "ambiguous" and skip them. Drop rows whose `location.country` differs from `country` ("HQ outside <country>") or whose `employeeCount` is below `employee_count_min`, before any paid call. Profile URLs and `similarCompanies[]` rows have no free country check; they are filtered in Step 4. Cap at `max_companies`, show the estimate, and confirm.
4. **Verify each candidate** with `enrichlayer_company_enrich(url=<url>, funding="include", extra="include")`:
   - Drop if HQ `location.country` ≠ `country` (0 further spend). Flag `industries[]` mismatch with `industry`.
   - **Window:** `after` = today − `raised_months_ago_max` months; `before` = today − `raised_months_ago_min` months.
   - **Collapse duplicate rounds first:** two `funding.rounds[]` entries with `announcedDate` within 45 days of each other and an identical cleaned investor set are one round (keep the earlier).
   - Latest round = the latest dated `funding.rounds[]` entry (cross-check `funding.summary.lastRoundDate` / `lastRoundType`). **Drop** if its `announcedDate` is after `before` ("already raised (date)") or before `after` ("outside window"). No dated round, or `funding` not on file → `unverified`, excluded.
   - **Stage:** latest `fundingType` must match `prior_stage`; otherwise exclude as "stage mismatch" and list in the footnote.
   - Total raised = `funding.summary.totalFundingAmountUsd`; only if missing, sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed rounds)"`. Count rounds from the collapsed `funding.rounds[]`, not `roundsCount`.
   - Clean `investors[].name`: strip every Unicode format character (category `Cf`, e.g. U+200E, U+200F, U+FEFF); map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`); drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `LLC`, `LP`) only when the stripped key collides with another name in the same round; dedupe within each round. Firm vs angel strictly from `type`; missing → `unknown`. Mark lead investors from `isLead`.
   - If `stock.ipoStatus` is `public`, exclude ("public company").
5. **6-month growth** (same response, no extra call): "now" = the latest `companySize.employeeCountOverTime[]` point; "then" = the point nearest today − 6 months. Show each point's own date; never interpolate. If no point lies within 60 days of the 6-month target, growth is "n/a". Growth % = (now − then) / then. Show `headcountGrowthMetrics.trend` and `annualGrowthRate` as context, not as a score input.
6. **Hiring momentum** (same response): `jobs.count` is the number of open postings on the company profile now. v3 has no job search, so there are no titles, posting dates, or past-month filter. `jobs.count` missing → "not on file"; 0 → "0 postings on profile (may recruit elsewhere)".
7. **Runway urgency score (0–6)**, three components, each 0–2, all shown:
   - Months since last round: 12–14 → 0; 15–18 → 1; > 18 → 2.
   - 6m headcount growth: < 0% or n/a → 0; 0–20% → 1; > 20% → 2.
   - Open postings (`jobs.count`): 0 or not on file → 0; 1–9 → 1; ≥ 10 → 2.
   Label 5–6 `high`, 3–4 `medium`, 0–2 `low`. Never invent ARR, burn, or runway months.
8. **Opt-in founders.** Use `founder_urls`, or find founders (see [Finding people](#finding-people)). For each supplied or picked founder: `enrichlayer_people_profile_enrich(profile=<url>)` (add `workEmail="include"` when `find_email=true`). Keep a founder only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the company URL; otherwise report "not current at <company>". Never quote `about`; summarize from `headline` and `experience[]`. If `find_email=true` and no `type: "work"` address is in `contactInformation.emails[]`, call `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain.resolved>, limit=3)`; only `valid` is confirmed, `catchall` is labelled "unconfirmed (catch-all domain)". Never guess addresses.
9. Rank verified, HQ-matched, stage-matched companies by urgency desc. Header line: "Ranked N of M supplied candidates". Footnote excluded rows (ambiguous, HQ outside country, below size floor, stage mismatch, already raised, outside window, unverified, public). Stamp every row with `meta.updatedAt`. Report credits: estimate vs actual summed `creditCost`.

### Finding people

Use this when the user asks for founders and gave no `founder_urls`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(founder OR cofounder OR ceo)", "company": {"name": "<company name>"}}}, pageSize=3)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per top-ranked company. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Rank | Company | Last round | Announced | Months since | Total raised | Investors (type) | Headcount now / ~6m ago (dates) | 6m growth | Open postings (`jobs.count`) | Urgency | Founder(s) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Acme | series_a | 2025-03-10 | 21 | $14,000,000 | Example Ventures (firm, lead) | 84 (2026-12-01) / 61 (2026-06-01) | +38% | 12 | high (6: 2+2+2) | supplied only |

Excluded: Globex — HQ GB (outside US); Initech — stage mismatch (seed in series-a list)
Credits: estimated 30 (worst case 120), actual 27.

JSON:

```json
[{"company": "", "url": "", "domain": "", "last_round": {"fundingType": "", "moneyRaisedUsd": null, "announcedDate": "YYYY-MM-DD", "investors": [{"name": "", "type": "firm|angel|unknown", "isLead": false}]}, "months_since_last_round": 0, "total_funding": {"amountUsd": null, "source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds)"}, "headcount": {"now": {"date": "", "value": null}, "six_months_ago": {"date": "", "value": null}, "growth_pct": null, "trend": null}, "jobs_count": null, "urgency": {"score": 0, "label": "low|medium|high", "components": {"months_since_round": 0, "headcount_growth": 0, "postings": 0}}, "verification": "verified", "source": "supplied | similar to <seed>", "founders": [], "updatedAt": "YYYY-MM-DD"}]
```

## Error Handling

| Case | Action |
|---|---|
| No `companies` or `seeds` | Say v3 has no filtered company search yet; ask for a list or seeds. No paid calls, no guessed companies. |
| 400 | Bad parameter — fix the call (URL format, `"include"` strings, numeric `limit`); do not retry unchanged. |
| 401 | Invalid key — reconnect the MCP server. |
| 403 | Out of credits or no access — stop; return verified rows so far with the actual `creditCost` total. |
| 404 | Company or founder not found (free) — drop and note. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the row with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark the company "unavailable" and continue. |
| Raised again after window | Drop as "already raised (YYYY-MM-DD)"; list in the footnote. |
| `funding` not on file / no dated round | Mark `unverified`; exclude from scoring. |
| No `employeeCountOverTime` point near 6 months ago | Growth "n/a"; do not estimate. |
| `jobs.count` 0 or missing | "0 postings on profile (may recruit elsewhere)" / "not on file"; never present titles or dates. |
| HQ country differs | Drop before or at verification; list in the footnote. |
| Stage mismatch | Exclude from the ranked table; list in the footnote. |
| Founders requested without URLs | Find them with a people search (see [Finding people](#finding-people)); do not guess. |
