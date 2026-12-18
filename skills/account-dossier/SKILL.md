---
name: account-dossier
description: Builds a dated, single-account pre-deal brief covering firmographics, funding, headcount change, recent company updates, and open roles for about 11–15 credits, with an opt-in leadership slice and recommended buyer. Use for "account dossier", "account brief", "research this company before the deal", or "everything about <domain>".
---

# Account Dossier

Produce one comprehensive, source-dated brief on a target account so a seller can walk into a deal with verified context.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (preferred) or company name. |
| `buyer_titles` | No | `"Chief" OR CEO OR CTO OR Founder OR "Co-founder" OR "VP" OR "Head of" OR Director` | Boolean query for the leadership slice / target buyer. |
| `headcount_lookback_months` | No | `12` | Compare today vs. this many months ago. |
| `job_keyword` | No | — | Narrows the open-roles section. |
| `include_leaders` | No | `false` | Opt-in leadership slice + recommended buyer (+31 with `leader_count=3`, +45 with `leader_count=5`). |
| `leader_count` | No | `5` | `3` or `5` leaders when `include_leaders=true`. |
| `include_contact` | No | `false` | Opt-in `enrich_work_email` for the chosen buyer (needs `include_leaders=true`). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null match) | Domain/name → company `url`. |
| `enrich_company_profile` | 1 base + 1 each for `categories`, `funding_data`, `extra` = 4 with `use_cache="if-present"` (`if-recent` adds 1). `exit_data` and `acquisitions` are not bought — live they returned empty even for prolific acquirers. | Profile incl. `updates[]`, `affiliated_companies[]`, and `search_id`. |
| `enrich_employee_count` | Always `use_cache="if-present"` (omitting it returns HTTP 400 on `if-recent` accounts): 1 now + `at_date` snapshot 2 (Growth+) or 6 (other plans) = 3 or 7 | Headcount now vs. `at_date`. |
| `enrich_employee_list` | 3/emp base + 10 base + 3/emp `boolean_role_search` + 1/emp `enrich_profiles` (single page; `page_size` ≤ 10 when enriched) | Opt-in leadership slice. |
| `enrich_job_search` | 2 per request (single page) | Open roles in the past month. |
| `enrich_company_picture` | 0 | Optional logo for the header. |
| `enrich_work_email` | 3 deducted up front, refunded if not found | Opt-in only; always queues asynchronously (HTTP 202) — mark `pending (async)`; result arrives via `callback_url` or the dashboard Work Email Lookup Logs. |

**Estimate:** default company-only dossier = lookup 2 + profile 4 + headcount 3 (Growth+; 7 on other plans) + jobs 2 = **11 credits (Growth+) or 15 (other plans)**; 9 / 13 when a profile URL is supplied. `include_leaders=true` adds **+31** (3 leaders: `10 + 3×(3 + 3 + 1)`) or **+45** (5 leaders); `include_contact` adds 3. Confirm whenever the total exceeds 20.

