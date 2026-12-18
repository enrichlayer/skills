---
name: hiring-demand-map
description: Map live hiring demand for a role keyword across a region or a filter-built cohort of companies using Enrich Layer job listings and sampled job profiles (for side-by-side comparison of named peers, use job-posting-benchmark). Use when asked "who is hiring for X in Y", "map demand for data engineers in Berlin", or "which companies in this sector are hiring sales roles".
---

# Hiring Demand Map

Quantify and list open roles for a keyword across a region (`geo_id`) or a cohort discovered from `country` / `city` / `industry` filters, using only Enrich Layer job data. To compare a named list of peer companies side by side (hiring, competition, requirements), use `job-posting-benchmark` — this skill does not duplicate that peer table.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `keyword` | Yes | — | Role keyword, e.g. `data engineer`. Passed as `keyword`. |
| `geo_id` | One of geo/cohort | — | **Numeric** location ID (e.g. `92000000` for worldwide). Text like "Berlin" is not accepted; ask the user for the numeric ID if unknown. |
| Company cohort | One of geo/cohort | — | `country` / `city` / `industry` filters used with `enrich_company_search` (a named peer list → `job-posting-benchmark`). |
| `cohort_size` | No | `10` | Max companies to resolve (caps search credits). |
| `when` | No | `past-month` | Posting recency window: `yesterday`, `past-week`, `past-month`, `anytime`. |
| `experience_level` | No | any | `internship`, `entry_level`, `associate`, `mid_senior_level`, `director`. |
| `job_type` | No | `anything` | `full-time`, `part-time`, `contract`, `internship`, `temporary`, `volunteer`, `anything`. |
| `flexibility` | No | any | `remote`, `on-site`, `hybrid`, `anything`. |
| `scan_compensation` | No | `false` | If true, fetch up to N job descriptions to scan for pay text. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any multi-call batch. |
| `enrich_company_search` | 3 per URL returned + 1 per result with `enrich_profiles="enrich"` | Build a cohort from `country`/`city`/`industry` with `employee_count_min="11"`. Cap with `page_size`. |
| `enrich_company_profile` | 1 base | Read each company's `search_id` (the numeric company ID required by job tools). |
| `enrich_company_id_lookup` | 0 | Optional: map a known numeric `id` back to a profile URL. |
| `enrich_job_search` | 2 per page | One page of listings per call; demand = `len(job)`, or `"10+"` when `next_page_no` is present. |
| `enrich_job_profile` | 2 | Sampled detail: `total_applicants` (competition signal), `seniority_level`, `employment_type`, `job_description` (compensation text). |

Budget example: cohort of 10 via enriched search (40, with HQ and `search_id` on each profile) + up to 10 job searches (20) + 5 sampled job profiles (10) = **~70 credits**; geo-only mode = **2 credits** (1 search; a sample of ≤ 10 postings) + 2 per sampled job profile. Each extra filter slice (`geo_id` / `experience_level` / `keyword`) adds 2 per company.

The job-count endpoint is excluded from this skill (live tests returned `0` / 503 while `enrich_job_search` worked); demand is measured from `enrich_job_search` pages only.

Guardrails:
- Call `enrich_credit_balance` first; if the estimate exceeds 20 credits, state the estimate and get explicit user confirmation before running.
- **Single-page limit:** `enrich_job_search` returns one page per MCP call. Report `len(job)` as the open-role count, and `"10+"` (a lower bound) when the response includes `next_page_no`. To add resolution for busy companies, slice by `geo_id`, `experience_level`, or `keyword` variants only when the user budgets the extra 2 credits per slice.
- **503 retry:** `enrich_job_search` occasionally returns 503 — retry once after a short pause before marking a row `retry_later`.
- `geo_id` is numeric only. Never guess an ID from a city name.
- Salary is **not** a structured field. Compensation can only be found as free text inside a job description from `enrich_job_profile`.
- No `list_date` input exists in MCP; recency is controlled by `when` (default `past-month`). Each returned `job[].list_date` is an ISO `"YYYY-MM-DD"` string (not a `{day, month, year}` object) — parse it as such for "most recent listing".
- Use `enrich_job_profile` fields `total_applicants`, `seniority_level`, `employment_type`, and `job_description`. Do not rely on `apply_url` or `job_functions` (unreliable live).

## Workflow

