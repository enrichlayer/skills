---
name: renewal-churn-radar
description: Monitors customer health across a post-sale book with Enrich Layer — renewal churn risks (champions still in role, 6–12 month headcount contraction from the employee-count curve, ownership change when on file, no open postings) and expansion signals (seat growth, fresh funding, user-supplied new buyers verified in role) from the same calls, scoring each account RED / YELLOW / GREEN plus expansion flags with dated evidence. Department-level hiring and finding new buyers or execs are not available on v3 yet; the user supplies candidate profile URLs instead. Use when the user says "renewal risk check", "churn radar for my book", "customer health check", "did my champions leave before renewal", "expansion signals for my accounts", or "where can I upsell".
---

# Renewal Churn Radar

One post-sale customer-book monitor for Customer Success and Account Management: churn risks (champion departures, headcount contraction, ownership changes when on file, no open postings) and expansion catalysts (seat growth, new money, a verified new buyer) read from the same calls, so you never pay twice for the same book.

On v3 this is a reduced version: there is no job search, employee list or role lookup yet. Hiring is the total open-posting count on the company profile (`jobs.count`, no titles or departments), and new buyers or execs are checked only from profile URLs the user supplies.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | 1–15 customer domains or company profile URLs, each with optional `champions[]` (profile URL, optional title at signing). |
| `lookback_months` | No | 6 | `6` or `12`. |
| `candidate_profiles` | No | — | Per account: profile URLs of possible new buyers or new execs (from the user's CRM, an event list, a colleague). Replaces the buyer / new-exec search, which v3 does not have yet. |
| `dept_titles` | No | — | Buyer-department title words, e.g. `Data`, `Security`. Used only to label `candidate_profiles`. |
| `find_email` | No | `false` | Opt-in work emails for verified candidates. |
| `fresh` | No | `false` | Accept only copies refreshed in the last 7 days (`maxAgeSeconds=604800`); can trigger live fetches (+9 each). |
| `max_affiliates_to_size` | No | `0` | Opt-in sizing of declared affiliates (1 credit each). Affiliates are display-only and never scored. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed unquoted, sections as `"include"`.

| Step | Tool | Credits (stored copy) |
|---|---|---|
| 1 | `search_company_logos(q=<domain>)` | 0 |
| 2 | `get_company_profile(url=..., funding="include", acquisitions="include", extra="include", activities="include")` | 1 base + 1 each for `funding`, `acquisitions`, `extra` when non-empty → 1–4 per account |
| 3 | `get_person_profile(profile=...)` per champion | 1 each |
| 4 | Headcount curve, open postings, affiliates | 0 (read from step 2) |
| 5 | `get_person_profile(profile=...)` per candidate (opt-in) | 1 each |
| 5 | `get_person_profile(profile=..., workEmail="include")` (opt-in `find_email`) | 1 + 1 per work email returned |
| 5 | `find_work_emails(full_name=..., domain=..., limit=3)` when no work email came back | 1 (0 if not found) |
| 6 | `get_company_profile(url=...)` per declared affiliate (opt-in) | 1 each; default 0 |

- Default (1 champion per account, no candidates): up to **5 credits per account** from stored copies (often 3–4: sections that return nothing are free). 15 accounts ≈ up to 75.
- Worst case: +9 per profile fetched live (not looked up in the last 30 days, or `fresh=true`) → up to 23 per account, 345 for 15 accounts.
- Domain resolution, the headcount curve, `jobs.count`, company posts and 404s are free. Errors are never charged.
- There is no credit-balance tool. Quote the stored-copy estimate and the live worst case, then wait for confirmation (always when > 5 paid calls or > 20 credits). Candidate checks and emails are quoted separately.

## Workflow

1. **Quote:** count accounts, champions, candidates and affiliates; quote the stored-copy estimate and the live worst case; wait for confirmation.
2. **Resolve domains:** `search_company_logos(q="<domain>")`; keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. No match → `unresolved` (free; do not guess a URL).
3. **Account profile:** `get_company_profile(url="<company_url>", funding="include", acquisitions="include", extra="include", activities="include")` (add `maxAgeSeconds=604800` when `fresh=true`). Read:
   - `acquisitions.acquiredBy` (`company.name`, `announcedDate`) — present is an ownership-change risk. Missing renders as `"acquisition data not on file (not a clean signal)"`, never "clean" or "not acquired". `stock.ipoStatus` `"delisted"` is shown as context.
   - `funding.rounds[]` (`fundingType`, `moneyRaisedUsd`, `announcedDate` within `lookback_months` = recent round) and `funding.summary.totalFundingAmountUsd`; no rounds → `no funding data on file` (never `0`).
   - `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count`, `activities.posts[]` (dated by `publishedDate`), `affiliatedCompanies[]`, `meta.updatedAt`.
4. **Champions:** `get_person_profile(profile="<champion_url>")`. Compare `experience[]` against the customer's normalized URL (trailing slash, `www.`) on `company.url`:
   - Ongoing entry at the customer (no `endDate`; a future `endDate` counts as ongoing, labelled `approx (year-only)` when year-only) with the same title as at signing → `IN_ROLE`.
   - Ongoing entry at the customer with a different or more senior title, or a newer entry than an ended one at the same company → `PROMOTED` (sponsor role change).
   - No ongoing entry at the customer → `LEFT_COMPANY`, naming the new employer from `currentCompanies` / the ongoing `experience[]` entry.
   - `meta.experienceRestrictedOn` set or 404 → `UNKNOWN`, never `LEFT_COMPANY`.
   Never quote `about`. Stamp each status with `meta.updatedAt`.
5. **Headcount curve:** from `companySize.employeeCountOverTime[]`, take the latest point as `now` and the point nearest today − `lookback_months` as `then`, each with its own `date`. Never interpolate. Delta % = (now − then) / then × 100. If the curve has fewer than two points, mark headcount `not on file` and show `headcountGrowthMetrics` (`trend`, `annualGrowthRate`, `lastComputedAt`) as context only. The same delta drives contraction risk and `SEAT GROWTH`.
6. **Hiring pulse:** `jobs.count` is the open-posting count on the company profile now, across all departments. Department or keyword hiring and posting dates are not available on v3 yet: say so when the user names a department, and do not infer department hiring from the total. `0` → `0 open postings on profile (may recruit elsewhere)`: a freeze risk **only** alongside flat or declining headcount.
7. **Declared affiliates (display only):** drop `affiliatedCompanies[]` with `/showcase/` URLs (brand pages). Label the rest with `relationship`, or `"declared affiliate (unverified ownership)"` when it is missing. Affiliates are **excluded from scoring and ranking**. Size them with `get_company_profile(url="<affiliate_url>")` only when `max_affiliates_to_size` > 0.
8. **New buyers and execs (not available on v3 yet):** v3 cannot list a company's employees, search by role or sort by join date. State this when asked, and run the step only on `candidate_profiles` the user supplies — never on guessed names or URLs. For each (confirmed): `get_person_profile(profile="<url>")`; keep only an ongoing `experience[]` entry at the exact customer URL.
   - `startDate` within `lookback_months` → `NEW ARRIVAL` (report title and `startDate`).
   - Title matches `dept_titles` → `NEW DEPT BUYER`.
   - If `find_email=true`, use `workEmail="include"` on that call; no `type: "work"` address → `find_work_emails(full_name="<fullName>", domain="<customer domain>", limit=3)`. Only `valid` is confirmed; `catchall` is labelled as such.
9. **Churn risk tier:**
   - **RED:** champion `LEFT_COMPANY`, OR `acquisitions.acquiredBy` present, OR headcount ≤ −10%.
   - **YELLOW:** headcount −2% to −9.9%, OR flat (−2% to +2%) + `jobs.count` 0, OR sponsor `PROMOTED`.
   - **GREEN:** champions `IN_ROLE` and steady or growing headcount.
   Missing `acquiredBy` never contributes to GREEN; it is shown as "not on file". Headcount `not on file` caps the tier at YELLOW unless a RED signal applies.
10. **Expansion flags (same data, independent of risk tier):**
    - `SEAT GROWTH` — headcount delta ≥ +15%.
    - `FUNDING UNLOCK` — round with `announcedDate` within `lookback_months`.
    - `NEW DEPT BUYER` — verified user-supplied candidate (opt-in only).
    Expansion tier: **HIGH** ≥ 2 flags, **MEDIUM** 1 flag, **NONE** 0. A RED account with expansion flags is shown as "save first, expand later".
11. Sort by risk (RED first), then expansion tier. Never fabricate signals or fields; stamp every signal with its API date. Report actual credits as the sum of `creditCost` next to the estimate.

## Output Format

| Account | Risk | Expansion | Champion status | Headcount Δ (point dates) | Ownership change | Open postings (now) | Recent round (date) | Key evidence (dated) |
|---|---|---|---|---|---|---|---|---|
| Globex | YELLOW | HIGH (SEAT GROWTH, FUNDING UNLOCK) | PROMOTED | +18% (2026-06-01 → 2026-12-01) | acquisition data not on file (not a clean signal) | 0 open postings on profile (may recruit elsewhere) | Series C (2026-10-02) | … |

Declared affiliates (not scored): `Globex Labs — declared affiliate (unverified ownership)`.

Not available on v3 yet: department hiring, employee search for new buyers / execs (checked only for supplied profiles).

JSON:

```json
{"lookback_months": 6, "accounts": [{"name": "", "url": "", "risk": "RED|YELLOW|GREEN", "expansion_tier": "HIGH|MEDIUM|NONE", "expansion_flags": ["SEAT GROWTH", "FUNDING UNLOCK", "NEW DEPT BUYER"], "champions": [{"profile_url": "", "status": "IN_ROLE|PROMOTED|LEFT_COMPANY|UNKNOWN", "jobTitle": "", "new_company": null, "updatedAt": ""}], "headcount": {"now": 0, "now_date": "YYYY-MM-DD", "then": 0, "then_date": "YYYY-MM-DD", "delta_pct": 0}, "acquiredBy": "acquisition data not on file (not a clean signal)", "jobs_count": "0 open postings on profile (may recruit elsewhere)|N", "recent_round": {"fundingType": "", "moneyRaisedUsd": null, "announcedDate": "YYYY-MM-DD"}, "totalFundingAmountUsd": null, "declared_affiliates": [{"name": "", "url": "https://www.linkedin.com/company/...", "label": "declared affiliate (unverified ownership)", "scored": false}], "candidates": [{"profile_url": "", "status": "NEW ARRIVAL|NEW DEPT BUYER|NOT CURRENT", "title": "", "startDate": "", "email": null, "validity": null}], "reasons": [], "updatedAt": ""}], "unresolved": [], "not_available_on_v3": ["department hiring", "new buyer / exec search"], "credits": {"estimate": 0, "worst_case": 0, "actual": 0}}
```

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
| User asks for new buyers / execs or department hiring without profiles | Say it is not available on v3 yet; offer to verify profile URLs they supply; never search with guessed names. |
