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

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight before any batch. |
| `enrich_company_search` | 3 per URL returned, +1 per result with `enrich_profiles="enrich"` | ICP mode: find accounts and their `search_id`. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Domain mode: resolve domain → profile with `enrich_profile="enrich"`. |
| `enrich_job_count` | 2 per request | Count matching openings per keyword set. |
| `enrich_job_search` | 2 per request (single page in MCP) | Pull the matching postings. |
| `enrich_job_profile` | 2 | Optional: read one posting's full description. |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee) = `10 + 7N` | Find the hiring manager (`page_size` ≤ 10 with `enrich_profiles="enrich"`; single page). |
| `enrich_role_lookup` | 3 + 1 with `enrich_profile="enrich"` = 4 (charged on 200 even on null match) | Fallback when no manager is found in the list. |
| `enrich_work_email` | 3, refunded if not found | Opt-in only. May be pending when uncached (webhook-oriented via `callback_url`). |

**Typical budget per account:** lookup 3 + job count 2 + job search 2 + manager list ≤ 45 (5 profiles: `10 + 5×7`) ≈ **52 credits**; 10 accounts ≈ 520 credits. Fallback `enrich_role_lookup(enrich_profile="enrich")` costs 4. ICP mode with 10 enriched results adds 40.

Guardrails:
- Call `enrich_credit_balance` first; stop if the balance is below the estimate.
- Quote the estimate and get explicit user confirmation for any batch over 20 credits.
- Charge-on-null: `enrich_company_lookup` and `enrich_role_lookup` bill even on no match — dedupe domains and do not retry the same null input.
- `enrich_job_search` and `enrich_employee_list` return one page per call; report "first page only" when the result looks truncated.

## Workflow

1. **Map product → buyer team.** Write 3–6 job keywords for the team that owns the purchase, plus the manager titles above it. Example for compliance automation: keywords `GRC`, `compliance analyst`, `security engineer`; manager titles `"Head of Security" OR "CISO" OR "Director of Compliance"`. Show the mapping to the user before spending credits.
2. **Pre-flight.** `enrich_credit_balance`; compute and quote the estimate; confirm if > 20 credits.
3. **Resolve accounts and `search_id`.**
   - Domain mode: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`. Take `search_id` and `url` from the returned profile.
   - ICP mode: `enrich_company_search(<icp filters>, page_size="<max_accounts>", enrich_profiles="enrich")`. Take `search_id` from each profile.
   - Drop accounts with no `search_id` and list them as "not scannable".
4. **Count openings.** For each account, one `enrich_job_count(search_id=<id>, keyword=<top keyword>, when=<window>)`. Skip accounts with count 0 (no further spend).
5. **Pull postings.** For accounts with count > 0: `enrich_job_search(search_id=<id>, keyword=<keyword>, when=<window>)`. Keep title, location, posted date, and job URL. Optionally call `enrich_job_profile(url=<job url>)` on the single best posting to confirm team and seniority from the description.
6. **Identify the hiring manager.** `enrich_employee_list(url=<company url>, boolean_role_search=<manager titles>, employment_status="current", enrich_profiles="enrich", page_size="5")`. Do not pass `sort_by` (it adds `+50`/call and `+10`/employee and is not needed to find the manager). Pick the most senior title within the team. If empty, one `enrich_role_lookup(company_name=<name>, role=<single manager title>, enrich_profile="enrich")`.
7. **Opt-in contact.** Only if `include_work_email=true`: `enrich_work_email(profile_url=<manager url>)`. If it does not resolve immediately, mark `email_status: "pending"` and continue.
8. **Score each account (0–100):**
   - Openings matching keywords: 1 → 20, 2–3 → 35, 4+ → 50.
   - Most recent posting age: ≤ 7 days → 25, ≤ 30 days → 15, older → 5.
   - Seniority of a posted role is manager or above: +15.
   - Hiring manager identified: +10.
   Tier: ≥ 70 Hot, 40–69 Warm, < 40 Watch.
9. **Date math and evidence.** Posting age = run date − posting date, in days. Never fabricate signals or fields; stamp every claim with its API date (posting date for jobs, run date for counts and profiles). If a field is missing, write "not returned".

## Output Format

```markdown
## Hiring Intent — <product> — run 2026-12-15
| Rank | Account | Score | Tier | Matching openings | Newest posting (age) | Hiring manager | Email |
|---|---|---|---|---|---|---|---|
| 1 | Acme Corp | 80 | Hot | 4 (keyword: GRC) | Security Compliance Lead, 2026-12-10 (5d) | Jane Doe, Head of Security | pending |
```

Per-account JSON:

```json
{
  "account": "acme.com",
  "search_id": "1234567",
  "run_date": "2026-12-15",
  "window": "past-month",
  "job_count": 4,
  "postings": [{"title": "", "url": "", "posted_on": "", "age_days": 0}],
  "hiring_manager": {"name": "", "title": "", "profile_url": "", "source": "enrich_employee_list"},
  "work_email": {"status": "found|pending|not_found|not_requested", "value": null},
  "score": 80,
  "tier": "Hot",
  "credits_spent": 52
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
| `enrich_work_email` pending | Show `pending`, tell the user a `callback_url` can deliver it later, and do not block the report. |
