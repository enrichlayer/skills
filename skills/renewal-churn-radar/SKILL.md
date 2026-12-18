---
name: renewal-churn-radar
description: Monitors customer health across a post-sale book with Enrich Layer — renewal churn risks (champions and sponsors still in role, 6–12 month headcount contraction, ownership change when on file, hiring freezes) and expansion and upsell signals (seat growth, fresh funding, hiring in a target department, opt-in new-department buyer) from the same calls, scoring each account RED / YELLOW / GREEN plus expansion flags with dated evidence. Use when the user says "renewal risk check", "churn radar for my book", "customer health check", "did my champions leave before renewal", "expansion signals for my accounts", or "where can I upsell".
---

# Renewal Churn Radar

One post-sale customer-book monitor for Customer Success and Account Management: churn risks (champion departures, headcount contraction, ownership changes when on file, hiring freezes) and expansion catalysts (seat growth, new money, a department starting to hire) read from the exact same API calls, so you never pay twice for the same book.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | 1–15 customer domains or LinkedIn company URLs, each with optional `champions[]` profile URLs. |
| `lookback_months` | No | 6 | `6` or `12`. |
| `expansion_dept_keyword` | No | — | Job `keyword` for expansion hiring, e.g. `Data`, `Security`, `AI`. |
| `find_new_dept_buyer` | No | `false` | Opt-in buyer lookup in the expansion department (≤ 31 per account). |
| `find_email` | No | `false` | Opt-in work emails for buyers found. |
| `dept_titles` | No | — | Buyer-department titles, used by `find_new_dept_buyer` and `check_new_execs`. |
| `check_new_execs` | No | `false` | **High cost.** Uses `sort_by="recently-joined"`, which adds `+50`/call and `+10`/employee. Requires separate confirmation. |
| `max_affiliates_to_size` | No | `0` | Opt-in sizing of declared affiliates (1 credit each). Affiliates are display-only and never scored. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`. Every parameter value is passed as a string.

| Step | Tool | Credits |
|---|---|---|
| 1 | `enrich_credit_balance` | 0 (lags 5–30s) |
| 2 | `enrich_company_lookup(enrich_profile="skip")` | 2 per domain (charged on null) |
| 3 | `enrich_company_profile(funding_data="include", acquisitions="include", extra="include", use_cache="if-present")` | 4 per account |
| 4 | `enrich_person_profile(use_cache="if-recent")` | 2 per champion |
| 5 | `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` now + `at_date` | 1 + `at_date` 2 (Growth+) or 6 (other plans) → 3 / 7 per account |
| 6 | `enrich_job_search` | 2 per account |
| 7 | `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size="3")` (opt-in `find_new_dept_buyer`) | `10 + 3 × 7` = ≤ 31 per account |
| 7 | `enrich_work_email` (opt-in) | 3 per buyer up front, refunded if not found; async |
| 8 | `enrich_employee_list(coy_name_match="exclude", sort_by="recently-joined", enrich_profiles="enrich", page_size="5")` (opt-in `check_new_execs`) | `10 + 50 + 5 × 17` = ≤ 145 per account |
| 9 | `enrich_company_profile(use_cache="if-present")` per declared affiliate (opt-in) | 1 each; default 0 |

- Default (1 champion per account, URLs given): `4 + 2 + 3/7 + 2` = **11 (Growth+) / 15 (other plans) credits per account** for both churn and expansion; +2 per domain, +2 per extra champion. 15 accounts ≈ 165 / 225.
- Always show both plan-tier totals; confirm when worst case > 20. `find_new_dept_buyer` (≤ 31) and `check_new_execs` (≤ 145) are quoted and confirmed separately per account.

## Workflow

1. **Pre-flight:** `enrich_credit_balance()`; quote Growth+ and other-plans totals; confirm.
2. **Resolve domains:** `enrich_company_lookup(company_domain="<domain>", enrich_profile="skip")`. Never retry a null (charged); mark `unresolved`.
3. **Account profile:** `enrich_company_profile(url="<company_url>", funding_data="include", acquisitions="include", extra="include", use_cache="if-present")`. Read:
   - `acquisitions.acquired_by` — non-null is an ownership-change risk. Null or missing renders as `"acquisition data not on file (not a clean signal)"` — never "clean" or "not acquired" (live, `acquisitions` was empty even for large acquirers). Empty `acquisitions.acquired` → `no acquisition data on file` (never `0`).
   - `funding_data[]` rounds (`announced_date` within `lookback_months` = recent round) and `extra.total_funding_amount`; no rounds → `no funding data on file` (never `0`).
   - Dated `updates[]`, `search_id`, and `affiliated_companies[]` (`name`, `link` — use `.link`, not `.url`).
4. **Champions:** `enrich_person_profile(profile_url="<champion_url>", use_cache="if-recent")`. Compare `experiences[]` against the customer's normalized `company_linkedin_profile_url`:
   - Current entry (`ends_at == null`; future year-only `ends_at` clamped to today, labelled `approx (year-only)`) with same title → `IN_ROLE`.
   - Current entry at the customer with a different / more senior title → `PROMOTED` (sponsor role change).
   - No current entry at the customer → `LEFT_COMPANY`, naming the new current employer if any.
   Never quote `summary`; label `activities[]` `undated (age unknown)` unless dated by the activity-ID decode (`BigInt(id) >> 22n` = epoch ms).
5. **Headcount curve:** `at_date` = today − `lookback_months` (clamp to month end). `enrich_employee_count(url="<company_url>", use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url="<company_url>", at_date="<YYYY-MM-DD>", use_cache="if-present", coy_name_match="exclude")`. Same cache policy on both — never mix. Delta % = (now − then) / then × 100. The same delta drives both contraction risk and `SEAT GROWTH`.
6. **Hiring pulse:** `enrich_job_search(search_id="<search_id>", when="past-month", keyword="<expansion_dept_keyword>")` (omit `keyword` if not given). Retry once on 503; `10+` when `next_page_no` present; parse ISO `list_date`. `0` postings → `0 LinkedIn postings (may recruit off-LinkedIn)`: count it as a freeze risk **only** alongside flat or declining headcount, and never as proof the department is not hiring.
7. **Declared affiliates (display only):** keep only `affiliated_companies[]` whose `link` contains `"/company/"`; drop `/showcase/` brand pages completely (live, 85–100% of affiliates were showcase pages). Label each kept entry `"declared affiliate (unverified ownership)"`. Affiliates are **excluded from scoring and ranking**. Size them with `enrich_company_profile(url="<affiliate_link>", use_cache="if-present")` only when `max_affiliates_to_size` > 0.
8. **Opt-in new-department buyer (`find_new_dept_buyer=true`, confirmed):** `enrich_employee_list(url="<company_url>", coy_name_match="exclude", employment_status="current", boolean_role_search="<dept_titles>", enrich_profiles="enrich", page_size="3")`, e.g. `("Head of Data" OR "VP Data" OR CDO) NOT assistant`. Strictly post-filter by normalized `company_linkedin_profile_url` with `ends_at == null`. If `find_email=true`, `enrich_work_email(profile_url="<url>")` → `pending (async)`.
9. **Opt-in new execs (`check_new_execs=true`, confirmed separately):** `enrich_employee_list(url="<company_url>", coy_name_match="exclude", employment_status="current", sort_by="recently-joined", boolean_role_search="<dept_titles>", enrich_profiles="enrich", page_size="5")`. Same strict post-filter; report new arrivals with start dates.
10. **Churn risk tier:**
    - **RED:** champion `LEFT_COMPANY`, OR `acquired_by` non-null, OR headcount ≤ −10%.
    - **YELLOW:** headcount −2% to −9.9%, OR flat (−2% to +2%) + 0 postings, OR sponsor `PROMOTED` / role change.
    - **GREEN:** champions `IN_ROLE` and steady or growing headcount.
    A null `acquired_by` never contributes to GREEN; it is shown as "not on file".
11. **Expansion flags (same data, independent of risk tier):**
    - `SEAT GROWTH` — headcount delta ≥ +15%.
    - `FUNDING UNLOCK` — round with `announced_date` within `lookback_months`.
    - `DEPT HIRING` — ≥ 1 `expansion_dept_keyword` posting in the past month.
    - `NEW DEPT BUYER` — verified buyer found (opt-in only).
    Expansion tier: **HIGH** ≥ 2 flags, **MEDIUM** 1 flag, **NONE** 0. A RED account with expansion flags is shown as "save first, expand later".
12. Sort by risk (RED first), then expansion tier. Never fabricate signals or fields; stamp every signal with its API date.

## Output Format

| Account | Risk | Expansion | Champion status | Headcount Δ (window) | Ownership change | Postings (past month) | Recent round (date) | Key evidence (dated) |
|---|---|---|---|---|---|---|---|---|
| Globex | YELLOW | HIGH (SEAT GROWTH, FUNDING UNLOCK) | PROMOTED | +18% (2026-06-15 → 2026-12-15) | acquisition data not on file (not a clean signal) | 0 LinkedIn postings (may recruit off-LinkedIn) | Series C (2026-10-02) | … |

Declared affiliates (not scored): `Globex Labs — declared affiliate (unverified ownership)`.

JSON:

```json
{"lookback_months": 6, "accounts": [{"name": "", "linkedin_url": "", "risk": "RED|YELLOW|GREEN", "expansion_tier": "HIGH|MEDIUM|NONE", "expansion_flags": ["SEAT GROWTH", "FUNDING UNLOCK", "DEPT HIRING", "NEW DEPT BUYER"], "champions": [{"profile_url": "", "status": "IN_ROLE|PROMOTED|LEFT_COMPANY", "current_title": "", "new_company": null}], "headcount": {"now": 0, "then": 0, "at_date": "YYYY-MM-DD", "delta_pct": 0}, "acquired_by": "acquisition data not on file (not a clean signal)", "postings_past_month": "0 LinkedIn postings (may recruit off-LinkedIn)|N|10+", "recent_round": {"type": "", "amount": null, "announced_date": "YYYY-MM-DD"}, "declared_affiliates": [{"name": "", "link": "https://www.linkedin.com/company/...", "label": "declared affiliate (unverified ownership)", "scored": false}], "buyer": null, "new_execs": [], "reasons": [], "as_of": "YYYY-MM-DD"}], "unresolved": [], "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits — stop and return scored accounts so far. |
| 404 | Company or champion missing — note `not found`; champion 404 counts as `unknown`, not `LEFT_COMPANY`. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; then mark the signal `unknown (503)`. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Lookup null | Charged; never retry; list under `unresolved`. |
| Null `acquired_by` | `acquisition data not on file (not a clean signal)`; never "not acquired". |
| `/showcase/` affiliate links | Drop; never present brand pages as subsidiaries. |
| No champions supplied | Score on company signals only and note `champion status not checked`. |
| `enrich_work_email` HTTP 202 | `pending (async)`; never guess addresses. |
