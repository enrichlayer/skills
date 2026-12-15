---
name: founder-diligence
description: Run founder and team diligence on a startup from its domain — company funding history, founder backgrounds (verified career progression, prior company scale, education, recent activity), and verification of claimed prior exits using Enrich Layer. Use when asked to "diligence the founders of", "check the team behind", or "verify this founder's exit".
---

# Founder Diligence

Build a dated, evidence-only diligence memo on a startup's founders and their verifiable track record.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Startup domain or company URL | Yes | — | Domain resolved via `enrich_company_lookup` |
| Founder cap | No | 4 | Max founders/CEO profiles to deepen |
| Prior-employer checks | No | 2 per founder | Prior companies checked for acquisitions/exits |
| Claims to verify | No | none | e.g. "sold previous company to Globex" |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrich_credit_balance` | — | 0 |
| `enrich_company_lookup` | `company_domain` | 2 (charged on null match) |
| `enrich_company_profile` (target) | `funding_data`, `exit_data`, `acquisitions`, `extra` = `"include"` | 5 |
| `enrich_employee_list` | `boolean_role_search="(Founder OR Co-Founder OR CEO)"`, `enrich_profiles="enrich"`, `employment_status="current"`, `page_size` ≤ 10 | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) = `10 + 7N` |
| `enrich_person_profile` | `profile_url`, `extra="include"` | 2 each (+1 with `use_cache="if-recent"`) |
| `enrich_company_profile` (prior employers) | `acquisitions="include"`, `exit_data="include"` (base profile supplies `company_size` for prior-company scale) | 3 each |

**Estimate (4 founders, 2 prior employers each):** 2 + 5 + 38 (founder list: `10 + 4×7`) + 8 + 24 = **~77 credits**. Check `enrich_credit_balance` first and confirm before running (> 20 credits). `enrich_employee_list` is a single page in MCP — if a known founder is missing, ask the user for their profile URL rather than paginating.

## Workflow

1. Normalize the domain; pre-flight `enrich_credit_balance`; quote and confirm.
2. `enrich_company_lookup(company_domain=...)`. Null → stop and report (2 credits spent).
3. `enrich_company_profile(url=..., funding_data="include", exit_data="include", acquisitions="include", extra="include")`. Record `founded_year`, total funding (`extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"`), `funding_data[]` (round type, date, amount, investors), `acquisitions.acquired_by` (a single object or `null` — never a list), `extra.ipo_status`.
4. `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search="(Founder OR Co-Founder OR CEO)", enrich_profiles="enrich", employment_status="current", page_size="10")`. Keep only profiles whose `experiences[]` include the target `company_linkedin_profile_url` with `ends_at == null`, up to the founder cap.
5. For each founder: `enrich_person_profile(profile_url=..., extra="include")`. Extract `headline`, `education[]` (school, degree, years), `experiences[]` (company, title, start/end, `company_linkedin_profile_url`), and `activities[]` (recent posts). Never quote `summary` verbatim (junk/placeholder text has been observed live). `github_profile_id`, `accomplishment_publications[]`, `accomplishment_patents[]`, `certifications[]`, `recommendations[]`, and `articles[]` are usually empty/null — show them as "not on file" and never score on them. Year-only `ends_at` may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)" before computing tenure.
6. Pick prior employers where the founder held a Founder/C-level/VP title or that the user's claims mention. For each: `enrich_company_profile(url=<company_linkedin_profile_url>, acquisitions="include", exit_data="include")`; record `company_size` for prior-company scale.
7. **Exit verification:** a claimed exit is `verified` only if the prior employer shows a non-null `acquisitions.acquired_by` object or an IPO/exit record dated after the founder's start date there; `unverified` if data is absent (`exit_data` and acquisition fields are sparse live, so absence is "not on file", not evidence of no exit); `contradicted` if the profile shows the company still independent with no exit record. Never upgrade unverified to verified. Exit status is reported, not scored.
8. **Founder-market fit rubric (show evidence):** verified career progression in `experiences[]` — rising seniority and avg role ≥ 2 years (0–3), domain experience — years in the same industry (0–3), prior founding experience (0–3), prior company scale — largest prior employer `company_size` (0–3), recent `activities[]` relevant to the market (0–2), company funding traction from `extra.total_funding_amount` / `funding_data[]` (0–1). Total /15. GitHub ID, publications, patents, and `exit_data` carry no weight.
9. Flag gaps: tenure overlaps, unexplained gaps > 12 months, title inflation (Founder title at a company with no profile).

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

- Company snapshot table: `Founded | Employees | Total raised | Last round (date) | Exit/IPO status | As of`.
- Founder table: `Founder | Title | Education | Prior roles (top 3) | Largest prior company | Recent activity | Fit score /15` (optional fields such as GitHub ID shown as "not on file" when null).
- Exit verification table: `Founder | Claim | Prior company | Evidence | Status (verified/unverified/contradicted) | As of`.
- Red flags & open questions (bullets).
- JSON:

```json
{"as_of": "YYYY-MM-DD", "company": {"name": "", "url": "", "founded_year": 0, "total_raised_usd": null, "total_raised_source": "extra.total_funding_amount | partial (N undisclosed rounds)", "rounds": []}, "founders": [{"name": "", "profile_url": "", "education": [], "prior_roles": [], "github_profile_id": "not on file", "fit_score": {"progression": 0, "domain": 0, "founding": 0, "prior_company_scale": 0, "activities": 0, "funding_traction": 0, "total": 0}, "exits": [{"company": "", "status": "verified|unverified|contradicted", "evidence": ""}]}]}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits — stop, report balance and partial memo. |
| 404 | Person/company not found — mark "not found", continue. |
| 429 | Back off 2s/4s/8s, then return partial results. |
| 503 | Retry once; mark section "upstream unavailable". |
| No founders returned | Say so; ask for founder profile URLs instead of guessing names. |
| Missing `extra.github_profile_id` / publications / patents / `exit_data` | Report "not on file" — never infer a handle or score on absence. |
| Profile fails company-URL post-filter | Drop it (same-name/subsidiary noise). |