1. **Pre-flight.** Call `enrich_credit_balance`. Compute the estimate from the table above and confirm with the user if > 20 credits.
2. **Resolve the cohort.**
   - Geo mode: skip to step 3 with `geo_id` only (no `search_id`). The result is a **sample of ≤ 10 postings** for the whole region (one page), not a market count — label it that way.
   - Filter mode: call `enrich_company_search(country=..., city=..., industry=..., employee_count_min="11", enrich_profiles="enrich", page_size="<cohort_size>")` — the `11` floor drops 2–10 person shells. Read `search_id` from each enriched profile; if a profile lacks it, call `enrich_company_profile(url=..., use_cache="if-present")` (1 credit). **HQ check:** search `country` matches any office — drop companies whose enriched `hq.country` differs from `country` (list them as "HQ outside <country>").
   - A named list of peer company URLs: point the user to `job-posting-benchmark` instead.
   - Drop companies with no `search_id`; list them under "Unresolved".
3. **Measure demand.** For each `search_id` (or the single `geo_id`), call `enrich_job_search(search_id=..., keyword=..., geo_id=..., when=<when, default "past-month">, experience_level=..., job_type=..., flexibility=...)`. Use identical filters for every call so results are comparable; retry once on 503. `open_roles = len(job)`, reported as `"10+"` when `next_page_no` is present. Optionally slice by `geo_id` / `experience_level` / `keyword` variants (2 credits each) when budgeted.
4. **Keep the sample.** Keep the single returned page as the listing sample (title, URL, location, `list_date` parsed as `"YYYY-MM-DD"`); do not attempt further pages unless slicing was budgeted.
5. **Sample job profiles.** Pick up to 5 listings across the top companies (confirm the 2-credit cost each) and call `enrich_job_profile(url=...)`. Record `total_applicants` (competition/demand signal), `seniority_level`, and `employment_type`. `total_applicants` caps at `200`: render it as `"200+"`. `job_description` arrives as raw HTML or Markdown — strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings) before scanning. If `scan_compensation=true`, search `job_description` for currency symbols, "salary", "per year", "OTE", or ranges like `90,000–120,000`; quote the exact snippet and mark everything else `not stated`.
6. **Score demand.** For each company bucket `open_roles`: High (`"10+"`), Medium (5–9), Low (1–4), None (0). Sort by bucket, then by sampled `total_applicants` (lower applicants per role = less competition), then by most recent `list_date`.
7. **Stamp and report.** Record the UTC run date on every row. Never fabricate listings, counts, IDs, or salary figures; anything not in an API response is reported as unknown.

## Output Format

```markdown
## Hiring demand: "data engineer" — past-month (retrieved 2026-12-15 UTC)
Cohort: 10 companies (country=DE, industry=Software, ≥ 11 employees); 2 dropped — HQ outside DE
| Company | Open roles | Demand | Latest list_date |
|---|---|---|---|
| Example Co | 10+ | High | 2026-12-11 |

Sampled listings: Senior Data Engineer @ Example Co — 48 applicants — "€85,000–€100,000" (JD text)
For a side-by-side peer comparison of requirements and competition, run `job-posting-benchmark`.

(Geo mode prints "sample of ≤ 10 postings" instead of a company table.)
```

```json
{
  "keyword": "data engineer",
  "mode": "filter | geo (sample of <= 10 postings)",
  "filters": {"geo_id": null, "employee_count_min": "11", "when": "past-month", "experience_level": null, "job_type": "anything", "flexibility": null},
  "retrieved_at": "2026-12-15",
  "companies": [
    {"name": "Example Co", "profile_url": "https://www.linkedin.com/company/example", "search_id": "1234567",
     "open_roles": "10+", "has_next_page": true, "demand": "High",
     "sample_jobs": [{"title": "Senior Data Engineer", "url": "...", "location": "...", "list_date": "2026-12-11",
                      "total_applicants": 48, "seniority_level": "Mid-Senior level", "employment_type": "Full-time"}],
     "compensation_snippets": ["€85,000–€100,000"]}
  ],
  "unresolved": [],
  "dropped_hq_mismatch": [],
  "credits_used_estimate": 70
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | API key missing/invalid — ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop, report balance from `enrich_credit_balance`. |
| 404 | Company or job URL not found — list under "Unresolved", continue. |
| 429 | Rate limited — back off (2s, 4s, 8s) and retry up to 3 times, then pause the batch. |
| 503 | Common on `enrich_job_search` — retry once after a pause; otherwise mark row `retry_later` (never report it as 0 demand). |
| Empty/null result | Report `0` or `no listings`, never infer demand. Missing `search_id` → unresolved. |
| Pending `enrich_work_email` | Not used by this skill. |
