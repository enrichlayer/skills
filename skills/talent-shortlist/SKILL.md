---
name: talent-shortlist
description: Turn a job description or role brief into a ranked, experience-verified candidate shortlist using Enrich Layer person search and profile enrichment, with optional school/alumni sourcing and an Advisory / Fractional preset for ex-operators from a feeder company. Use when asked to "source candidates for", "build a shortlist", "find engineers/designers/PMs who", "who should we reach out to for this role", "alumni from university X", or "fractional CFO / advisor from feeder company".
---

# Talent Shortlist

Convert a role brief into a capped, credit-budgeted shortlist of candidates ranked by verified career progression, tenure, and skills, with a CSV tracker and opt-in outreach. The same chain covers alumni sourcing (school filters) and the Advisory / Fractional preset (ex-operators of a feeder company who now hold active advisory or board roles).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role_brief` | Yes | — | Job description, role title, or free-text brief |
| `country` | Yes | — | ISO 3166-1 alpha-2 (e.g. `US`, `DE`); required by `enrich_person_search` |
| `city` / `region` | No | none | Narrows location |
| `must_have_skills` | No | parsed from brief | Up to 5 skills used in `skills` filter |
| `target_companies` | No | none | Used as `past_company_name` / `current_company_name` boolean |
| `school_filter` | No | none | `education_school_name` or `education_field_of_study` |
| `education_school_profile_url` | No | none | LinkedIn school URL for exact alumni matching (preferred over `education_school_name`) |
| `education_degree_name` | No | none | e.g. `MBA`, `(Master OR MSc)` |
| `school_context` | No | `false` | Opt-in `enrich_school_profile` for school name/size context (1 credit) |
| `past_company_profile_url` | No | none | Feeder company LinkedIn URL (required by the Advisory / Fractional preset; resolve a domain with `enrich_company_lookup`) |
| `past_role_title` | No | none | Boolean on prior titles; the Advisory / Fractional preset defaults it to `VP OR Chief OR Head OR Director` |
| `preset` | No | `none` | `none` / `advisory` (Advisory / Fractional Preset below) |
| `shortlist_size` | No | `10` | Used as both search `page_size` and the number of profiles enriched — every URL paid for is opened |
| `contact_opt_in` | No | `none` | `none` / `work` / `work+personal` |
| `drafts_opt_in` | No | `false` | Generate outreach drafts |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any multi-call batch |
| `enrich_person_search` | 3 per URL returned | Candidate discovery — **returns URLs only in MCP** (`results[].profile` is `null`) |
| `enrich_person_profile` | 1 with `use_cache="if-present"`, `skills="include"` +0 (+1 more under `if-recent`) | Mandatory follow-up for every shortlisted URL — search returns no profile data |
| `enrich_company_lookup` | 2 (charged even on null) | Only when a feeder company is given as a domain |
| `enrich_school_profile` | 1 | Opt-in `school_context=true` only |
| `enrich_work_email` | 3 deducted upfront on HTTP 202 (refunded if not found) | Opt-in only; **async-only** — delivered via `callback_url` or dashboard logs |
| `enrich_personal_email` | 1 per email returned (`email_validation="precise"` +1 per email) | Opt-in only (`work+personal`) |
| `enrich_disposable_email` | 0 | Filter disposable/free addresses before outreach |

Estimate (defaults, `shortlist_size=10`): search 10 × 3 = 30, enrich 10 × 1 = 10 → **~40 credits** (+10 if profiles must be refreshed under `if-recent`). Feeder domain lookup +2, `school_context` +1. Work email opt-in adds up to 10 × 3 = 30.

Rules:
- Call `enrich_credit_balance` first; abort if balance < estimate.
- Quote the estimate and get explicit user confirmation for any batch > 20 credits.
- `enrich_person_search` returns profile URLs only; never rank on search output alone — enrich the capped subset.
- Do not request contact data unless `contact_opt_in` is set. Never call `enrich_personal_contact` in this skill.

## Workflow

1. **Parse the brief** into: `current_role_title` (unquoted grouped boolean of title variants, e.g. `(staff AND engineer) OR (senior AND software AND engineer)`), `skills` (top must-haves), seniority, location, and optional company/school constraints. Show the parsed filters to the user.
2. **Pre-flight**: `enrich_credit_balance`; compute estimate; confirm if > 20 credits.
3. **Search**: `enrich_person_search(country=<country>, current_role_title=<boolean>, page_size="<shortlist_size>")` plus any provided optional filters: `city`, `region`, `skills`, `past_company_name`, `current_company_name`, `past_company_profile_url`, `past_role_title`, `education_school_profile_url` (or `education_school_name`), `education_degree_name`, `education_field_of_study`. Omit filters that were not provided. Boolean rules: never wrap multi-word phrases in quotes (quoted phrases silently undercount live — 24 vs 307); group words with `AND` inside parentheses, e.g. `(staff AND engineer) OR (principal AND engineer)`; use uppercase `OR`/`AND`/`NOT`; keep each field under ~5 terms. Report `total_result_count` as the full matching pool. If 0 results, drop the narrowest filter (school → skills → city) one at a time and re-run with user approval.
   - **School sourcing:** prefer `education_school_profile_url` for exact matching; with only a name, use `education_school_name` and say matching is by name text. Opt-in `school_context=true`: `enrich_school_profile(url=<school url>)` for name, location, and size context.
4. **Dedupe** the returned URLs (search `page_size` equals `shortlist_size`, so every URL paid for is enriched).
5. **Enrich**: for each URL, `enrich_person_profile(profile_url=..., skills="include", use_cache="if-present")` (1 each, budgeted explicitly). Record the response date as `api_date` (today, ISO `YYYY-MM-DD`). Determine the **current role** from `experiences[]` entries with `ends_at == null` (most recent `starts_at` first) — never assume `experiences[0]` is current. For school sourcing, confirm `education[]` contains the school (`VERIFIED`) or mark `UNCONFIRMED`. Record the response date as `api_date` (today, ISO `YYYY-MM-DD`).
6. **Score (0–100)** each candidate using only returned fields:
   - Role match (0–25): current role title (the `experiences[]` entry with `ends_at == null`) vs brief title/seniority.
   - Skills overlap (0–20): `skills` ∩ `must_have_skills`, 4 pts each.
   - Career progression (0–25): verified `experiences[]` show rising seniority (e.g. Engineer → Senior → Staff/Lead → Manager+) in the brief's function — 25 for two or more step-ups, 15 for one, 5 for flat but relevant.
   - Prior employer caliber (0–10): prior `experiences[]` employers match the brief's named target/feeder companies or industry — 10 for two or more, 5 for one.
   - Activities (0–10): relevant `activities[]` (posts, shares) and `accomplishment_projects` on topic — 2 each, max 10.
   - Tenure fit (0–10): months in current role = (today − `starts_at`) in months; 18–48 months → 10, 12–17 or 49–72 → 5, else 0. Clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"`.
   - **No weight, bonus only:** `accomplishment_publications`, `accomplishment_patents`, and `certifications` are consistently empty/null live. Show them as `"bonus"` when populated, otherwise `"not on file"` — never penalize their absence.
   - **Never quote the person `summary` verbatim** (it can contain junk/placeholder text); rely on `headline`, `experiences[]`, and `activities[]`.
