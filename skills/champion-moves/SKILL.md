---
name: champion-moves
description: Find former employees (alumni) of a customer account who moved to new companies, check whether the destination fits your ICP and funding profile, and suggest warm re-engagement angles. Use for "where did our customer's alumni go", "alumni of Acme now at new companies", or "warm intros from past customers". For tracking a list of named contacts, use contact-job-changes.
---

# Champion Moves

Track people who left a customer account (alumni), qualify their new employer, and draft warm outreach angles. This skill is **alumni-only**: to monitor specific named contacts or champion profile URLs for job changes, use `contact-job-changes`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Customer company profile URL, or domain/name to resolve. |
| `lookback_months` | No | `12` | Keep leavers whose `ends_at` falls within this many months of the run date. |
| `boolean_role_search` | No | — | e.g. `(VP OR Director OR Head) AND (Sales OR Revenue)`. |
| `icp` | No | — | Target industries, employee range, countries, minimum funding. |
| `page_size` | No | `10` | Max 10 with `enrich_profiles="enrich"`. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null) | Resolve the customer if no URL. |
| `enrich_employee_count` | 1 with `use_cache="if-present"` | Size the alumni pool first (`employment_status="past"`). |
| `enrich_employee_list` | 3/employee; **opt-in only:** `sort_by` `+50`/call `+10`/employee (64 credits for a single enriched leaver with `page_size="1"`); `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee | One page per call. |
| `enrich_company_profile` | 1 with `use_cache="if-present"` (+1 `funding_data`) | Destination company fit. |

Budget example (default — no `sort_by`): lookup 2 + pool count 1 + 10 leavers with `boolean_role_search` + `enrich_profiles` (`10 + 10×(3 + 3 + 1)` = 80) + 8 destinations × 2 = 16 → **~99 credits** (~59 without `boolean_role_search`). Opt-in `sort_by="recently-left"` adds `50 + 10×10` = 150 → **~249 credits**.

Guardrails:
- `enrich_credit_balance` first; confirm if the estimate exceeds 20 credits.
- **Single-page limit:** `enrich_employee_list` returns one page per call and caps `page_size` at 10 with `enrich_profiles="enrich"`.
- **`sort_by` is opt-in.** Default to local recency filtering on `ends_at`. Recommend `sort_by="recently-left"` only when the alumni pool (step 2b) exceeds `page_size` — otherwise one page already holds every leaver — and only pass it after the user explicitly accepts the `+50` per call `+10` per employee surcharge.
- Skip `enrich_company_lookup` when a URL is given (it charges on null).
- Deduplicate destination companies before profiling.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; estimate; confirm.
2. **Alumni.**
   a. Resolve: `enrich_company_lookup(company_domain=..., company_name=...)` if needed.
   b. **Size the pool (1 credit):** `enrich_employee_count(url=<customer>, employment_status="past", use_cache="if-present", coy_name_match="exclude")`. If the past-employee count is ≤ `page_size`, one unsorted page covers everyone — never suggest `sort_by`. If it exceeds `page_size`, explain that an unsorted page may miss the most recent leavers and offer `sort_by` with its surcharge.
   c. `enrich_employee_list(url=<customer>, coy_name_match="exclude", employment_status="past", enrich_profiles="enrich", page_size="10", boolean_role_search=...)`. Add `sort_by="recently-left"` only if the user opted in (+50 + 10/employee).
   d. **Strict filter & local recency:** keep a leaver only if an `experiences[]` entry has a normalized `company_linkedin_profile_url` equal to the customer URL and a non-null `ends_at`. Clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"`. Sort leavers by `ends_at` descending locally and keep those whose `ends_at` falls within `lookback_months` of the run date.
   e. For each leaver, take the experience with no end date as the destination; skip if none.
3. **Named contacts?** If the user supplies specific people or profile URLs, hand off to `contact-job-changes` instead of running them here.
4. **Destination fit.** For each unique destination: `enrich_company_profile(url=..., funding_data="include", use_cache="if-present")`. Score 0–100:
   - Industry in ICP: 30
   - Employee range in ICP: 25
   - HQ country in ICP: 15
   - Funding: last round within 24 months of run date = 20 (any recorded funding = 10)
   - Person seniority at destination (Director+ = 10, Manager = 5)
   Tier: A ≥ 75, B 50–74, C < 50.
5. **Angles.** For A/B tiers, write 1–2 sentences grounded only in returned data: tenure at the customer, new role start date, new company's recent round. No invented outcomes or quotes.
6. **Report.** Stamp each row with the retrieval date. Never fabricate signals or fields.

## Output Format

```markdown
## Champion moves — Example Co alumni (retrieved 2026-12-15 UTC)
| Person | Former role | New company | New role | Since | Fit | Tier | Angle |
|---|---|---|---|---|---|---|---|
| Jane Doe | Director RevOps (2021–2026) | Sample Ltd | VP Operations | 2026-08 | 85 | A | Ran our rollout at Example Co; Sample Ltd raised a Series B in 2026-06. |
```

```json
{
  "mode": "alumni",
  "source_company": "https://www.linkedin.com/company/example",
  "retrieved_at": "2026-12-15",
  "moves": [{"profile_url": "...", "former_title": "Director RevOps", "new_company_url": "...", "new_title": "VP Operations",
    "start": "2026-08", "fit_score": 85, "tier": "A", "fit_breakdown": {"industry": 30, "size": 25, "country": 15, "funding": 20, "seniority": 10},
    "angle": "..."}],
  "credits_used_estimate": 99
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — stop. |
| 403 | Out of credits — stop, return partial table. |
| 404 | Mark person/company `NOT_FOUND`, continue. |
| 429 | Back off and retry up to 3 times. |
| 503 | Retry once; else `retry_later`. |
| Empty/null | No leavers returned → say so; suggest a broader `boolean_role_search`. Null lookup still costs 2. |
| Pending `enrich_work_email` | Not called by default; if the user asks for emails, route to the contact-resolver workflow and expect possible `PENDING`. |
