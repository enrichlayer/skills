---
name: prospect-search
description: Finds B2B prospects person-first with Enrich Layer — searches by title, location, and keywords, relaxes empty filters transparently, verifies each person's current role, scores their deduplicated current employers against an ICP, and queues opt-in work emails for top scorers only. Use when the user says "find me VPs of Sales in Austin", "person-first prospect list", or "search people by title and score their companies".
---

# Prospect Search

Start from the person (title + location + keywords), verify they still hold the role, then score their current employer against your ICP. Complements `icp-account-list`, which starts company-first.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `current_role_title` | Yes | — | e.g. `VP Sales`, `Head of RevOps`. |
| `country` | No | — | ISO alpha-2, e.g. `US`, `GB`. |
| `region` | No | — | State / region name. |
| `city` | No | — | City name. Quote multi-word values inside the string, e.g. `city="\"San Francisco\""`; if a city returns 0 results, relax to `region`. |
| `skills` / `industries` / `current_job_description` | No | — | Optional keyword filters. |
| `target_icp` | No | from `.enrichlayer/gtm-context.md` | Size / funding / industry / HQ criteria used to score employers. |
| `max_people` | No | `"10"` | Search `page_size`; max `"25"`. |
| `find_email` | No | `false` | Opt-in work emails. |
| `top_n_emails` | No | 5 | Emails queued only for the top N ICP-qualified prospects. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`. Every parameter value is passed as a string.

| Step | Tool | Credits |
|---|---|---|
| 1 | `enrich_credit_balance` | 0 (balance lags 5–30s) |
| 2 | `enrich_person_search` | 3 per URL returned (0 results = 0 credits). Returns profile URLs only in MCP. |
| 3 | `enrich_person_profile(use_cache="if-present")` | 1 per person |
| 4 | `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 3 per unique company |
| 5 | `enrich_work_email` (opt-in) | 3 per prospect deducted up front, refunded if not found; async (HTTP 202) |

- Example: 10 people, 10 unique employers, no email = `30 + 10 + 30` = **≤ 70 credits** (+3 per email for the top N if opted in). Fewer unique employers lowers Step 4.
- Confirm with the user before running whenever worst case > 20 credits.

## Workflow

1. **Pre-flight:** `enrich_credit_balance()`. Quote best case (all employers shared) and worst case (all unique, plus emails if opted in); confirm when worst case > 20.
2. **Search:** `enrich_person_search(current_role_title="<title>", city="<city>", region="<region>", country="<country>", skills="<skills>", industries="<industries>", current_job_description="<keywords>", page_size="<max_people>")`. Only pass filters the user supplied. The MCP search returns URLs only — there is no profile enrichment or company-firmographic filter on this tool, so never assume one.
   - **Empty-search relaxation ladder** (0 results cost 0 credits; tell the user each fallback before or alongside the rerun):
     1. Drop optional `skills` / `current_job_description`.
     2. Widen location: `city` → `region` → `country`.
     3. Broaden `current_role_title` to synonyms (e.g. `VP Sales` → `"Head of Sales"`, `"Sales Director"`).
   - Stop after the ladder is exhausted and report "no prospects found" with the filters tried.
3. **Verify people:** `enrich_person_profile(profile_url="<url>", use_cache="if-present")` per URL. Keep a person only if `experiences[]` has a current entry (`ends_at == null`; a future year-only `ends_at` such as `{day: 31, month: 12}` is clamped to today and labelled `approx (year-only)`) whose title matches the target role. Never quote `summary` verbatim; label any `activities[]` as `undated (age unknown)`.
4. **Deduplicate & score employers:** collect unique normalized `company_linkedin_profile_url` values (lowercase, strip trailing `/` and query string) from Step 3. Per unique company: `enrich_company_profile(url="<company_url>", funding_data="include", extra="include", use_cache="if-present")`. Score against `target_icp` using industry, size, `hq`, and `extra.total_funding_amount` (read first; else sum disclosed `funding_data[]` rounds labelled `partial`). Show each criterion as pass/fail so the score is transparent (e.g. 4 criteria → score 0–4). For size, prefer `company_size_on_linkedin` (or a verified employee count when one is on hand) over the `company_size` bucket, which was stale live (201–500 listed for a ~1,000-person company); record which field was used.
5. **Opt-in emails (`find_email=true` only):** pick the top `top_n_emails` prospects by employer score and call `enrich_work_email(profile_url="<url>")`. Record `pending (async)` (HTTP 202) until delivered via `callback_url` or dashboard logs. Never guess addresses.
6. Stamp every claim with the API date; never fabricate fields.

## Output Format

Filters used (including any relaxation steps), then:

| Rank | Name | Current title | Company | ICP score | Criteria met | Email status |
|---|---|---|---|---|---|---|

JSON:

```json
{"filters": {"applied": {}, "relaxations": []}, "prospects": [{"name": "", "profile_url": "", "current_title": "", "company": {"name": "", "linkedin_url": "", "industry": "", "company_size": "", "company_size_on_linkedin": null, "size_source": "company_size_on_linkedin | company_size", "hq_country": "", "total_funding_amount": null}, "icp_score": 0, "criteria": {"industry": true, "size": true, "funding": false, "hq": true}, "work_email": {"status": "not_requested|pending (async)|found|not_found", "value": null}, "as_of": "YYYY-MM-DD"}], "dropped": [{"profile_url": "", "reason": "no current matching role"}], "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits — stop and return verified prospects so far. |
| 404 | Profile or company missing — drop row, note it. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; then skip and flag. |
| 0 search results | Walk the relaxation ladder, reporting each step; stop when exhausted. |
| No current matching role | Drop the person and list them under `dropped`. |
| Missing `company_linkedin_profile_url` | Keep prospect, mark ICP score `unknown`. |
| `enrich_work_email` HTTP 202 | `pending (async)`; 3 credits refunded if not found. |
