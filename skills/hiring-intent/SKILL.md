---
name: hiring-intent
description: Finds accounts whose open roles show they are building the team that buys your product, then names the likely hiring manager. Use when asked for "hiring intent", "who is hiring for X", "accounts staffing up a buyer team", or "job-posting buying signals" for an ICP or a domain list.
---

# Hiring Intent

Turn live job postings into dated buying signals by matching what you sell to the team that would buy it, then surface the person most likely to own that hire.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `product` | Yes | — | What you sell, in one line (e.g. "SOC 2 compliance automation"). |
| `accounts` | One of | — | List of company domains or company profile URLs. |
| `icp` | One of | — | ICP filters mapped to `enrich_company_search` params (`country`, `industry`, `employee_count_min`, `employee_count_max`, …). |
| `max_accounts` | No | `10` | Hard cap on accounts scanned. |
| `window` | No | `past-month` | Value for `when` on job tools (`past-week`, `past-month`, `anytime`). |
| `find_hiring_manager` | No | `true` | Run step 6. |
| `include_work_email` | No | `false` | Opt-in only. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any batch. |
| `enrich_company_search` | 3 per URL returned, +1 per result with `enrich_profiles="enrich"` | ICP mode: find accounts and their `search_id`. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Domain mode: resolve domain → profile with `enrich_profile="enrich"`. |
| `enrich_job_search` | 2 per request, up to 10 jobs (single page in MCP; retry once on 503) | Count and pull the matching postings in one call. |
| `enrich_job_profile` | 2 | Optional: read one posting's `job_description`, `seniority_level`, `total_applicants`. |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee) = `10 + 7N` | Find the hiring manager (`page_size` ≤ 10 with `enrich_profiles="enrich"`; single page). |
| `enrich_role_lookup` | 3, charged even on `null` (the `+1` enrich surcharge is not charged on null) | Optional fast try only — never the primary path (returned `null` twice for a known CEO live). |
| `enrich_work_email` | 3 deducted up front, refunded if not found | Opt-in only. Always async (HTTP 202) — mark `pending (async)`; delivered via `callback_url` or dashboard logs. |

**Typical budget per account:** lookup 3 + job search 2 + manager list ≤ 31 (3 profiles: `10 + 3×7`, only when postings > 0) ≈ **36 credits**; 10 accounts ≈ 360 credits at most (accounts with 0 postings stop at 5). Optional `enrich_job_profile` +2; optional `enrich_role_lookup` fast try +3 (charged even on null). ICP mode with 10 enriched results adds 40.

Guardrails:
- Call `enrich_credit_balance` first; stop if the balance is below the estimate.
- Quote the estimate and get explicit user confirmation for any batch over 20 credits.
- Charge-on-null: `enrich_company_lookup` (and the optional `enrich_role_lookup`) bill even on no match — dedupe domains and do not retry the same null input.
- `enrich_job_search` and `enrich_employee_list` return one page per call; report "first page only" when the result looks truncated.

## Workflow

