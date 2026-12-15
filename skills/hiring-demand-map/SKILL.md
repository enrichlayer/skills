---
name: hiring-demand-map
description: Map live hiring demand for a role keyword across a region or a cohort of companies using Enrich Layer job counts and job listings. Use when asked "who is hiring for X in Y", "map demand for data engineers in Berlin", or "which of these companies are hiring sales roles".
---

# Hiring Demand Map

Quantify and list open roles for a keyword across a region (`geo_id`) or a company cohort, using only Enrich Layer job data.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `keyword` | Yes | — | Role keyword, e.g. `data engineer`. Passed as `keyword`. |
| `geo_id` | One of geo/cohort | — | **Numeric** location ID (e.g. `92000000` for worldwide). Text like "Berlin" is not accepted; ask the user for the numeric ID if unknown. |
| Company cohort | One of geo/cohort | — | Either a list of company profile URLs, or `country` / `city` / `industry` filters used with `enrich_company_search`. |
| `cohort_size` | No | `10` | Max companies to resolve (caps search credits). |
| `when` | No | `past-month` | Posting recency window: `yesterday`, `past-week`, `past-month`, `anytime`. |
| `experience_level` | No | any | `internship`, `entry_level`, `associate`, `mid_senior_level`, `director`. |
| `job_type` | No | `anything` | `full_time`, `part_time`, `contract`, `internship`, `temporary`, `volunteer`, `anything`. |
| `flexibility` | No | any | `remote`, `on-site`, `hybrid`, `anything`. |
| `scan_compensation` | No | `false` | If true, fetch up to N job descriptions to scan for pay text. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any multi-call batch. |
| `enrich_company_search` | 3 per URL returned | Build a cohort from `country`/`city`/`industry`. Cap with `page_size`. |
| `enrich_company_profile` | 1 base | Read each company's `search_id` (the numeric company ID required by job tools). |
| `enrich_company_id_lookup` | 0 | Optional: map a known numeric `id` back to a profile URL. |
| `enrich_job_count` | 2 per request | Count matching postings per company or per `geo_id`. |
| `enrich_job_search` | 2 per request | One page of listings per call. |
| `enrich_job_profile` | 2 | Optional description scan for compensation text. |

Budget example: cohort of 10 via search (30) + 10 profiles (10) + 10 counts (20) + 10 searches (20) = **~80 credits**; geo-only mode = **4 credits** (1 count + 1 search). Add 2 per scanned job description.

Guardrails:
- Call `enrich_credit_balance` first; if the estimate exceeds 20 credits, state the estimate and get explicit user confirmation before running.
- **Single-page limit:** `enrich_job_search` returns one page per MCP call; no pagination cursor is exposed. Report counts from `enrich_job_count` and treat listings as a sample.
- `geo_id` is numeric only. Never guess an ID from a city name.
- Salary is **not** a structured field. Compensation can only be found as free text inside a job description from `enrich_job_profile`.
- No `list_date` input exists in MCP; recency is controlled only by `when`. If a listing response carries a posting date, report it as returned.

## Workflow

1. **Pre-flight.** Call `enrich_credit_balance`. Compute the estimate from the table above and confirm with the user if > 20 credits.
2. **Resolve the cohort.**
   - Geo mode: skip to step 3 with `geo_id` only (no `search_id`).
   - URL list: call `enrich_company_profile(url=...)` for each; read `search_id`.
   - Filter mode: call `enrich_company_search(country=..., city=..., industry=..., page_size="<cohort_size>")`, then `enrich_company_profile` for each returned URL to read `search_id`.
   - Drop companies with no `search_id`; list them under "Unresolved".
3. **Count demand.** For each `search_id` (or the single `geo_id`), call `enrich_job_count(search_id=..., keyword=..., geo_id=..., when=..., experience_level=..., job_type=..., flexibility=...)`. Use identical filters for every call so counts are comparable.
4. **Sample listings.** For each company with count > 0 (or the geo query), call `enrich_job_search` with the same filters. Keep the single returned page; do not attempt further pages.
5. **Optional compensation scan.** If `scan_compensation=true`, pick at most 5 job URLs (confirm the 2-credit cost each), call `enrich_job_profile(url=...)`, and search the description text for currency symbols, "salary", "per year", "OTE", or ranges like `90,000–120,000`. Quote the exact snippet; mark everything else as `not stated`.
6. **Score demand.** For each company: `demand_index = job_count` bucketed as High (≥ 20), Medium (5–19), Low (1–4), None (0). Sort descending by count, then by most recent listing.
7. **Stamp and report.** Record the UTC run date on every row. Never fabricate listings, counts, IDs, or salary figures; anything not in an API response is reported as unknown.

## Output Format

```markdown
## Hiring demand: "data engineer" — past-month (retrieved 2026-12-15 UTC)
| Company | search_id | Open roles | Demand | Sample titles | Comp mentioned |
|---|---|---|---|---|---|
| Example Co | 1234567 | 23 | High | Senior Data Engineer; Data Platform Engineer | "€85,000–€100,000" (JD text) |
```

```json
{
  "keyword": "data engineer",
  "filters": {"geo_id": null, "when": "past-month", "experience_level": null, "job_type": "anything", "flexibility": null},
  "retrieved_at": "2026-12-15",
  "companies": [
    {"name": "Example Co", "profile_url": "https://www.linkedin.com/company/example", "search_id": "1234567",
     "job_count": 23, "demand": "High", "sample_jobs": [{"title": "Senior Data Engineer", "url": "...", "location": "..."}],
     "compensation_snippets": ["€85,000–€100,000"]}
  ],
  "unresolved": [],
  "credits_used_estimate": 80
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | API key missing/invalid — ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop, report balance from `enrich_credit_balance`. |
| 404 | Company or job URL not found — list under "Unresolved", continue. |
| 429 | Rate limited — back off (2s, 4s, 8s) and retry up to 3 times, then pause the batch. |
| 503 | Upstream fetch failed — retry once after a pause; otherwise mark row `retry_later`. |
| Empty/null result | Report `0` or `no listings`, never infer demand. Missing `search_id` → unresolved. |
| Pending `enrich_work_email` | Not used by this skill. |