Guardrails: `enrich_credit_balance` first; quote the estimate; if `enrich_company_lookup` returns null, stop rather than spend more (the 2 credits are already charged); flag "first page only" for single-page list results. For the full buying committee use `deal-war-room` (which can import this dossier's JSON) or `buying-org-chart`.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote estimate; get confirmation.
2. **Resolve.** If a profile URL was supplied, skip this. Otherwise `enrich_company_lookup(company_domain=<domain>)` (or `company_name=<name>`). Null → stop and report.
3. **Profile.** `enrich_company_profile(url=<url>, categories="include", funding_data="include", extra="include", use_cache="if-present")`. Extract: name, website, industry, `company_size`, HQ, `founded_year`, specialities, categories, funding rounds (`funding_data`), `affiliated_companies[]`, `extra` fields, `updates[]`, and `search_id`.
   - **Total funding:** read `extra.total_funding_amount` first. Individual `funding_data[].money_raised` values are frequently `null`; only if the total is missing, sum the non-null rounds and label it `"partial (N undisclosed rounds)"`.
   - **M&A:** not fetched by default (`acquisitions` / `exit_data` returned empty live). Render `"M&A: not fetched (acquisition data is sparse)"` and point to dated `updates[]` for announced deals.
   - **Affiliates:** `affiliated_companies[]` links containing `/showcase/` are LinkedIn brand pages — label each `"brand showcase page"` and never present them as subsidiaries or corporate-activity evidence. Links containing `/company/` are labelled `"declared affiliate (unverified ownership)"`.
4. **Headcount delta.** `enrich_employee_count(url=<url>, use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<url>, at_date=<run date − lookback months, YYYY-MM-DD>, use_cache="if-present", coy_name_match="exclude")`. Keep the same cache policy on both snapshots (never mix `if-present` and `if-recent`). Delta % = (now − then) / then × 100, one decimal. If `then` is 0 or missing, show "n/a".
5. **Leadership slice (only if `include_leaders=true`).** `enrich_employee_list(url=<url>, coy_name_match="exclude", boolean_role_search=<buyer_titles>, employment_status="current", enrich_profiles="enrich", page_size="<leader_count>")`. Otherwise render "Leadership: not fetched (opt-in `include_leaders`)". Strictly post-filter: keep a profile only if its `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the target URL with `ends_at == null`; drop same-name companies, subsidiaries, and parents. Record name, `headline`, title, start date of current role, tenure in months. Never quote a person's `summary` verbatim (junk/placeholder text has been observed live); ground descriptions in `headline`, `experiences[]`, and `activities[]`.
6. **Company updates.** From `updates[]`, take the 5 most recent with their `posted_on` dates; summarize each in ≤ 15 words. Do not paraphrase beyond the text.
7. **Open roles.** `enrich_job_search(search_id=<search_id>, when="past-month"[, keyword=<job_keyword>])`. Group titles by function; list the 5 newest with posting dates. If it returns 0 postings (especially alongside positive headcount growth), write "0 LinkedIn postings returned as of <date> (company may recruit off-LinkedIn)" rather than implying no hiring.
8. **Target buyer (only with `include_leaders=true`).** Pick the leader whose title best matches `buyer_titles` and the function with the most open roles; give a one-line reason.
9. **Opt-in contact.** If `include_contact=true`: `enrich_work_email(profile_url=<buyer url>)`; the call always queues (HTTP 202, 3 credits up front, refunded if not found) → mark `pending (async)` and continue.
10. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date (profile fetch date, round `announced_date`, update `posted_on`, job posting date).

## Output Format

```markdown
# Account Dossier — Acme Corp — run 2026-12-15
**Snapshot:** Software · 501–1000 employees · San Francisco, US · founded 2014
**Headcount:** 742 today vs. 655 on 2025-12-15 (+13.3%)

## Funding & M&A
**Total funding:** $2.2B (`extra.total_funding_amount`)

| Date | Event | Amount | Investors / Target |
|---|---|---|---|

M&A: not fetched (acquisition data is sparse)
Affiliated companies: Acme Labs (declared affiliate (unverified ownership)) · Acme Developers (brand showcase page)

## Leadership slice (opt-in `include_leaders`)
| Name | Title | In role since | Tenure (mo) |
|---|---|---|---|

## Recent updates
| Posted | Summary |
|---|---|

## Open roles (past month)
| Function | Count | Newest posting |
|---|---|---|

## Recommended buyer
Jane Doe, VP Engineering — 9 of 14 open roles are in engineering. Email: pending (async)
```

```json
{
  "company": {"name": "", "url": "", "domain": "", "fetched_on": "2026-12-15"},
  "headcount": {"now": 742, "then": 655, "then_date": "2025-12-15", "delta_pct": 13.3},
  "total_funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds)"},
  "funding": [{"type": "", "announced_date": "", "amount": null}],
  "m_and_a": "not fetched (acquisition data is sparse)",
  "affiliated_companies": [{"name": "", "link": "", "label": "declared affiliate (unverified ownership) | brand showcase page"}],
  "leaders_status": "not fetched (opt-in include_leaders) | fetched",
  "leaders": [{"name": "", "title": "", "starts_at": "", "profile_url": ""}],
  "updates": [{"posted_on": "", "summary": ""}],
  "open_roles": [{"title": "", "posted_on": "", "url": ""}],
  "recommended_buyer": {"status": "not fetched | chosen", "profile_url": "", "reason": "", "work_email_status": "not_requested | pending (async)"},
  "credits_spent": 11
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
| Empty section (no funding, no updates, no jobs) | Write "none returned as of <date>"; never fill gaps. For 0 job postings write "0 LinkedIn postings returned as of <date> (company may recruit off-LinkedIn)". |
| `enrich_work_email` HTTP 202 | Show "pending (async)"; mention `callback_url` / dashboard delivery; finish the dossier. |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Leader fails company-URL post-filter | Drop it (same-name or subsidiary noise); note how many were dropped. |
| `/showcase/` affiliate link | Label "brand showcase page"; never call it a subsidiary. |
