---
name: tech-adoption-signals
description: Finds honest, evidence-tiered proxies that a company uses a given tool or technology, using only job postings and per-account counts of employees listing the tool as a skill. Use when asked "does X use <tool>", "which accounts run <technology>", "tech adoption signals", or "technographic-style prospecting" without a technographics database.
---

# Tech Adoption Signals

Infer likely tool adoption from what companies hire for and what their people list as skills, labeling every match with its evidence tier and confidence instead of claiming verified technographics.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `tools` | Yes | — | 1–3 tool or technology names (e.g. `Snowflake`, `dbt`). |
| `accounts` | Yes | — | Company domains or LinkedIn company URLs to check. To build the account list first, use `icp-account-list` or `lookalike-accounts`. |
| `max_accounts` | No | `10` | Cap per run. |
| `window` | No | `past-month` | `when` value for `enrich_job_search`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any batch. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Resolve domain → profile and `search_id` (`enrich_profile="enrich"`). |
| `enrich_job_search` | 2 per request (single page in MCP, up to 10 jobs; retry once on 503) | Postings mentioning the tool via `keyword`. |
| `enrich_job_profile` | 2 | Read `job_description` (stack evidence), `seniority_level`, `total_applicants`. `job_functions` is often `[]` and `apply_url` often `null` — never rely on them. |
| `enrich_person_search` | 3 per URL returned; with `page_size="1"` that is 3 on a match and 0 when empty | Per-account count of current employees listing the tool: read `total_result_count`. **Returns URLs only in MCP** (`results[].profile` is `null`). |

**Per account:** lookup 3 (enriched, once) + per tool: job search 2 + up to 2 job profiles 4 + employee-skill count 3 (charged only on a match) ≈ **12 credits per account per tool** (9 when no employee lists the tool). 10 accounts × 1 tool ≈ 90–120.

Guardrails:
- Call `enrich_credit_balance` first; quote the estimate and confirm any batch over 20 credits.
- `enrich_company_lookup` charges on null — dedupe domains; never retry a null.
- `enrich_job_search` returns one page; label results "first page only" when full.
- `enrich_person_search` is used only as a counter: always `page_size="1"`, and read `total_result_count` rather than buying more URLs. The `current_company_profile_url` + `skills` combination is not live-tested — run it on the first account and, if `total_result_count` is missing, report the employee count as "unavailable" rather than paging.
- If an `enrich_employee_list` pull is added for an account (e.g. user asks for employee-skill evidence at a named company), pass `coy_name_match="exclude"` and keep only profiles whose `experiences[]` match the account's `company_linkedin_profile_url` with `ends_at == null`.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote the estimate; confirm if > 20 credits.
2. **Job evidence.**
   1. `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → `search_id`, `url`.
   2. `enrich_job_search(search_id=<id>, keyword=<tool>, when=<window>)`; retry once on HTTP 503. `list_date` is an ISO `"YYYY-MM-DD"` string.
   3. For up to 2 postings, `enrich_job_profile(url=<job url>)` and scan `job_description` for the exact tool name (case-insensitive, whole word). Capture a ≤ 20-word quote around the match, plus `seniority_level` and `total_applicants` as context. Ignore `job_functions` and `apply_url`.
   4. A posting whose title matched but description does not name the tool is tagged `Job Posting — title only`.
3. **Employee-skill count (per account, per tool).** `enrich_person_search(current_company_profile_url=<account url>, skills=<tool>, page_size="1")`. Record `total_result_count` as "N current employees list <tool>" (0 credits when 0). Do not enrich the returned URL; the count is the evidence.
4. **Tag evidence tier and confidence:**
   | Tier | Rule | Confidence |
   |---|---|---|
   | `Job Posting` | Tool named in a description fetched in this run, posted inside the window | High |
   | `Job Posting — title only` | Keyword matched, description not confirmed | Medium |
   | `Employee Skill` — count ≥ 5 | `total_result_count` ≥ 5 current employees list the tool | Medium |
   | `Employee Skill` — count 1–4 | 1–4 current employees list the tool | Low |
   Two or more independent sources for one company raise confidence by one level (max High).
5. **Caveats, always shown.** Job posts may describe a planned or evaluated tool, not one already deployed. Skills lists are self-reported and can be stale. This is proxy evidence, not an installed-software inventory.
6. **Dates.** Never fabricate signals or fields; stamp every claim with its API date (posting date for jobs; run date for profile fetches).

## Output Format

```markdown
## Tech Adoption Signals — Snowflake — run 2026-12-15
| Account | Evidence tier | Confidence | Evidence | Source date |
|---|---|---|---|---|
| acme.com | Job Posting | High | "…build pipelines in Snowflake and dbt…" (Senior Data Engineer) | posted 2026-12-02 |
| globex.com | Employee Skill — count 1–4 | Low | 2 current employees list Snowflake (`total_result_count`) | fetched 2026-12-15 |
```

```json
{
  "tool": "Snowflake",
  "run_date": "2026-12-15",
  "accounts": [
    {
      "company": "acme.com",
      "confidence": "High",
      "evidence": [
        {"tier": "Job Posting", "source_url": "", "quote": "", "date": "2026-12-02", "seniority_level": "", "total_applicants": null}
      ]
    }
  ],
  "caveat": "Proxy evidence from postings and self-reported skills; not a verified install base.",
  "credits_spent": 12
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid or missing API key — stop and ask the user to reconnect. |
| 403 | Out of credits — stop, return partial evidence, report spend. |
| 404 | Company, job, or profile gone — record "not found", continue. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once after a pause; then mark "temporarily unavailable". |
| Empty `job_functions` / null `apply_url` | Expected — rely on `job_description`. |
| `total_result_count` missing | Report employee count "unavailable"; do not buy more URLs. |
| No postings / no people | Report "no evidence found in window" — absence is not proof of non-use. |
| Null company lookup | Record "unresolved domain"; do not guess a company. |
