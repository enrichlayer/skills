---
name: exec-slate
description: Build a ranked executive candidate slate and verify each candidate's prior operating scale by measuring headcount growth at their past companies during their tenure. Use when asked for "exec search", "VP/C-level candidates", "leadership slate", or "who has scaled a team from X to Y".
---

# Exec Slate

Produce a ranked leadership slate where each candidate's claimed scale is checked against Enrich Layer headcount data at their start and end dates.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `leadership_brief` | Yes | — | Title (e.g. VP Engineering), stage, scope |
| `country` | Yes | — | ISO alpha-2 for `enrich_person_search` |
| `city` / `region` | No | none | Location filter |
| `industry_hint` | No | none | Used in `industries` filter |
| `slate_size` | No | `8` | Used as both search `page_size` and the number of profiles enriched — every URL paid for is opened |
| `verify_roles_per_candidate` | No | `2` | Most recent past exec roles to verify |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_search` | 3 per URL returned | Discovery — **URLs only in MCP** (`results[].profile` is `null`); every candidate needs a follow-up `enrich_person_profile(..., use_cache="if-present")` (+1 each) |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 more under `if-recent`) | Career history |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Resolve past employer when no company URL on the experience |
| `enrich_company_profile` | 1 base, `funding_data="include"` +1 | Funding stage context |
| `enrich_employee_count` | always `use_cache="if-present"` + `coy_name_match="exclude"`; each `at_date` snapshot costs 2 (Growth+) or 6 (other plans) | Headcount at start vs end (`at_date`). Omitting `use_cache` returns HTTP 400 on accounts defaulting to `if-recent`. |
| `enrich_company_id_lookup` | 0 | Resolve numeric company IDs if present |

Estimate (defaults, `slate_size=8`, 2 roles each): search 8 × 3 = 24 + enrich 8 × 1 = 8 + per verified role (company profile 2 + 2 `at_date` counts = 4 on Growth+ / 12 on other plans → 6 / 14) × 16 = 96 / 224 → **~128 credits on Growth+, ~256 on other plans** (+2 per lookup when needed). Confirm with the user before running (> 20 credits).

Guards: prefer `experiences[].company_linkedin_profile_url` over `enrich_company_lookup` to avoid charge-on-null; dedupe companies across candidates so each is profiled and counted once per date.

## Workflow

1. Parse the brief into an unquoted grouped `current_role_title` boolean (e.g. `(VP AND Engineering) OR (Vice AND President AND Engineering) OR CTO`) — never wrap multi-word phrases in quotes (quoted phrases silently undercount live), `past_role_title` boolean for prior exec roles, `industries`, location.
2. `enrich_credit_balance`; quote estimate; confirm.
3. `enrich_person_search(country=<country>, current_role_title=<boolean>, past_role_title=<boolean>, region=<region>, city=<city>, industries=<industries>, page_size="<slate_size>")` (omit filters that were not provided). Report `total_result_count`.
4. Enrich every returned URL: `enrich_person_profile(profile_url=..., use_cache="if-present")` — required because search results carry no profile data.
5. For each candidate select up to `verify_roles_per_candidate` past leadership experiences (title contains Head/Director/VP/Chief/C?O) with known `starts_at`. A future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) is a placeholder: clamp it to today, treat the role as current, and label it `"approx (year-only)"`.
6. Resolve company: use `company_linkedin_profile_url` if present; else `enrich_company_lookup(company_name=..., company_domain=...)` only when a domain is known.
7. `enrich_company_profile(url=..., funding_data="include", use_cache="if-present")` once per unique company. If you need to confirm who currently holds a role there, use `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="current", boolean_role_search=..., enrich_profiles="enrich", page_size="5")` and keep only people whose `experiences[]` `company_linkedin_profile_url` matches the target URL with `ends_at == null` (budget `10 + 7` per employee).
8. Headcount: `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=<starts_at formatted YYYY-MM-01>)` and `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=<clamped ends_at or today>)` — the same cache policy for both snapshots; never mix policies within one growth calculation. Growth % = (end − start) / max(start,1) × 100. If counts unavailable, mark `unverified`.
9. **Score (0–100)**: title match 25; verified growth during tenure 35 (≥200% → 35, 100–199% → 25, 25–99% → 15, <25% → 5, unverified → 0); peak company scale — the company-wide headcount (`enrich_employee_count`) at the end of the role, not the candidate's own team size (≥500 → 15, 100–499 → 10, else 5); funding stage relevance 15 (stage from `funding_data` matching brief); tenure ≥ 24 months 10.
10. Rank; flag any title/claim not backed by data as `unverified`.

Never fabricate signals or fields; stamp every claim with its API date (`api_date`) and the `at_date` used.

## Output Format

| Rank | Candidate | Current Role | Verified Role | Tenure | Headcount Start → End | Growth % | Funding Context | Score | API Date |
|---|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"rank":1,"name":"","profile_url":"","score":0,"verified_roles":[{"company":"","company_url":"","title":"","starts_at":"YYYY-MM-DD","ends_at":"YYYY-MM-DD|null","headcount_start":0,"headcount_end":0,"growth_pct":0,"status":"verified|unverified"}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: bad API key — stop, ask user to reconnect.
- **403**: out of credits/plan limit — show balance, reduce `slate_size`.
- **404**: profile/company missing — mark role `unverified`, continue.
- **429**: exponential back-off (2s/4s/8s), smaller iterations.
- **503**: retry once after 10s, else return partial slate labelled partial.
- **Null company lookup**: credit spent; record `unresolved`, do not retry with guessed names.
- **Empty search**: widen title boolean or drop city with user approval.