1. **Map product → buyer team.** Write 3–6 job keywords for the team that owns the purchase, plus the manager titles above it. Example for compliance automation: keywords `GRC`, `compliance analyst`, `security engineer`; manager titles `"Head of Security" OR "CISO" OR "Director of Compliance"`. Show the mapping to the user before spending credits.
2. **Pre-flight.** `enrich_credit_balance`; compute and quote the estimate; confirm if > 20 credits.
3. **Resolve accounts and `search_id`.**
   - Domain mode: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`. Take `search_id` and `url` from the returned profile.
   - ICP mode: `enrich_company_search(<icp filters>, page_size="<max_accounts>", enrich_profiles="enrich")`. Take `search_id` from each profile. Post-filter on `hq.country == country`: drop rows headquartered elsewhere and report `"dropped N rows: HQ outside <country>"`.
   - Drop accounts with no `search_id` and list them as "not scannable".
4. **Search openings.** For each account, one `enrich_job_search(search_id=<id>, keyword=<top keyword>, when=<window>)`; retry once on HTTP 503. Matching openings = `len(job)` when `< 10` and no `next_page_no`, otherwise `"10+"` (MCP exposes no cursor; slice further by `keyword`/`experience_level` if needed). Accounts with 0 jobs get no further spend but stay in the output, labelled `"0 LinkedIn postings (may recruit off-LinkedIn)"` — never silently dropped or called "not hiring". Keep title, location, `list_date` (an ISO `"YYYY-MM-DD"` string), and job URL.
5. **Read the best posting (optional).** `enrich_job_profile(url=<job url>)` on the single best posting: use `job_description` to confirm team/scope, `seniority_level`, and `total_applicants` (demand context). Ignore `job_functions` (often `[]`) and `apply_url` (often `null`).
6. **Identify the hiring manager.** `enrich_employee_list(url=<company url>, coy_name_match="exclude", boolean_role_search=<manager titles>, employment_status="current", enrich_profiles="enrich", page_size="3")` (≤ 31 credits). Do not pass `sort_by` (it adds `+50`/call and `+10`/employee and is not needed to find the manager). Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null` (drops same-name companies and subsidiaries). Pick the most senior title within the team. If none survive, report "no manager found"; `enrich_role_lookup(company_name=<name>, role=<single manager title>)` may be offered only as an optional fast try (3 credits even on null).
7. **Opt-in contact.** Only if `include_work_email=true`: `enrich_work_email(profile_url=<manager url>)`. It always queues (HTTP 202): mark `email_status: "pending (async)"` and continue.
8. **Score each account (0–100):**
   - Openings matching keywords: 1 → 20, 2–3 → 35, 4+ (or `"10+"`) → 50.
   - Most recent posting age: ≤ 7 days → 25, ≤ 30 days → 15, older → 5.
   - Seniority of a posted role (`seniority_level` from `enrich_job_profile`, else title) is manager or above: +15.
   - Hiring manager identified: +10.
   Tier: ≥ 70 Hot, 40–69 Warm, < 40 Watch.
9. **Date math and evidence.** Posting age = run date − posting date, in days. Never fabricate signals or fields; stamp every claim with its API date (posting date for jobs, run date for search results and profiles). If a field is missing, write "not returned".

## Output Format

```markdown
## Hiring Intent — <product> — run 2026-12-15
| Rank | Account | Score | Tier | Matching openings | Newest posting (age) | Hiring manager | Email |
|---|---|---|---|---|---|---|---|
| 1 | Acme Corp | 80 | Hot | 4 (keyword: GRC) | Security Compliance Lead, 2026-12-10 (5d) | Jane Doe, Head of Security | pending (async) |
| 5 | Initech | 0 | Watch | 0 LinkedIn postings (may recruit off-LinkedIn) | — | not looked up | — |
```

Per-account JSON:

```json
{
  "account": "acme.com",
  "search_id": "1234567",
  "run_date": "2026-12-15",
  "window": "past-month",
  "matching_openings": "4 | 10+",
  "postings": [{"title": "", "url": "", "list_date": "YYYY-MM-DD", "age_days": 0, "seniority_level": null, "total_applicants": null}],
  "hiring_manager": {"name": "", "title": "", "profile_url": "", "source": "enrich_employee_list"},
  "work_email": {"status": "found|pending (async)|not_found|not_requested", "value": null},
  "score": 80,
  "tier": "Hot",
  "credits_spent": 36
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop, report credits spent so far, show partial results. |
| 404 | Company or job not found — mark the row "not found", do not retry. |
| 429 | Rate limited — wait and retry the same call with backoff (max 3 tries). |
| 503 | Upstream unavailable — retry once after a pause, then mark "temporarily unavailable". |
| Null lookup / empty list | Record "no match" (credits may still be charged); never substitute a guessed company or person. |
| No `search_id` | Skip job steps for that account; list it as not scannable. |
| Manager fails company-URL post-filter | Drop (same-name/subsidiary noise); report "no manager found" rather than guessing. |
| `enrich_work_email` HTTP 202 | Show `pending (async)`, tell the user a `callback_url` can deliver it later, and do not block the report. |
