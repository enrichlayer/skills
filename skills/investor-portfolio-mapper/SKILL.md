---
name: investor-portfolio-mapper
description: Profile a VC or PE firm — investment and exit counts, funds raised, notable exits, and the partner team's backgrounds — using Enrich Layer company and person data. Use when asked to "diligence this VC", "map <firm>'s portfolio and partners", "who are the partners at", or "which investor should we pitch".
---

# Investor Portfolio Mapper

Build a dated investor dossier: firm activity metrics, exits, and a partner roster with relevant backgrounds, so founders and LPs can judge fit.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Firm domain or company URL | Yes | — | 1–3 firms |
| Partner filter | No | `(Partner OR Principal OR "Managing Director" OR Investor)` | `boolean_role_search` |
| Roster size | No | 10 | `page_size` (max 10 with `enrich_profiles="enrich"`) |
| Deep partner profiles | No | 4 | `enrich_person_profile` calls |
| Founder's sector/stage | No | none | Used for the fit section |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost per firm |
|---|---|---|
| `enrich_credit_balance` | — | 0 (once) |
| `enrich_company_lookup` | `company_domain` | 2 (charged on null) — skip if URL given |
| `enrich_company_profile` | `exit_data="include"`, `extra="include"` | 3 |
| `enrich_employee_list` | `boolean_role_search`, `enrich_profiles="enrich"`, `employment_status="current"`, `page_size` ≤ 10 | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles` (`+1`/employee) → ≤ `10 + 10×7` = 80 |
| `enrich_person_profile` | `profile_url` | 1 each (+1 with `use_cache="if-recent"`) |

**Estimate:** ≤ 89 credits per firm (2 + 3 + 80 + 4). Check `enrich_credit_balance`, quote, confirm (> 20 credits). The roster is a single page in MCP — say so if the firm is large.

## Workflow

1. Normalize input; pre-flight `enrich_credit_balance`; quote; confirm.
2. Resolve with `enrich_company_lookup(company_domain=...)` if no URL.
3. `enrich_company_profile(url=..., exit_data="include", extra="include")`. Extract `exit_data[]` (company name, URL), `extra.number_of_investments`, `extra.number_of_lead_investments`, `extra.number_of_exits`, `extra.total_fund_raised`, plus `industry`, `hq`, `company_size`.
4. Derived metrics (only when both inputs exist): lead ratio = lead investments / investments; exit ratio = exits / investments. Otherwise "—".
5. Roster: `enrich_employee_list(url=..., boolean_role_search=<filter>, employment_status="current", enrich_profiles="enrich", page_size="10")`. Boolean rules: uppercase operators, quoted multi-word titles.
6. Partner depth: for the top N by seniority (Managing Partner/General Partner > Partner > Principal > others), `enrich_person_profile(profile_url=...)` if the enriched list profile lacks `experiences[]` or `education[]`.
7. Per partner, classify background from `experiences[]`: **Operator** (held VP/C-level/Founder roles at non-investment companies), **Founder** (Founder/Co-Founder title), **Career investor** (mostly investment firms), **Banker/Consultant**. Note domain focus from industries of prior companies. Tenure at firm from start date.
8. Fit section (if founder sector/stage provided): match partners whose prior company industries or titles overlap the sector; list exits from `exit_data[]` in that sector. Label as "inferred from profile data".

Never fabricate signals or fields; stamp every claim with its API date. Do not list portfolio companies beyond `exit_data[]` — the profile does not expose a full portfolio.

## Output Format

Firm table: `Firm | Investments | Lead investments | Lead ratio | Exits | Exit ratio | Total fund raised | As of`.

Exits table: `Company | Profile URL`.

Partner table: `Partner | Title | Tenure at firm | Background | Prior companies (top 3) | Education | As of`.

JSON:

```json
{"as_of": "YYYY-MM-DD", "firms": [{"name": "", "url": "", "number_of_investments": null, "number_of_lead_investments": null, "number_of_exits": null, "total_fund_raised": null, "lead_ratio": null, "exit_ratio": null, "exits": [{"name": "", "url": ""}], "partners": [{"name": "", "title": "", "profile_url": "", "tenure_years": null, "background": "operator|founder|career_investor|banker_consultant", "prior_companies": [], "education": []}], "fit": []}]}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits — stop; return the dossier so far. |
| 404 | Firm/person not found — note and continue. |
| 429 | Back off 2s/4s/8s. |
| 503 | Retry once; mark the section unavailable. |
| Missing `extra` metrics | Show "—" (unknown), never zero or an estimate. |
| Empty roster | Suggest a broader filter (e.g. add `Associate OR Venture`) instead of guessing names. |
