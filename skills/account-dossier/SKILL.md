---
name: account-dossier
description: Builds a dated, single-account pre-deal brief covering firmographics, funding and M&A, headcount change, leadership, recent company updates, open roles, and a recommended buyer. Use for "account dossier", "account brief", "research this company before the deal", or "everything about <domain>".
---

# Account Dossier

Produce one comprehensive, source-dated brief on a target account so a seller can walk into a deal with verified context.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (preferred) or company name. |
| `buyer_titles` | No | `"VP" OR "Head of" OR Director` | Boolean query for the leadership slice / target buyer. |
| `headcount_lookback_months` | No | `12` | Compare today vs. this many months ago. |
| `job_keyword` | No | — | Narrows the open-roles section. |
| `include_contact` | No | `false` | Opt-in `enrich_work_email` for the chosen buyer. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null match) | Domain/name → company `url`. |
| `enrich_company_profile` | 1 base + 1 each for `categories`, `funding_data`, `exit_data`, `acquisitions`, `extra` (= 6); `use_cache="if-recent"` adds 1 | Full profile incl. `updates[]` and `search_id`. |
| `enrich_employee_count` | 1 now + `at_date` snapshot 2 (Growth+) or 6 (other plans) = 3 or 7 | Headcount now vs. `at_date`. |
| `enrich_employee_list` | 3/emp base + 10 base + 3/emp `boolean_role_search` + 1/emp `enrich_profiles` (single page; `page_size` ≤ 10 when enriched) | Leadership slice. |
| `enrich_job_search` | 2 per request (single page) | Open roles in the past month. |
| `enrich_company_picture` | 0 | Optional logo for the header. |
| `enrich_work_email` | 3, refunded if not found | Opt-in only; may be pending when uncached (webhook-oriented via `callback_url`). |

**Estimate:** 2 + 6 + 3 (Growth+; 7 on other plans) + 45 (5 leaders via `boolean_role_search` + `enrich_profiles="enrich"`: `10 + 5×(3 + 3 + 1)`) + 2 = **58 credits (Growth+) or 62 (other plans)**, +3 with contact. Always above 20, so confirmation is required.

Guardrails: `enrich_credit_balance` first; quote 58–65 credits and confirm; if `enrich_company_lookup` returns null, stop rather than spend more (the 2 credits are already charged); flag "first page only" for single-page list results.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote estimate; get confirmation.
2. **Resolve.** If a profile URL was supplied, skip this. Otherwise `enrich_company_lookup(company_domain=<domain>)` (or `company_name=<name>`). Null → stop and report.
3. **Profile.** `enrich_company_profile(url=<url>, categories="include", funding_data="include", exit_data="include", acquisitions="include", extra="include")`. Extract: name, website, industry, `company_size`, HQ, `founded_year`, specialities, categories, funding rounds (`funding_data`), exits, acquisitions, `extra` fields, `updates[]`, and `search_id`.
4. **Headcount delta.** `enrich_employee_count(url=<url>)` and `enrich_employee_count(url=<url>, at_date=<run date − lookback months, YYYY-MM-DD>)`. Delta % = (now − then) / then × 100, one decimal. If `then` is 0 or missing, show "n/a".
5. **Leadership slice.** `enrich_employee_list(url=<url>, boolean_role_search=<buyer_titles>, employment_status="current", enrich_profiles="enrich", page_size="5")`. Record name, title, start date of current role, tenure in months.
6. **Company updates.** From `updates[]`, take the 5 most recent with their `posted_on` dates; summarize each in ≤ 15 words. Do not paraphrase beyond the text.
7. **Open roles.** `enrich_job_search(search_id=<search_id>, when="past-month"[, keyword=<job_keyword>])`. Group titles by function; list the 5 newest with posting dates.
8. **Target buyer.** Pick the leader whose title best matches `buyer_titles` and the function with the most open roles; give a one-line reason.
9. **Opt-in contact.** If `include_contact=true`: `enrich_work_email(profile_url=<buyer url>)`; pending → mark and continue.
10. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date (profile fetch date, round `announced_date`, update `posted_on`, job posting date).

## Output Format

```markdown
# Account Dossier — Acme Corp — run 2026-12-15
**Snapshot:** Software · 501–1000 employees · San Francisco, US · founded 2014
**Headcount:** 742 today vs. 655 on 2025-12-15 (+13.3%)

## Funding & M&A
| Date | Event | Amount | Investors / Target |
|---|---|---|---|

## Leadership slice
| Name | Title | In role since | Tenure (mo) |
|---|---|---|---|

## Recent updates
| Posted | Summary |
|---|---|

## Open roles (past month)
| Function | Count | Newest posting |
|---|---|---|

## Recommended buyer
Jane Doe, VP Engineering — 9 of 14 open roles are in engineering. Email: pending
```

```json
{
  "company": {"name": "", "url": "", "domain": "", "fetched_on": "2026-12-15"},
  "headcount": {"now": 742, "then": 655, "then_date": "2025-12-15", "delta_pct": 13.3},
  "funding": [{"type": "", "announced_date": "", "amount": null}],
  "acquisitions": [],
  "leaders": [{"name": "", "title": "", "starts_at": "", "profile_url": ""}],
  "updates": [{"posted_on": "", "summary": ""}],
  "open_roles": [{"title": "", "posted_on": "", "url": ""}],
  "recommended_buyer": {"profile_url": "", "reason": "", "work_email_status": "not_requested"},
  "credits_spent": 58
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits — stop; output the sections completed so far. |
| 404 | Company not found — stop; suggest checking the domain. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once; then render that section as "temporarily unavailable". |
| Null lookup | Stop after the lookup; report that 2 credits were charged with no match. |
| Empty section (no funding, no updates, no jobs) | Write "none returned as of <date>"; never fill gaps. |
| `enrich_work_email` pending | Show "pending"; mention `callback_url` delivery; finish the dossier. |
