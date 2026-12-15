---
name: tech-adoption-signals
description: Finds honest, evidence-tiered proxies that a company uses a given tool or technology, using only job postings and employee profile skills. Use when asked "does X use <tool>", "which accounts run <technology>", "tech adoption signals", or "technographic-style prospecting" without a technographics database.
---

# Tech Adoption Signals

Infer likely tool adoption from what companies hire for and what their people list as skills, labeling every match with its evidence tier and confidence instead of claiming verified technographics.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `tools` | Yes | — | 1–3 tool or technology names (e.g. `Snowflake`, `dbt`). |
| `accounts` | One of | — | Company domains to check (account mode). |
| `market` | One of | — | `country` (+ optional `region`, `industries`) for discovery mode. |
| `max_accounts` | No | `10` | Cap for account mode. |
| `max_people` | No | `10` | Cap on person URLs returned and profiles enriched in discovery mode. |
| `window` | No | `past-month` | `when` value for `enrich_job_search`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any batch. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Resolve domain → profile and `search_id` (`enrich_profile="enrich"`). |
| `enrich_job_search` | 2 per request (single page in MCP) | Postings mentioning the tool via `keyword`. |
| `enrich_job_profile` | 2 | Read a posting's description to confirm the tool is named. |
| `enrich_person_search` | 3 per URL returned | People listing the tool in `skills` or `current_job_description`. **Returns URLs only in MCP.** |
| `enrich_person_profile` | 1 base (+1 with `use_cache="if-recent"`) | Confirm the person's current employer and skill list. |

**Account mode:** lookup 3 (enriched) + job search 2 + up to 2 job profiles 4 ≈ **9 credits per account per tool**.
**Discovery mode:** `page_size="10"` person search 30 + 10 profiles 10–20 ≈ **40–50 credits per tool**.

Guardrails:
- Call `enrich_credit_balance` first; quote the estimate and confirm any batch over 20 credits.
- `enrich_company_lookup` charges on null — dedupe domains; never retry a null.
- `enrich_job_search` returns one page; label results "first page only" when full.
- `enrich_person_search` returns URLs only: always set `page_size` to `max_people` and enrich only the URLs you need.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote estimate per mode; confirm if > 20 credits.
2. **Account mode — job evidence.**
   1. `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → `search_id`, `url`.
   2. `enrich_job_search(search_id=<id>, keyword=<tool>, when=<window>)`.
   3. For up to 2 postings, `enrich_job_profile(url=<job url>)` and scan the description for the exact tool name (case-insensitive, whole word). Capture a ≤ 20-word quote around the match.
   4. A posting whose title matched but description does not name the tool is tagged `Job Posting — title only`.
3. **Discovery mode — employee evidence.**
   1. `enrich_person_search(country=<country>, skills=<tool>, page_size="<max_people>")`. Optionally a second query with `current_job_description=<tool>` instead of `skills`.
   2. `enrich_person_profile(profile_url=<url>, skills="include")` for each URL. Keep the current experience (no `ends_at`) and confirm the tool appears in `skills` or the current role description.
   3. Group confirmed people by current company. Discard people whose tool mention is only in a past role.
4. **Tag evidence tier and confidence:**
   | Tier | Rule | Confidence |
   |---|---|---|
   | `Job Posting` | Tool named in a description fetched in this run, posted inside the window | High |
   | `Job Posting — title only` | Keyword matched, description not confirmed | Medium |
   | `Employee Skill` — current role | Tool in the current role description | Medium |
   | `Employee Skill` — skills list | Tool in `skills` only | Low |
   Two or more independent sources for one company raise confidence by one level (max High).
5. **Caveats, always shown.** Job posts may describe a planned or evaluated tool, not one already deployed. Skills lists are self-reported and can be stale. This is proxy evidence, not an installed-software inventory.
6. **Dates.** Never fabricate signals or fields; stamp every claim with its API date (posting date for jobs; run date for profile fetches).

## Output Format

```markdown
## Tech Adoption Signals — Snowflake — run 2026-12-15
| Account | Evidence tier | Confidence | Evidence | Source date |
|---|---|---|---|---|
| acme.com | Job Posting | High | "…build pipelines in Snowflake and dbt…" (Senior Data Engineer) | posted 2026-12-02 |
| globex.com | Employee Skill — skills list | Low | 2 current employees list Snowflake | fetched 2026-12-15 |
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
        {"tier": "Job Posting", "source_url": "", "quote": "", "date": "2026-12-02"}
      ]
    }
  ],
  "caveat": "Proxy evidence from postings and self-reported skills; not a verified install base.",
  "credits_spent": 9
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
| No postings / no people | Report "no evidence found in window" — absence is not proof of non-use. |
| Null company lookup | Record "unresolved domain"; do not guess a company. |
