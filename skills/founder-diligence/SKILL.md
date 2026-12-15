---
name: founder-diligence
description: Run founder and team diligence on a startup from its domain — company funding/exit history, founder backgrounds (education, prior roles, GitHub ID), and verification of claimed prior exits using Enrich Layer. Use when asked to "diligence the founders of", "check the team behind", or "verify this founder's exit".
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
| `enrich_company_profile` (prior employers) | `acquisitions="include"`, `exit_data="include"` | 3 each |

**Estimate (4 founders, 2 prior employers each):** 2 + 5 + 38 (founder list: `10 + 4×7`) + 8 + 24 = **~77 credits**. Check `enrich_credit_balance` first and confirm before running (> 20 credits). `enrich_employee_list` is a single page in MCP — if a known founder is missing, ask the user for their profile URL rather than paginating.

## Workflow

1. Normalize the domain; pre-flight `enrich_credit_balance`; quote and confirm.
2. `enrich_company_lookup(company_domain=...)`. Null → stop and report (2 credits spent).
3. `enrich_company_profile(url=..., funding_data="include", exit_data="include", acquisitions="include", extra="include")`. Record `founded_year`, `funding_data[]` (round type, date, amount, investors), `acquisitions.acquired_by[]`, `extra.ipo_status`.
4. `enrich_employee_list(url=..., boolean_role_search="(Founder OR Co-Founder OR CEO)", enrich_profiles="enrich", employment_status="current", page_size="10")`. Keep up to the founder cap.
5. For each founder: `enrich_person_profile(profile_url=..., extra="include")`. Extract `education[]` (school, degree, years), `experiences[]` (company, title, start/end, `company_linkedin_profile_url`), and `extra.github_profile_id` if present.
6. Pick prior employers where the founder held a Founder/C-level/VP title or that the user's claims mention. For each: `enrich_company_profile(url=<company_linkedin_profile_url>, acquisitions="include", exit_data="include")`.
7. **Exit verification:** a claimed exit is `verified` only if the prior employer shows `acquisitions.acquired_by[]` or an IPO/exit record dated after the founder's start date there; `unverified` if data is absent; `contradicted` if the profile shows the company still independent with no exit record. Never upgrade unverified to verified.
8. **Founder-market fit rubric (0–3 each, show evidence):** domain experience (years in same industry), prior founding experience, prior exit (verified only), technical depth (engineering roles or GitHub ID present), tenure stability (avg role ≥ 2 years). Total /15.
9. Flag gaps: tenure overlaps, unexplained gaps > 12 months, title inflation (Founder title at a company with no profile).

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

- Company snapshot table: `Founded | Employees | Total raised | Last round (date) | Exit/IPO status | As of`.
- Founder table: `Founder | Title | Education | Prior roles (top 3) | GitHub ID | Fit score /15`.
- Exit verification table: `Founder | Claim | Prior company | Evidence | Status (verified/unverified/contradicted) | As of`.
- Red flags & open questions (bullets).
- JSON:

```json
{"as_of": "YYYY-MM-DD", "company": {"name": "", "url": "", "founded_year": 0, "total_raised_usd": 0, "rounds": []}, "founders": [{"name": "", "profile_url": "", "education": [], "prior_roles": [], "github_profile_id": null, "fit_score": {"domain": 0, "founding": 0, "exit": 0, "technical": 0, "tenure": 0, "total": 0}, "exits": [{"company": "", "status": "verified|unverified|contradicted", "evidence": ""}]}]}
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
| Missing `extra.github_profile_id` | Report "not listed" — never infer a GitHub handle. |
