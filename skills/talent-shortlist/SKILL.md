---
name: talent-shortlist
description: Turn a job description or role brief into a ranked, proof-of-work candidate shortlist using Enrich Layer person search and profile enrichment. Use when asked to "source candidates for", "build a shortlist", "find engineers/designers/PMs who", or "who should we reach out to for this role".
---

# Talent Shortlist

Convert a role brief into a capped, credit-budgeted shortlist of candidates ranked by verifiable proof of work, with a CSV tracker and opt-in outreach.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role_brief` | Yes | — | Job description, role title, or free-text brief |
| `country` | Yes | — | ISO 3166-1 alpha-2 (e.g. `US`, `DE`); required by `enrich_person_search` |
| `city` / `region` | No | none | Narrows location |
| `must_have_skills` | No | parsed from brief | Up to 5 skills used in `skills` filter |
| `target_companies` | No | none | Used as `past_company_name` / `current_company_name` boolean |
| `school_filter` | No | none | `education_school_name` or `education_field_of_study` |
| `search_cap` | No | `20` | Max URLs requested from search (`page_size`) |
| `profile_cap` | No | `10` | Max profiles enriched |
| `contact_opt_in` | No | `none` | `none` / `work` / `work+personal` |
| `drafts_opt_in` | No | `false` | Generate outreach drafts |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any multi-call batch |
| `enrich_person_search` | 3 per URL returned | Candidate discovery — **returns URLs only in MCP** |
| `enrich_person_profile` | 1 base, `extra="include"` +1, `skills="include"` +0, `use_cache="if-recent"` +1 | Proof-of-work enrichment |
| `enrich_work_email` | 3 (refunded if not found) | Opt-in only; may be **pending/async** when uncached (webhook via `callback_url`) |
| `enrich_personal_email` | 1 per email returned (`email_validation="precise"` +1 per email) | Opt-in only (`work+personal`) |
| `enrich_disposable_email` | 0 | Filter disposable/free addresses before outreach |

Estimate (defaults): search 20 × 3 = 60, enrich 10 × 2 = 20 (+10 if `if-recent`) → **~80–90 credits**. Work email opt-in adds up to 10 × 3 = 30.

Rules:
- Call `enrich_credit_balance` first; abort if balance < estimate.
- Quote the estimate and get explicit user confirmation for any batch > 20 credits.
- `enrich_person_search` returns profile URLs only; never rank on search output alone — enrich the capped subset.
- Do not request contact data unless `contact_opt_in` is set. Never call `enrich_personal_contact` in this skill.

## Workflow

1. **Parse the brief** into: `current_role_title` (boolean OR of title variants, e.g. `"Staff Engineer" OR "Senior Software Engineer"`), `skills` (top must-haves), seniority, location, and optional company/school constraints. Show the parsed filters to the user.
2. **Pre-flight**: `enrich_credit_balance`; compute estimate; confirm if > 20 credits.
3. **Search**: `enrich_person_search` with `country`, `current_role_title`, optional `city`, `region`, `skills`, `past_company_name`, `current_company_name`, `education_school_name`, `education_field_of_study`, `page_size=search_cap`. Boolean rules: quote multi-word phrases, use uppercase `OR`/`AND`/`NOT`, keep each field under ~5 terms. If 0 results, drop the narrowest filter (school → skills → city) one at a time and re-run with user approval.
4. **Cap**: take the first `profile_cap` URLs (dedupe).
5. **Enrich**: for each URL, `enrich_person_profile(profile_url=..., extra="include", skills="include")`. Record the response date as `api_date` (today, ISO `YYYY-MM-DD`).
6. **Score (0–100)** each candidate using only returned fields:
   - Role match (0–25): current `experiences[0].title` vs brief title/seniority.
   - Skills overlap (0–20): `skills` ∩ `must_have_skills`, 4 pts each.
   - Proof of work (0–35): `accomplishment_publications` (5 each, max 10), `accomplishment_patents` (5 each, max 10), `accomplishment_projects` (3 each, max 9), `extra.github_profile_id` present (6).
   - Credentials (0–10): relevant `certifications` (5 each, max 10).
   - Tenure fit (0–10): months in current role = (today − `starts_at`) in months; 18–48 months → 10, 12–17 or 49–72 → 5, else 0.
7. **Rank** descending; ties broken by proof-of-work subscore.
8. **Opt-in contact** (only if requested, top N confirmed by user): `enrich_work_email(profile_url=...)`; if pending, mark `email_status="pending"` and do not retry in a tight batch. If `work+personal`, `enrich_personal_email(profile_url=..., email_validation="precise", page_size="1")` (2 credits per email returned). Run `enrich_disposable_email` on every address and drop disposable ones.
9. **Opt-in drafts**: 3–4 sentence messages citing one concrete, returned proof item (e.g. a patent title). No invented achievements.

Never fabricate signals or fields; if a field is absent, record `null`. Stamp every claim with its `api_date`.

## Output Format

Markdown table:

| Rank | Name | Current Title @ Company | Score | Proof of Work | Skills Match | Profile URL | API Date |
|---|---|---|---|---|---|---|---|

CSV tracker columns:
`rank,name,profile_url,current_title,current_company,score,role_match,skills_match,proof_of_work,credentials,tenure_fit,github_profile_id,publications,patents,projects,work_email,email_status,api_date,stage`

JSON per candidate:
```json
{"rank":1,"name":"","profile_url":"","score":0,"subscores":{"role":0,"skills":0,"proof":0,"credentials":0,"tenure":0},"evidence":[{"field":"accomplishment_patents","value":""}],"work_email":null,"email_status":"not_requested","api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid/missing API key — stop and ask the user to reconnect the MCP server.
- **403**: insufficient credits or plan — report balance from `enrich_credit_balance`, reduce caps.
- **404**: profile not found — skip candidate, log URL as `not_found`.
- **429**: rate limited — back off (2s, 4s, 8s), then continue the batch in smaller iterations.
- **503**: upstream unavailable — retry once after 10s; otherwise return partial results labelled as partial.
- **Empty search**: relax filters stepwise with user approval; never pad with invented candidates.
- **Pending `enrich_work_email`**: report as `pending`; suggest re-checking later or supplying a `callback_url`.
