---
name: gtm-context-setup
description: Builds a reusable go-to-market context file (persona, voice, positioning, competitors, ICP filters) from a single LinkedIn person or company URL using Enrich Layer. Use when the user says "set up my GTM context", "learn about my company from this URL", or "prepare context for outbound skills".
---

# GTM Context Setup

Turn one LinkedIn profile or company URL into `.enrichlayer/gtm-context.md` so downstream prospecting skills work without interrogating the user.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_url` | Yes | — | A LinkedIn person URL (`/in/...`) or company URL (`/company/...`). |
| `company_url` | No | Derived from the person's current experience | Override when the seller's current employer is ambiguous. |
| `output_path` | No | `.enrichlayer/gtm-context.md` | Overwrite only after showing a diff summary to the user. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | When | Credits |
|---|---|---|
| `enrich_credit_balance` | Pre-flight, always | 0 |
| `enrich_person_profile` | Seed is a person URL | 1 base (+1 if `use_cache="if-recent"`; new accounts default to `if-recent`) |
| `enrich_company_profile` | Always (seller's company) | 1 base +1 `categories` +1 `funding_data` +1 `extra` = 4 (+1 with `use_cache="if-recent"`) |
| `enrich_employee_count` | Size baseline for ICP floors | 1 with `use_cache="if-present"` (required — omitting it returns HTTP 400 on `if-recent` accounts) |
| `enrich_company_picture` | Optional logo for the context file | 0 |

- Typical budget: **5–8 credits**. Below the 20-credit confirmation threshold, but still run `enrich_credit_balance` first and stop if the balance is lower than the estimate.
- No charge-on-null tools are used. Do not fall back to `enrich_company_lookup` (2 credits, charges on null) unless the user supplies only a domain and approves the extra 2 credits.

## Workflow

1. Call `enrich_credit_balance`. If balance < 8, report the shortfall and stop.
2. Classify `seed_url`: `/in/` → person path; `/company/` → company path; anything else → ask for a LinkedIn URL.
3. Person path: call `enrich_person_profile(profile_url=seed_url)`. Capture `full_name`, `headline`, `occupation`, `experiences[]` (title, company, `company_linkedin_profile_url`, `starts_at`), `activities[]`, `articles[]` (often empty). Never quote or derive voice from `summary` — junk/placeholder text has been observed on real profiles. The current employer is the experience with `ends_at = null`; if several, pick the most recent `starts_at`.
4. Call `enrich_company_profile(url=<company_url>, categories="include", funding_data="include", extra="include")`. Capture `name`, `search_id`, `description`, `tagline`, `industry`, `specialities[]`, `company_size`, `hq`, `categories`, `funding_data[]`, `extra.total_funding_amount`, dated `updates[]` (`text`, `posted_on` — launches and positioning), `similar_companies[]` (peers; live profiles return ~10).
4b. Size baseline: `enrich_employee_count(url=<company_url>, use_cache="if-present", coy_name_match="exclude")` → `employee_count`. Recommended ICP floors: `employee_count_min = max(11, floor(baseline / 5))`, `employee_count_max = baseline × 5` (the ≥ 11 floor keeps 2–10 person shells out of `enrich_company_search`).
5. Derive sections strictly from returned fields:
   - **Persona** — seller's role, seniority, tenure (today minus `starts_at`, in months).
   - **Voice** — 3 traits inferred from `headline`, `activities[]`, `articles[].title` (if any), and `updates[].text` (quote short snippets from posts/updates as evidence — never from `summary`).
   - **Positioning** — one-line value statement paraphrased from `description`/`tagline` plus top 3 `specialities`, and the 3 newest dated `updates[]` (launches, announcements) with `posted_on`.
   - **Peers / competitors** — names, URLs, and industries from `similar_companies[]` (label as "LinkedIn similar companies", not confirmed competitors).
   - **Company facts** — `search_id` (for `enrich_job_search` downstream), `industry`, size baseline with fetch date.
   - **ICP filters** — ready-to-use `enrich_company_search` parameters for `icp-account-list`, `icp-to-outreach`, and `signal-led-outreach`: `industry`, `country`, `employee_count_min`/`employee_count_max` (from the size baseline above), `description` boolean built from top specialities (e.g. `"payments" OR "billing"`).
6. Never fabricate signals or fields; stamp every claim with its API date (`fetched_at` = today, plus `posted_on`/`announced_date` where present). Missing fields are written as `unknown`.
7. Write the file to `output_path` and print a summary table.

## Output Format

`.enrichlayer/gtm-context.md`:

```markdown
# GTM Context — <Company> (fetched 2026-12-15)
## Persona
| Field | Value | Source |
## Voice
- Trait — evidence "<snippet>" (updates[], posted_on 2026-11-02)
## Positioning
| Posted | Update (launch / positioning) |
## Company Facts
| search_id | Industry | Employees (baseline, use_cache=if-present) | Fetched |
## Peers (LinkedIn similar_companies[])
| Name | URL | Industry |
## ICP Filters (for icp-account-list, icp-to-outreach, signal-led-outreach)
```json
{"industry": "...", "country": "US", "employee_count_min": 50, "employee_count_max": 500, "description": "\"payments\" OR \"billing\""}
```
```

Structured JSON echoed to chat:

```json
{"seller": {"name": "", "title": "", "tenure_months": 0}, "company": {"name": "", "search_id": "", "industry": "", "specialities": [], "employee_count_baseline": 0, "updates": [{"posted_on": "", "summary": ""}]}, "peers": [{"name": "", "url": "", "industry": ""}], "icp_filters": {}, "fetched_at": "YYYY-MM-DD", "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing/invalid — ask the user to reconnect the MCP server. |
| 403 | Insufficient credits or plan — show balance and stop. |
| 404 | Profile/company not found — ask for a corrected URL; do not guess. |
| 429 | Rate limited — wait and retry up to 3 times with backoff (2s, 4s, 8s). |
| 503 | Upstream fetch failed — retry once; then suggest `use_cache="if-present"`. |
| Empty/null fields | Write `unknown`; never fill with assumptions. |
| No current employer | Ask for `company_url` explicitly. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Junk `summary` text | Ignore; never quote it in voice or persona. |
| `enrich_work_email` pending | Not used by this skill. |
