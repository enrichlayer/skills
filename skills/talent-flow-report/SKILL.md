---
name: talent-flow-report
description: Analyze where a company's recent hires came from (feeder companies) and where recent leavers went (destination companies), optionally by department. Use when asked about "talent flow", "where do their people come from/go", "feeder companies", or "attrition destinations" for a company domain or LinkedIn company URL.
---

# Talent Flow Report

Show a company's inbound feeders and outbound destinations from people who joined or left within a date window, found with person search and verified from each profile's `experiences[]`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `example.com`) or LinkedIn company URL (skips the lookup) |
| `company_name` | No | none | Improves resolution |
| `country` | Yes | — | ISO alpha-2; required by `enrich_person_search` |
| `window_months` | No | `12` | Movement window; `window_start = today − window_months` |
| `sample_size` | No | `25` | People per direction (`page_size`, max `"50"`); every URL returned is enriched |
| `department` | No | none | Unquoted grouped boolean for `current_role_title`, e.g. `engineer OR developer OR (site AND reliability)` |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Domain → company URL (skipped for a URL input) |
| `enrich_employee_count` | 1 with `use_cache="if-present"` (required — omitting it returns HTTP 400 on `if-recent` accounts) | Current headcount context |
| `enrich_person_search` | 3 per URL returned; **URLs only** | Joiners (`current_company_profile_url` + `current_role_after`) and leavers (`past_company_profile_url` + `current_role_after`) |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 under `if-recent`) | `experiences[]` for feeder/destination and hire-type verification |

Estimate (default `sample_size=25`): 2 + 1 + joiners `25 × (3 + 1)` + leavers `25 × (3 + 1)` = **~203 credits**; `sample_size=50` → **~403**. A URL input saves 2. Confirm (> 20 credits).

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. If a LinkedIn company URL was given, use it. Otherwise `enrich_company_lookup(company_domain=..., company_name=..., enrich_profile="skip")`. If null, stop (credit spent) and ask for the company URL.
3. `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", employment_status="current")` for context.
4. **Joiners:** `enrich_person_search(country=<country>, current_company_profile_url=<url>, current_role_after=<window_start>, current_role_title=<department>, page_size="<sample_size>")` (omit `current_role_title` without a department). Report `total_result_count` as the joiner pool in the window.
5. **Leavers:** `enrich_person_search(country=<country>, past_company_profile_url=<url>, current_role_after=<window_start>, current_role_title=<department>, page_size="<sample_size>")` — people who used to work at the company and started their current role inside the window. Report `total_result_count`.
6. Enrich every returned URL: `enrich_person_profile(profile_url=..., use_cache="if-present")`. Normalize URLs (lowercase, strip protocol, `www.`, query, trailing slash) and clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today, labelled `"approx (year-only)"`.
   - **Joiners — external hire vs internal promotion:** keep only people with an active (`ends_at == null`) entry at the target URL whose `starts_at` ≥ `window_start`. If the experience immediately before it is also at the target URL, it is an **internal promotion** — count it separately and exclude it from feeders. Otherwise it is an **external hire** and that prior employer is the feeder.
   - **Leavers — mandatory still-employed check:** drop anyone who still has ANY `experiences[]` entry at the target company URL with `ends_at == null` (internal movers appear in past-company results). Keep those whose target entry has `ends_at` ≥ `window_start`; the experience starting on/after that `ends_at` is the destination (or `unknown`).
7. Aggregate counts per company; compute median days between previous end and new start; list titles moving.
8. Summarise: top 3 feeders, top 3 destinations, net flow per company (joined-from − left-to), external hires vs internal promotions, and the window covered. State sample size vs `total_result_count` — results are a sample of the search order, not a census.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Feeders:

| Feeder Company | Joiners | Example Titles | Latest Join Date |
|---|---|---|---|

Destinations:

| Destination Company | Leavers | Example Titles | Latest Leave Date |
|---|---|---|---|

JSON:
```json
{"company":{"url":"","domain":"","headcount":0},"window":{"from":"YYYY-MM","to":"YYYY-MM"},"feeders":[{"company":"","count":0,"titles":[]}],"destinations":[{"company":"","count":0,"titles":[]}],"net_flow":[{"company":"","net":0}],"sample_size":{"joiners":0,"leavers":0},"pool":{"joiners_total_result_count":0,"leavers_total_result_count":0},"hire_type":{"external":0,"internal_promotion":0},"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: insufficient credits — show balance; lower `sample_size`.
- **Leaver still has an active entry at the company**: drop it — internal move, not a departure.
- **404**: company not found — ask for company profile URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once after 10s; else partial report.
- **Null lookup / empty list**: say so plainly; do not infer flows from missing data.
