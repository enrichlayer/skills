---
name: renewal-churn-radar
description: Monitors customer health across a post-sale book with Enrich Layer — renewal churn risks (champions still in role, 6–12 month headcount contraction from the employee-count curve, ownership change when on file, no open postings) and expansion signals (seat growth, fresh funding, new buyers verified in role) from the same calls, scoring each account RED / YELLOW / GREEN plus expansion flags with dated evidence. Department-level hiring is not available on v3 yet; new buyers and execs come from supplied profile URLs or a people search. Use when the user says "renewal risk check", "churn radar for my book", "customer health check", "did my champions leave before renewal", "expansion signals for my accounts", or "where can I upsell".
---

# Renewal Churn Radar

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

One post-sale customer-book monitor for Customer Success and Account Management: churn risks (champion departures, headcount contraction, ownership changes when on file, no open postings) and expansion catalysts (seat growth, new money, a verified new buyer) read from the same calls, so you never pay twice for the same book.

On v3 this is a reduced version: there is no job search yet. Hiring is the total open-posting count on the company profile (`jobs.count`, no titles or departments), and new buyers or execs come from profile URLs the user supplies or from `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | 1–15 customer domains or company profile URLs, each with optional `champions[]` (profile URL, optional title at signing). |
| `lookback_months` | No | 6 | `6` or `12`. |
| `candidate_profiles` | No | — | Per account: profile URLs of possible new buyers or new execs (from the user's CRM, an event list, a colleague). When left out and asked for, the skill searches (see [Finding people](#finding-people)). |
| `dept_titles` | No | — | Buyer-department title words, e.g. `Data`, `Security`. Used only to label `candidate_profiles`. |
| `find_email` | No | `false` | Opt-in work emails for verified candidates. |
| `fresh` | No | `false` | Accept only copies refreshed in the last 7 days (`maxAgeSeconds=604800`); can trigger live fetches (+9 each). |
| `max_affiliates_to_size` | No | `0` | Opt-in sizing of declared affiliates (1 credit each). Affiliates are display-only and never scored. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed unquoted, sections as `"include"`.

| Step | Tool | Credits (stored copy) |
|---|---|---|
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| 1 | `enrichlayer_company_logo_search(q=<domain>)` | 0 |
| 2 | `enrichlayer_company_enrich(url=..., funding="include", acquisitions="include")` | 1 base + 1 each for `funding`, `acquisitions` when non-empty → 1–3 per account |
| 3 | `enrichlayer_people_profile_enrich(profile=...)` per champion | 1 each |
| 4 | Headcount curve, open postings, affiliates when in `data` | 0 (read from step 2) |
| 4 | `enrichlayer_results_more(cursor=...)` for `companySize.employeeCountOverTime` when it is in `more` (large accounts) | 1 per page, ≈ `ceil(items/640)` pages → +1–3 |
| 5 | `enrichlayer_people_profile_enrich(profile=...)` per candidate (opt-in) | 1 each |
| 5 | `enrichlayer_people_profile_enrich(profile=..., workEmail="include")` (opt-in `find_email`) | 1 + 1 per work email returned |
| 5 | `enrichlayer_work_contact_find(full_name=..., domain=..., limit=3)` when no work email came back | 1 (0 if not found) |
| 6 | `enrichlayer_company_enrich(url=...)` per declared affiliate (opt-in) | 1 each; default 0 |

- Default (1 champion per account, no candidates): up to **4 credits per account** from stored copies (sections that return nothing are free), **+1–3 for large accounts** whose headcount curve must be paged. 15 accounts ≈ up to 60 (+ paging).
- Worst case: +9 per profile fetched live (not looked up in the last 30 days, or `fresh=true`) → up to 22 per account (+ paging), 330 for 15 accounts.
- Domain resolution, `jobs.count` and 404s are free; the headcount curve is free only when it is in `data`. Errors are never charged.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy estimate, the paging add-on and the live worst case (including paging), then wait for confirmation (always when > 5 paid calls or > 20 credits). Candidate checks and emails are quoted separately.

## Workflow

1. **Quote:** count accounts, champions, candidates and affiliates; quote the stored-copy estimate, "+1–3 for large accounts" for headcount paging, and the live worst case including paging; wait for confirmation. If the user pre-approves a credit cap, state this quote as the first output before any paid call; proceed without waiting only if the live worst case including paging fits the cap, otherwise stop and ask. Stop before any call that would exceed the cap.
2. **Resolve domains:** `enrichlayer_company_logo_search(q="<domain>")`; keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. Several matches share `domain.resolved` (brand, program or partner pages) → take the highest `employeeCount`, cross-check against the champion's ongoing `experience[].company.url` when available. In the output name the chosen page and at most 3 rejected same-domain pages by `employeeCount`, then "+N more", using the `linkedinUrl` slug consistently in prose and JSON. Never tie-break on `domain.original`. No match → `unresolved` (free; do not guess a URL).
3. **Account profile:** `enrichlayer_company_enrich(url="<company_url>", funding="include", acquisitions="include")` (add `maxAgeSeconds=604800` when `fresh=true`; `extra` and `activities` are not requested — nothing in the output uses them). Read:
   - `acquisitions.acquiredBy` (`company.name`, `announcedDate`) — present is an ownership-change risk. Missing renders as `"acquisition data not on file (not a clean signal)"`, never "clean" or "not acquired".
   - `funding.rounds[]` (`fundingType`, `moneyRaisedUsd`, `announcedDate` within `lookback_months` = recent round) and `funding.summary.totalFundingAmountUsd`; no rounds → `no funding data on file` (never `0`). Report `moneyRaisedUsd` only as returned; never convert currencies yourself — if only a local-currency amount (`moneyRaised`, `currency`) is on file, show it as is. When `companyType` is `PUBLIC_COMPANY`, render Recent round as `n/a (public company)` and do not use funding rounds as expansion signals.
   - `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count`, `affiliatedCompanies[]`, `meta.updatedAt`.
4. **Champions:** `enrichlayer_people_profile_enrich(profile="<champion_url>")`. Compare `experience[]` against the customer's normalized URL (trailing slash, `www.`) on `company.url`:
   - Ongoing entry at the customer (no `endDate`; a future `endDate` counts as ongoing, labelled `approx (year-only)` when year-only) whose title contains or is equivalent to the signing title (case-insensitive; "CEO" ⊂ "Chairman and CEO") → `IN_ROLE`.
   - `PROMOTED` (sponsor role change) only when a newer `experience[]` entry at the customer has a `startDate` within `lookback_months`, or a `headlineOverTime` change is dated within it.
   - Any other title difference (older or undated change on the same ongoing entry) → `IN_ROLE (title differs from signing, changed <date>)`; not tiered.
   - No ongoing entry at the customer → `LEFT_COMPANY`, naming the new employer from `currentCompanies` / the ongoing `experience[]` entry.
   - `meta.experienceRestrictedOn` set or 404 → `UNKNOWN`, never `LEFT_COMPANY`.
   Never quote `about`. Stamp each status with `meta.updatedAt`.
5. **Headcount curve:** from `companySize.employeeCountOverTime[]`, take the latest point as `now` and the point nearest today − `lookback_months` as `then`, each with its own `date`. Never interpolate. If the `now` or `then` point differs by more than 50% from both of its neighbours, it is a bad point: use the adjacent valid point, give its date, and add a `Data quirk` line; never score on a bad point. If no valid point lies within ±30 days of the target date, mark headcount `not on file`. Delta % = (now − then) / then × 100. If the curve is named in `more` instead of `data` (large accounts), it must be paged with `enrichlayer_results_more(cursor=...)`, 1 credit per page (≈ `ceil(items/640)`); re-quote before paging if it breaks the confirmed estimate. If the user declines, mark headcount `not paged`, show `headcountGrowthMetrics` as context, and cap the tier at YELLOW. If the curve has fewer than two points, mark headcount `not on file` and show `headcountGrowthMetrics` (`trend`, `annualGrowthRate`, `lastComputedAt`) as context only. The same delta drives contraction risk and `SEAT GROWTH`.
6. **Hiring pulse:** `jobs.count` is the open-posting count on the company profile across all departments, stamped with its own date when the profile carries one, otherwise `meta.updatedAt`. A count at a round ceiling (e.g. exactly 2,000) renders as `2,000+ (may be capped)`. Department or keyword hiring and posting dates are not available on v3 yet: say so when the user names a department, and do not infer department hiring from the total. `0` → `0 open postings on profile (may recruit elsewhere)`: a freeze risk **only** alongside flat or declining headcount.
7. **Declared affiliates (display only):** drop `affiliatedCompanies[]` with `/showcase/` URLs (brand pages). Label the rest with `relationship`, or `"declared affiliate (unverified ownership)"` when it is missing. Affiliates are **excluded from scoring and ranking**. List at most 10 when `affiliatedCompanies[]` is in `data`; when it is in `more`, do not page it — report `N declared affiliates on file, not listed`. Size them with `enrichlayer_company_enrich(url="<affiliate_url>")` only when `max_affiliates_to_size` > 0.
8. **New buyers and execs (on request):** use `candidate_profiles`, or search by role and start date (see [Finding people](#finding-people)) — never guessed names or URLs. For each (confirmed): `enrichlayer_people_profile_enrich(profile="<url>")`; keep only an ongoing `experience[]` entry at the exact customer URL.
   - `startDate` within `lookback_months` → `NEW ARRIVAL` (report title and `startDate`).
   - Title matches `dept_titles` → `NEW DEPT BUYER`.
   - If `find_email=true`, use `workEmail="include"` on that call; no `type: "work"` address → `enrichlayer_work_contact_find(full_name="<fullName>", domain="<customer domain>", limit=3)`. Only `valid` is confirmed; `catchall` is labelled as such.
9. **Churn risk tier:**
   - **RED:** champion `LEFT_COMPANY`, OR `acquisitions.acquiredBy` present, OR headcount ≤ −10%.
   - **YELLOW:** headcount > −10% and ≤ −2%, OR flat (> −2% and < +2%) + `jobs.count` 0, OR sponsor `PROMOTED` dated within `lookback_months`.
   - **GREEN:** champions `IN_ROLE` (including `title differs from signing`) and flat or growing (≥ +2%) headcount.
   Missing `acquiredBy` never contributes to GREEN; it is shown as "not on file". Headcount `not on file` or `not paged` caps the tier at YELLOW unless a RED signal applies.
10. **Expansion flags (same data, independent of risk tier):**
    - `SEAT GROWTH` — headcount delta ≥ +15%.
    - `FUNDING UNLOCK` — round with `announcedDate` within `lookback_months`; not evaluated when `companyType` is `PUBLIC_COMPANY`.
    - `NEW DEPT BUYER` — verified user-supplied candidate (opt-in only).
    Expansion tier: **HIGH** ≥ 2 flags, **MEDIUM** 1 flag, **NONE** 0. A RED account with expansion flags is shown as "save first, expand later".
11. Sort by risk (RED first), then expansion tier. Never fabricate signals or fields; stamp every signal with its API date. Print a credits line listing each paid call with its `creditCost` (e.g. `company 3, champion 1, headcount pages 3, total 7`) next to the estimate, and say whether any call was a live fetch (+9).

### Finding people

Use this when the user asks for new buyers or execs and gave no `candidate_profiles`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head OR director) finance", "startDate": {"after": "<window start>"}, "company": {"name": "<company name>"}}}, pageSize=5)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per account the user asks about. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Account | Risk | Expansion | Champion status | Headcount Δ (point dates) | Ownership change | Open postings (as of date) | Recent round (date) | Key evidence (dated) |
|---|---|---|---|---|---|---|---|---|
| Globex | YELLOW | HIGH (SEAT GROWTH, FUNDING UNLOCK) | PROMOTED (2026-09) | +18% (2026-06-01 → 2026-12-01) | acquisition data not on file (not a clean signal) | 0 open postings on profile (may recruit elsewhere) (2026-12-01) | Series C (2026-10-02) | … |

Resolved page: the chosen `linkedinUrl` slug plus at most 3 rejected same-domain pages by `employeeCount`, then "+N more".

Data quirks: any bad curve point skipped (value, date, point used instead).

Credits: per paid call with `creditCost`, total vs estimate (incl. paging), live fetches yes/no.

Declared affiliates (not scored): `Globex Labs — declared affiliate (unverified ownership)`.

Not available on v3 yet: department hiring.

JSON:

```json
{"lookback_months": 6, "accounts": [{"name": "", "url": "", "risk": "RED|YELLOW|GREEN", "expansion_tier": "HIGH|MEDIUM|NONE", "expansion_flags": ["SEAT GROWTH", "FUNDING UNLOCK", "NEW DEPT BUYER"], "champions": [{"profile_url": "", "status": "IN_ROLE|PROMOTED|LEFT_COMPANY|UNKNOWN", "title_note": null, "jobTitle": "", "new_company": null, "updatedAt": ""}], "headcount": {"status": "ok|not on file|not paged", "now": 0, "now_date": "YYYY-MM-DD", "then": 0, "then_date": "YYYY-MM-DD", "delta_pct": 0}, "acquiredBy": "acquisition data not on file (not a clean signal)", "jobs_count": "0 open postings on profile (may recruit elsewhere)|N|2,000+ (may be capped)", "jobs_count_date": "YYYY-MM-DD", "recent_round": {"fundingType": "", "moneyRaisedUsd": null, "announcedDate": "YYYY-MM-DD"}, "totalFundingAmountUsd": null, "rejected_pages": [], "declared_affiliates_count": null, "declared_affiliates": [{"name": "", "url": "https://www.linkedin.com/company/...", "label": "declared affiliate (unverified ownership)", "scored": false}], "candidates": [{"profile_url": "", "status": "NEW ARRIVAL|NEW DEPT BUYER|NOT CURRENT", "title": "", "startDate": "", "email": null, "validity": null}], "reasons": [], "updatedAt": ""}], "unresolved": [], "not_available_on_v3": ["department hiring"], "data_quirks": [], "credits": {"estimate": 0, "estimate_paging": 0, "worst_case": 0, "actual": 0, "live_fetches": 0, "by_call": [{"call": "enrichlayer_company_enrich acme", "creditCost": 0}]}}
```

`declared_affiliates` is `null` (not `[]`) when the list was not read; `[]` means none on file. `worst_case` includes paging; `recent_round` is `"n/a (public company)"` for a `PUBLIC_COMPANY`.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (one identifier, typed numbers); not charged. |
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits or no access — stop and return scored accounts so far with credits used. |
| 404 | Company or person not found (free) — note `not found`; champion 404 counts as `UNKNOWN`, not `LEFT_COMPANY`. |
| 409 | Fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark the signal `unknown (5xx)`. |
| No logo match for a domain | List under `unresolved`; never guess a URL. |
| Missing `acquiredBy` | `acquisition data not on file (not a clean signal)`; never "not acquired". |
| `/showcase/` affiliate URLs | Drop; never present brand pages as subsidiaries. |
| No champions supplied | Score on company signals only and note `champion status not checked`. |
| User asks for new buyers / execs or department hiring without profiles | People: search by role and start date (see [Finding people](#finding-people)). Department hiring: say it is not available on v3 yet. |
