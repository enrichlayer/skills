---
name: geo-expansion-radar
description: Spots companies expanding into a new country or metro with Enrich Layer — flags firms posting jobs in a target geo (numeric geo_id) whose company profile lists no office there and whose local headcount is zero or minimal, with an optional expansion-lead lookup. Use when the user says "who is expanding into the UK", "companies hiring in Singapore without an office", or "new-market expansion signals" (EOR, payroll, international agencies, commercial real estate).
---

# Geo Expansion Radar

Find companies hiring in a target geography where they have no office and little or no local team yet — the moment they need EOR, payroll, local agencies, or space.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 1–20 domains or LinkedIn company URLs. |
| `target_geo_id` | Yes | — | **Strictly numeric** LinkedIn location ID. Resolve from the verified table below; for unlisted geographies ask the user — never guess. |
| `target_country` | Yes | — | ISO alpha-2 matching `target_geo_id`, e.g. `GB`, `DE`, `SG`. |
| `role_keyword` | No | — | Optional job `keyword`. |
| `when` | No | `past-month` | Job recency (`past-24h`, `past-week`, `past-month`). |
| `include_lead` | No | `false` | Opt-in expansion-lead lookup. |

### Verified `geo_id` table

Only IDs confirmed live against `enrich_job_search` are listed. Add rows only after a live confirmation.

| Geography | ISO | `geo_id` | Verified |
|---|---|---|---|
| United Kingdom | GB | `101165590` | Live `enrich_job_search` run |

Any other geography → mandatory stop: ask the user for the numeric LinkedIn location ID.

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`. Every parameter value is passed as a string.

| Step | Tool | Credits |
|---|---|---|
| 1 | `enrich_credit_balance` | 0 (lags 5–30s) |
| 2 | `enrich_company_lookup(enrich_profile="skip")` | 2 per domain (charged on null) |
| 3 | `enrich_company_profile(use_cache="if-present")` | 1 per company |
| 4 | `enrich_job_search` | 2 per company (single page per call) |
| 5 | `enrich_person_search(page_size="1")` (only jobs > 0 and no office) | ≤ 3 per company |
| 6 | `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size="3")` (opt-in) | ≤ 31 per company |

- Estimate: **3 credits/company** (no jobs, or already has an office) to **6 credits/company** (new-geo hirer verified), +2 per domain resolved. 20 domains worst case = `40 + 120` = 160 credits. Confirm when worst case > 20.

## Workflow

1. **Resolve and validate `target_geo_id`:** if the user names a geography in the verified table, use its ID. Otherwise the ID must be supplied by the user and be all digits; if missing or non-numeric (e.g. `"London"`) for an unlisted geography, stop and ask for the numeric ID — never guess one. Then `enrich_credit_balance()`; quote best/worst case and confirm.
2. **Resolve domains:** `enrich_company_lookup(company_domain="<domain>", enrich_profile="skip")`. Null results are charged — never retry; mark `unresolved`.
3. **Profile:** `enrich_company_profile(url="<company_url>", use_cache="if-present")`. Inspect `locations[]` (`country`, `city`, `state`, `is_hq`), `hq`, `search_id`, `company_size`. Record whether `target_country` appears in any `locations[].country`.
4. **Geo hiring:** `enrich_job_search(search_id="<search_id>", geo_id="<target_geo_id>", when="past-month", keyword="<role_keyword>")` (omit `keyword` if not supplied). Retry once on 503. Show `10+` when `next_page_no` is present; parse ISO `list_date`. On `0`, report `0 LinkedIn postings in target geo`.
5. **Local footprint (only when jobs > 0 AND `target_country` absent from `locations[]`):** `enrich_person_search(current_company_profile_url="<company_url>", country="<target_country>", page_size="1")`. Read `total_result_count`: `0` → `NEW GEO (no local staff)`; `1–4` → `EARLY (< 5 local staff)`; ≥ 5 → `ESTABLISHED (unlisted office)`.
6. **Opt-in lead (`include_lead=true`):** confirm cost, then `enrich_employee_list(url="<company_url>", coy_name_match="exclude", employment_status="current", boolean_role_search='"International" OR "Expansion" OR "VP People" OR "Head of People" OR COO OR CFO', enrich_profiles="enrich", page_size="3")`. Strictly post-filter by normalized `company_linkedin_profile_url` with `ends_at == null`. Never quote `summary`.
7. Rank: NEW GEO > EARLY > ESTABLISHED > has office > no postings. Stamp claims with API dates.

## Output Format

Target: `<target_country>` / geo_id `<target_geo_id>`.

| Rank | Company | HQ | Office in target? | Postings in geo | Latest | Local staff | Signal | Lead |
|---|---|---|---|---|---|---|---|---|

JSON:

```json
{"target": {"geo_id": "", "country": ""}, "companies": [{"name": "", "linkedin_url": "", "hq_country": "", "has_target_office": false, "postings_in_geo": "0|N|10+", "latest_list_date": "YYYY-MM-DD", "sample_titles": [], "local_staff_count": null, "signal": "NEW GEO|EARLY|ESTABLISHED|HAS OFFICE|NO POSTINGS", "lead": null, "as_of": "YYYY-MM-DD"}], "unresolved": [], "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| Non-numeric or missing `target_geo_id` | Stop before spending; ask for the numeric ID. |
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits — stop and return rows so far. |
| 404 | Company missing — drop and note. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 on `enrich_job_search` | Retry once; then mark `unknown (503)`. |
| Lookup returns null | Charged; never retry; list under `unresolved`. |
| 0 postings | `0 LinkedIn postings in target geo`; skip Step 5. |
| Missing `search_id` | Mark `jobs unavailable`; skip Steps 4–5. |