7. **Rank** descending; ties broken by the career-progression subscore.

### Advisory / Fractional Preset (`preset=advisory`)

For "fractional CFO / advisor from feeder company" requests. Requires `past_company_profile_url` (the feeder; resolve a domain via `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")`).

- Search: `enrich_person_search(country=<country>, past_company_profile_url=<feeder url>, past_role_title="VP OR Chief OR Head OR Director", current_role_title="(Advisor OR Fractional OR Board) NOT (Financial OR Wealth OR Customer)", page_size="<shortlist_size>")` — override `past_role_title` only if the user supplies one (e.g. `CFO OR (Finance AND Director)`).
- After enrichment keep a candidate only if BOTH hold (normalize URLs: lowercase, strip protocol, `www.`, query, trailing slash):
  - (a) **Real prior operator:** an `experiences[]` entry at the feeder URL with `ends_at != null` whose title is VP / Chief / Head / Director level (or matches the supplied `past_role_title`).
  - (b) **Active advisory work:** at least one `experiences[]` entry with `ends_at == null` (clamp a future year-only `ends_at` to today, `approx (year-only)`) whose title contains Advisor, Fractional, or Board — excluding `Financial Advisor`, `Wealth Advisor`, and `Customer Advisor` titles.
- Report the count of concurrent active (`ends_at == null`) advisory/board roles: several → established fractional practice; one plus a full-time operating job → limited availability.
- Score with the standard rubric, replacing Tenure fit with Operator seniority at the feeder (10 for Chief/VP, 5 for Head/Director).
8. **Opt-in contact** (only if requested, top N confirmed by user): `enrich_work_email(profile_url=...)`; if pending, mark `email_status="pending (async)"` (3 credits already deducted, refunded if not found) and do not retry in a tight batch. If `work+personal`, `enrich_personal_email(profile_url=..., email_validation="precise", page_size="1")` (2 credits per email returned). Run `enrich_disposable_email` on every address and drop disposable ones.
9. **Opt-in drafts**: 3–4 sentence messages citing one concrete, returned item (e.g. a specific role step-up or an on-topic activity). No invented achievements.

Never fabricate signals or fields; if a field is absent, record `null`. Stamp every claim with its `api_date`.

## Output Format

Markdown table:

| Rank | Name | Current Title @ Company | Score | Evidence (progression / tenure) | Skills Match | Profile URL | API Date |
|---|---|---|---|---|---|---|---|

CSV tracker columns:
`rank,name,profile_url,current_title,current_company,score,role_match,skills_match,progression,employer_caliber,activities,tenure_fit,school_match,active_advisory_roles,bonus_not_on_file,work_email,email_status,api_date,stage`

JSON per candidate:
```json
{"rank":1,"name":"","profile_url":"","score":0,"subscores":{"role":0,"skills":0,"progression":0,"employer_caliber":0,"activities":0,"tenure":0},"evidence":[{"field":"experiences","value":""}],"school_match":"VERIFIED|UNCONFIRMED|n/a","active_advisory_roles":null,"bonus":{"publications":"not on file","patents":"not on file","certifications":"not on file"},"work_email":null,"email_status":"not_requested","api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid/missing API key — stop and ask the user to reconnect the MCP server.
- **403**: insufficient credits or plan — report balance from `enrich_credit_balance`, reduce caps.
- **404**: profile not found — skip candidate, log URL as `not_found`.
- **429**: rate limited — back off (2s, 4s, 8s), then continue the batch in smaller iterations.
- **503**: upstream unavailable — retry once after 10s; otherwise return partial results labelled as partial.
- **Advisory preset without a feeder**: ask for the feeder company URL or domain; do not search on `current_role_title` alone.
- **School given by name only**: search by `education_school_name` and label matches `UNCONFIRMED` until `education[]` confirms them.
- **Empty search**: relax filters stepwise with user approval; never pad with invented candidates.
- **Pending `enrich_work_email`**: report as `pending (async)` (3 credits deducted upfront, refunded if not found); suggest re-checking later or supplying a `callback_url`.
