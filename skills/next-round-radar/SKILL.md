---
name: next-round-radar
description: Surfaces startups that raised their prior round 12–24 months ago and have not raised since, verifies the round history, and scores runway urgency from verified 6-month headcount growth and live hiring momentum. Use when a VC asks "who is about to raise", "next round radar", "Series A companies due for a B", or "find seed companies coming back to market".
---

# Next Round Radar

This skill finds companies that are *about to* raise (the funding search index covers rounds 12+ months old far better than rounds closed in the last few months): their last round is 12–24 months old, they have not raised again since, and they are growing and hiring — so runway pressure is building.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `industry` | Yes | — | Sector, maps to `industry`. |
| `country` | Yes | — | ISO alpha-2. |
| `prior_stage` | Yes | — | `seed`, `series-a`, or `series-b` — the round they last raised. |
| `raised_months_ago_min` | No | `12` | Most recent edge of the prior-round window. The funding-date search index lags profiles by ~12 months — values below 12 usually return 0 results. |
| `raised_months_ago_max` | No | `24` | Oldest edge of the prior-round window. |
| `employee_count_min` | No | `"11"` | Floor to drop tiny shells. |
| `max_companies` | No | `"10"` | `page_size` (≤ 25). |
| `include_founders` | No | `false` | Opt-in founder/CEO discovery via `enrich_employee_list`. |
| `find_email` | No | `false` | Opt-in `enrich_work_email`; requires `include_founders=true`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per run (C searched, V verified) |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s behind charges) | 1 |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × C |
| `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 1 + 1 + 1 = 3 | 3 × H (H = results whose HQ is in `country`, ≤ C) |
| `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` | 1 now; `at_date` costs `2` on Growth+ plans / `6` on other plans | 3 (Growth+) / 7 (other) × V |
| `enrich_job_search` | 2 per page (single page per call) | 2 × V |
| `enrich_employee_list(coy_name_match="exclude", boolean_role_search=<query>, enrich_profiles="enrich", page_size="3")` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) | opt-in: ≤ `10 + 3×7` = 31 per company |
| `enrich_work_email` | 3 deducted up front, refunded if not found; async (HTTP 202) | opt-in |

- **Estimate (C=10, H=10, V=10, no founders; worst case):** `40 + 30 + 30/70 + 20` = **120 credits (Growth+) / 160 credits (other plans)** — about 12–16 per company; off-HQ and stage-mismatched rows are dropped before the later calls, so real runs cost less. Quote both plan tiers when the plan is unknown.
- `include_founders=true` adds ≤ 31 per verified company. Mandatory `enrich_credit_balance` pre-flight and user confirmation (> 20 credits).

## Workflow

1. `enrich_credit_balance()`; show the estimate (both plan tiers); confirm. If `raised_months_ago_min < 12`, warn up front: the funding-date search index lags ~12 months, so the newest part of the window will likely return nothing (at 0 credits) — suggest 12.
2. **Date window.** `funding_raised_after` = today − `raised_months_ago_max` months; `funding_raised_before` = today − `raised_months_ago_min` months (`YYYY-MM-DD`). Map `prior_stage` → USD band (heuristic only; the real stage comes from `funding_type`): seed 500,000–4,999,999; series-a 5,000,000–19,999,999; series-b 20,000,000–59,999,999.
3. `enrich_company_search(country=<country>, industry=<industry>, funding_raised_after=<after>, funding_raised_before=<before>, funding_amount_min=<min>, funding_amount_max=<max>, employee_count_min="11", page_size="10", enrich_profiles="enrich")` (substitute the user's `employee_count_min` / `max_companies`, always as quoted strings). Record `total_result_count`.
   - **HQ filter before paying to verify:** search `country` matches any office. Drop any result whose enriched `profile.hq.country` differs from `country` (0 extra credits; list them as "HQ outside <country>").
4. **Verify each HQ-matched company** with `enrich_company_profile(url=<url>, funding_data="include", extra="include", use_cache="if-present")`:
   - Total raised = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`.
   - Count rounds strictly from `funding_data[]` (not `extra.number_of_funding_rounds`).
   - **Drop** any company whose latest dated `funding_data[]` round has `announced_date` *after* `funding_raised_before` — it has already raised again. Mark companies with no dated round `unverified` and exclude them.
   - **Collapse duplicate rounds first:** two `funding_data[]` entries dated within 45 days of each other that share an identical cleaned investor set are one round (keep the earlier record).
   - Clean `investor_list[]`: strip every Unicode format character (general category `Cf` — e.g. U+200E/U+200F bidi marks and U+FEFF, all seen live); map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`); drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `Private Limited`, `LLC`, `LP`) only when the stripped base key collides with another name in the same round (so `Bain Capital` and `Bain Capital Ventures` are never merged by default); dedupe investors within each round; Type strictly `organization` → `firm`, `person` → `angel`, `null` → `unknown`.
   - Record `months_since_last_round`. **Stage mismatch** (latest `funding_type` differs from `prior_stage`, e.g. a Seed inside the Series A band) → exclude from the ranked table and list in the excluded footnote; do not spend on Steps 5–6. Keep `search_id` for Step 6.
5. **6-month growth** (verified companies only): `enrich_employee_count(url=<url>, use_cache="if-present", coy_name_match="exclude")` now, and `enrich_employee_count(url=<url>, at_date=<today − 6 months>, use_cache="if-present", coy_name_match="exclude")`. Use the same cache policy for both points; never mix cache policies inside one delta. Growth % = (now − then) / then.
6. **Hiring momentum:** `enrich_job_search(search_id=<search_id>, when="past-month")` — one page per call; show `"10+"` when `next_page_no` is present; parse ISO `list_date`; retry once on 503. If `0` postings, note `"may recruit off-LinkedIn"` (do not score as zero intent without that caveat).
7. **Runway urgency score (0–6)** — three components, each 0–2, all shown:
   - Months since last round: 12–14 → 0; 15–18 → 1; > 18 → 2.
   - 6m headcount growth: < 0% or n/a → 0; 0–20% → 1; > 20% → 2.
   - Open postings past-month: 0 → 0; 1–9 → 1; `10+` → 2.
   Label 5–6 `high`, 3–4 `medium`, 0–2 `low`. Never invent ARR, burn, or runway months.
8. **Opt-in founders** (`include_founders=true`): `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search='Founder OR "Co-founder" OR CEO', enrich_profiles="enrich", page_size="3")`. Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the company URL with `ends_at == null`. Never quote `summary` verbatim; clamp future year-only `ends_at` to today (`"approx (year-only)"`).
9. Opt-in `find_email=true`: `enrich_work_email(profile_url=<founder url>)` → record `pending (async)` (3 deducted up front, refunded if not found).
10. Rank verified, HQ-matched, stage-matched companies by urgency score desc; header line "Ranked N of `total_result_count` search matches". Footnote the excluded rows (HQ outside country, stage mismatch, already raised, unverified). Stamp every figure with its API date.

## Output Format

| Rank | Company | Last round | Announced | Months since | Total raised | Investors (type) | Headcount now / 6m ago | 6m growth | Open roles (past-month) | Urgency | Founder(s) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Acme | series_a | 2025-03-10 | 21 | $14,000,000 | Example Ventures (firm) | 84 / 61 | +38% | 10+ | high (6: 2+2+2) | opt-in |

Excluded: Globex — HQ GB (outside US); Initech — stage mismatch (seed in series-a band)

JSON:

```json
[{"company": "", "linkedin_url": "", "last_round": {"funding_type": "", "money_raised": null, "announced_date": "YYYY-MM-DD", "investors": [{"name": "", "type": "firm|angel|unknown"}]}, "months_since_last_round": 0, "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"}, "headcount": {"now": null, "six_months_ago": null, "growth_pct": null}, "open_roles_past_month": "0 | N | 10+", "urgency": {"score": 0, "label": "low|medium|high", "components": {"months_since_round": 0, "headcount_growth": 0, "postings": 0}}, "verification": "verified", "founders": [], "as_of": "YYYY-MM-DD"}]
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect the MCP server. |
| 403 | Out of credits — return verified candidates so far with credits spent. |
| 404 | Company missing — drop and note. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 on `enrich_job_search` | Retry once; then mark hiring "unavailable". |
| Raised again after window | Drop as "already raised (YYYY-MM-DD)"; list in an excluded footnote. |
| Empty `funding_data[]` / no dated round | Mark `unverified`; exclude from scoring. |
| `at_date` count missing | Show growth as "n/a"; do not estimate. |
| 0 job postings | `"0 LinkedIn postings in past-month (may recruit off-LinkedIn)"`. |
| `hq.country` differs from `country` | Drop before verification; list in the excluded footnote. |
| Stage mismatch | Exclude from the ranked table; list in the excluded footnote. |
| Empty search | Suggest widening the month window or the adjacent stage band; if `raised_months_ago_min < 12`, explain the ~12-month index lag and suggest 12. |
| `enrich_work_email` HTTP 202 | `pending (async)`; never guess addresses. |
