---
name: partner-ecosystem-finder
description: Finds agencies, consultancies, systems integrators, and tech partners actively hiring around an ecosystem keyword with Enrich Layer — discovers candidates by firmographics or expands from seed partners' similar companies, proves ecosystem activity with live job postings, and optionally surfaces Partnerships/Alliances contacts. Use when the user says "find partners in the HubSpot ecosystem", "which SIs are hiring Snowflake consultants", or "build a channel partner list".
---

# Partner Ecosystem Finder

Build a ranked list of channel / SI / agency partners whose current hiring proves they work in your ecosystem.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `ecosystem_keyword` | Yes | — | Platform or category used as the job `keyword`, e.g. `Salesforce`, `Snowflake`. |
| `industry` | No | — | e.g. `IT Services and IT Consulting`. |
| `specialities` / `description` | No | — | Keyword filters for company search. |
| `country` | No | — | ISO alpha-2. |
| `seed_partners` | No | — | Known partner LinkedIn company URLs to expand via `similar_companies[]`. |
| `employee_count_min` | No | `"11"` | Drops 2–10 person shells. |
| `max_companies` | No | `"10"` | Search `page_size` (≤ 25). |
| `include_contacts` | No | `false` | Opt-in Partnerships/Alliances contacts. |
| `find_email` | No | `false` | Opt-in work emails for contacts. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`. Every parameter value is passed as a string.

| Step | Tool | Credits |
|---|---|---|
| 1 | `enrich_credit_balance` | 0 (lags 5–30s) |
| 2 | `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result → 4 × C |
| 2 | `enrich_company_profile(use_cache="if-present")` per seed | 1 per seed |
| 3 | `enrich_company_profile(use_cache="if-present")` when `search_id` is missing | 1 per candidate |
| 4 | `enrich_job_search` | 2 per company (single page per call) |
| 5 | `enrich_employee_list(coy_name_match="exclude", boolean_role_search=..., enrich_profiles="enrich", page_size="3")` (opt-in) | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) → ≤ 31 per partner |
| 5 | `enrich_work_email` (opt-in) | 3 per contact up front, refunded if not found; async |

- Example: 10 candidates via search, no contacts = `40 + 0–10 + 20` = **60–70 credits** (~6–7 per partner). Contacts add ≤ 31 per partner.
- `sort_by` is never used (it adds `+50`/call `+10`/employee). Confirm with the user when worst case > 20 credits.

## Workflow

1. **Pre-flight:** `enrich_credit_balance()`; quote best/worst case and confirm.
2. **Discover candidates** (either or both):
   - `enrich_company_search(industry="<industry>", specialities="<specialities>", description="<description>", country="<country>", employee_count_min="11", page_size="<max_companies>", enrich_profiles="enrich")`. Post-filter on `hq.country == country` (search can return companies headquartered elsewhere): drop mismatched rows before any job search and report `"dropped N rows: HQ outside <country>"`. Graph candidates from seeds are not country-filtered unless the user asks.
   - Per seed: `enrich_company_profile(url="<seed_url>", use_cache="if-present")`; collect unique normalized `similar_companies[].link` (use `.link`, not `.url`). Drop seeds themselves and duplicates.
3. **Ensure `search_id`:** for any candidate lacking it, `enrich_company_profile(url="<company_url>", use_cache="if-present")`.
4. **Ecosystem hiring proof:** `enrich_job_search(search_id="<search_id>", keyword="<ecosystem_keyword>", when="past-month")` per candidate. Retry once on 503. Show `10+` when `next_page_no` is present. Parse ISO `list_date`. Report `0` as `0 LinkedIn postings (may recruit off-LinkedIn)`. Rank active ecosystem hirers first, then by posting count and recency.
5. **Opt-in contacts (`include_contacts=true`):** confirm cost, then `enrich_employee_list(url="<company_url>", coy_name_match="exclude", employment_status="current", boolean_role_search='Partnerships OR Alliances OR "Channel" OR "Business Development" OR Founder', enrich_profiles="enrich", page_size="3")`. Strictly post-filter: keep only people whose `experiences[]` has an entry with normalized `company_linkedin_profile_url` equal to the partner URL and `ends_at == null`. Never quote `summary`. If `find_email=true`, `enrich_work_email(profile_url="<url>")` → `pending (async)`.
6. Stamp all claims with API dates; never fabricate.

## Output Format

| Rank | Partner | Size | Country | Source (search / similar to seed) | Ecosystem postings (past month) | Latest posting | Contact |
|---|---|---|---|---|---|---|---|

JSON:

```json
{"ecosystem_keyword": "", "partners": [{"name": "", "linkedin_url": "", "website": "", "company_size": "", "country": "", "source": "search|similar:<seed>", "ecosystem_postings": "0|N|10+", "latest_list_date": "YYYY-MM-DD", "sample_titles": [], "contacts": [{"name": "", "title": "", "profile_url": "", "work_email": {"status": "not_requested|pending (async)|found|not_found", "value": null}}], "as_of": "YYYY-MM-DD"}], "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| All search rows dropped by HQ filter | Report the count; suggest seeds or a narrower `description`. |
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits — stop and return ranked partners so far. |
| 404 | Company missing — drop and note. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 on `enrich_job_search` | Retry once; then mark `unknown (503)`. |
| 0 postings | `0 LinkedIn postings (may recruit off-LinkedIn)`; rank lower, do not drop. |
| Empty company search | Suggest relaxing `specialities` / `description` or adding `seed_partners`. |
| No contact after post-filter | Report `no partnerships contact found`. |
| `enrich_work_email` HTTP 202 | `pending (async)`; never guess addresses. |
