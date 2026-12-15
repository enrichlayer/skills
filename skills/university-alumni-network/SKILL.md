---
name: university-alumni-network
description: Profile a university and find its alumni by degree, field, current role, and location using Enrich Layer school and person search. Use for "find Stanford alumni working as product managers in NYC", "alumni recruiting list", or "school network warm intros".
---

# University Alumni Network

Inspect a school and build a targeted, dated list of its alumni filtered by education and current role.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `school` | Yes | — | School profile URL (preferred) or school name. |
| `degree` | No | — | Matched via `education_degree_name` (e.g. `MBA`). |
| `field_of_study` | No | — | Matched via `education_field_of_study`. |
| `current_role_title` | No | — | Title keyword(s) for current role. |
| `country` | No | — | ISO 3166-1 alpha-2, e.g. `US`. |
| `city` | No | — | City name. |
| `max_results` | No | `10` | Passed as `page_size` (1–100). |
| `top_n_to_enrich` | No | `0` | Number of returned URLs to enrich with `enrich_person_profile`. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_school_profile` | 1 base (`use_cache="if-recent"` +1; `live_fetch="force"` +9 — not used here) | School overview and canonical URL. Verified reliable live; returns `updates`, `similar_companies`, and `affiliated_companies`. `founded_year` may be `null` — report `"not on file"`. |
| `enrich_person_search` | 3 per URL returned | Alumni search. **Returns profile URLs + `total_result_count` only in MCP** (`results[].profile` is `null`); `total_result_count` is the full alumni count for the filters. |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 under `if-recent`) | Mandatory follow-up for every alumnus you need names/titles for — budget +1 each. |

Budget example: school (1) + 25 alumni URLs (75) + 5 × `enrich_person_profile(..., use_cache="if-present")` (5) = **~81 credits**.

Guardrails:
- Run `enrich_credit_balance` first; confirm with the user if the estimate exceeds 20 credits.
- `enrich_person_search` gives URLs only — names, titles, and companies require `enrich_person_profile`. Keep `top_n_to_enrich` small.
- The deprecated student-listing endpoint is never used; alumni discovery is done exclusively through `enrich_person_search`.
- One page per search call; to get more, use the returned `next_token` only with user approval (another 3 credits per URL).

## Workflow

1. **Pre-flight.** `enrich_credit_balance`. Estimate = 1 + 3 × `max_results` + `top_n_to_enrich` (×2 if cache is `if-recent`). Confirm if > 20.
2. **School profile.** `enrich_school_profile(url=...)`. Capture name, location, size, `founded_year` (or `"not on file"` when `null`), the canonical profile URL, and optionally `affiliated_companies` / `similar_companies` / recent `updates` as context. If only a name was given, ask the user for the school profile URL, or proceed with `education_school_name` only and say matching is by name text.
3. **Alumni search.** `enrich_person_search(education_school_profile_url=<url>` — or `education_school_name=<name>` — `, education_degree_name=..., education_field_of_study=..., current_role_title=..., country=..., city=..., page_size="<max_results>")`. Text fields accept boolean expressions (e.g. `current_role_title="(product manager OR product lead) AND NOT intern"`); use uppercase `AND`/`OR`/`NOT` and parentheses.
4. **Select.** Present returned URLs. Report `total_result_count` as the full alumni count. If `top_n_to_enrich > 0`, enrich the first N (or user-picked) with `enrich_person_profile(profile_url=..., use_cache="if-present")` (+1 each).
5. **Verify match.** For enriched rows, confirm the education list actually contains the school; mark `VERIFIED` or `UNCONFIRMED`. Extract graduation year, degree, current title, company, location.
6. **Rank (enriched rows).** Score 0–100: role match 40, location match 20, degree/field match 20, recency of current role (started within 24 months) 20.
7. **Report.** Stamp each row with retrieval date. Never fabricate signals or fields; unenriched rows show URL only.

## Output Format

```markdown
## Alumni — Example University, MBA, product roles, US (retrieved 2026-12-15 UTC)
| # | Profile | Current title | Company | Location | Grad | Match | Score |
|---|---|---|---|---|---|---|---|
| 1 | linkedin.com/in/jdoe | Senior PM | Example Co | New York | 2019 | VERIFIED | 90 |
| 2 | linkedin.com/in/asmith | — (not enriched) | — | — | — | — | — |
```

```json
{
  "school": {"name": "Example University", "url": "https://www.linkedin.com/school/example"},
  "filters": {"education_degree_name": "MBA", "current_role_title": "product manager", "country": "US"},
  "retrieved_at": "2026-12-15",
  "alumni": [{"profile_url": "...", "enriched": true, "title": "Senior PM", "company": "Example Co", "grad_year": 2019, "match": "VERIFIED", "score": 90}],
  "next_token": null,
  "credits_used_estimate": 36
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — reconnect. |
| 403 | Out of credits — stop and show balance. |
| 404 | School URL not found — ask for a corrected URL or fall back to `education_school_name`. |
| 429 | Back off and retry up to 3 times. |
| 503 | Retry once; mark profile `retry_later`. |
| Empty/null | No alumni returned → suggest loosening filters (drop city, broaden title). Never pad results. |
| Pending `enrich_work_email` | Not used by this skill. |
