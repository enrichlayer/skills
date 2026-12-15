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
| `enrich_employee_list` | 3/employee; `sort_by` `+50`/call `+10`/employee; `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee | Alumni mode; one page per call. |
| `enrich_person_profile` | 1 base | Champions mode. |
| `enrich_company_profile` | 1 base (+1 `funding_data`) | Destination company fit. |

Budget example (alumni): lookup 2 + 10 leavers with `sort_by` + `boolean_role_search` + `enrich_profiles` (`10 + 50 + 10×(3 + 3 + 10 + 1)` = 230) + 8 destinations × 2 = 16 → **~248 credits** (~208 without `boolean_role_search`). Champions mode (10 URLs): 10 + 16 = **~26 credits**.

Guardrails:
- `enrich_credit_balance` first; confirm if the estimate exceeds 20 credits.
- **Single-page limit:** `enrich_employee_list` returns one page per call and caps `page_size` at 10 with `enrich_profiles="enrich"`.
- Skip `enrich_company_lookup` when a URL is given (it charges on null).
- Deduplicate destination companies before profiling.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; estimate; confirm.
2. **Alumni mode.**
   a. Resolve: `enrich_company_lookup(company_domain=..., company_name=...)` if needed.
   b. `enrich_employee_list(url=<customer>, employment_status="past", sort_by="recently-left", enrich_profiles="enrich", page_size="10", boolean_role_search=...)`.
   c. For each leaver, take the experience with no end date as the destination; skip if none.
3. **Champions mode.** `enrich_person_profile(profile_url=...)` for each URL; destination = current role. Flag `NO_MOVE` if still at the original company.
4. **Destination fit.** For each unique destination: `enrich_company_profile(url=..., funding_data="include")`. Score 0–100:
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
  "credits_used_estimate": 248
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
