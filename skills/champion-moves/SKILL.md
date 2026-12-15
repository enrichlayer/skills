---
name: champion-moves
description: Find former employees of a customer account (or known champions) who moved to new companies, check whether the destination fits your ICP and funding profile, and suggest warm re-engagement angles. Use for "where did our champions go", "alumni of Acme now at new companies", or "warm intros from past customers".
---

# Champion Moves

Track people who left a customer (Alumni mode) or specific champions (Champions mode), qualify their new employer, and draft warm outreach angles.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | Yes | — | `alumni` or `champions`. |
| `company` | Alumni | — | Customer company profile URL, or domain/name to resolve. |
| `boolean_role_search` | No | — | e.g. `(VP OR Director OR Head) AND (Sales OR Revenue)`. |
| `champion_urls` | Champions | — | List of person profile URLs. |
| `icp` | No | — | Target industries, employee range, countries, minimum funding. |
| `page_size` | No | `10` | Max 10 with `enrich_profiles="enrich"`. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null) | Resolve the customer if no URL. |
| `enrich_employee_list` | 3/employee; **opt-in only:** `sort_by` `+50`/call `+10`/employee (64 credits for a single enriched leaver with `page_size="1"`); `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee | Alumni mode; one page per call. |
| `enrich_person_profile` | 1 with `use_cache="if-present"` | Champions mode. |
| `enrich_company_profile` | 1 with `use_cache="if-present"` (+1 `funding_data`) | Destination company fit. |

Budget example (alumni, default — no `sort_by`): lookup 2 + 10 leavers with `boolean_role_search` + `enrich_profiles` (`10 + 10×(3 + 3 + 1)` = 80) + 8 destinations × 2 = 16 → **~98 credits** (~58 without `boolean_role_search`). Opt-in `sort_by="recently-left"` adds `50 + 10×10` = 150 → **~248 credits**. Champions mode (10 URLs): 10 + 16 = **~26 credits**.

Guardrails:
- `enrich_credit_balance` first; confirm if the estimate exceeds 20 credits.
- **Single-page limit:** `enrich_employee_list` returns one page per call and caps `page_size` at 10 with `enrich_profiles="enrich"`.
- **`sort_by` is opt-in.** Default to local recency filtering on `ends_at`; only pass `sort_by="recently-left"` when the user explicitly accepts the `+50` per call `+10` per employee surcharge.
- Skip `enrich_company_lookup` when a URL is given (it charges on null).
- Deduplicate destination companies before profiling.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; estimate; confirm.
2. **Alumni mode.**
   a. Resolve: `enrich_company_lookup(company_domain=..., company_name=...)` if needed.
   b. `enrich_employee_list(url=<customer>, coy_name_match="exclude", employment_status="past", enrich_profiles="enrich", page_size="10", boolean_role_search=...)`. Add `sort_by="recently-left"` only if the user opted in (+50 + 10/employee).
   c. **Strict filter & local recency:** keep a leaver only if an `experiences[]` entry has a normalized `company_linkedin_profile_url` equal to the customer URL and a non-null `ends_at`. Clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"`. Sort leavers by `ends_at` descending locally and keep those inside the lookback window.
   d. For each leaver, take the experience with no end date as the destination; skip if none.
3. **Champions mode.** `enrich_person_profile(profile_url=..., use_cache="if-present")` for each URL; destination = current role. Flag `NO_MOVE` if still at the original company.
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
  "credits_used_estimate": 98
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
