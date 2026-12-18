---
name: credit-budget-planner
description: Estimate the Enrich Layer credit cost of any planned workflow before running it, at 0 credits, using the live balance and exact per-tool pricing, cache settings, and charge-on-null avoidance. Use when asked "how many credits will this cost", "can I afford this enrichment", "plan my credit budget", or "make this workflow cheaper".
---

# Credit Budget Planner

Price a planned Enrich Layer workflow call-by-call, compare it to the live balance, and suggest cheaper equivalents — spending zero credits.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `plan` | Yes | — | Workflow in words or steps (e.g. "find 200 VPs of Sales in DE, enrich profiles, get work emails"). |
| `volumes` | No | inferred | Record counts per step; ask if not inferable. |
| `expected_match_rate` | No | `0.6` | Used for best/expected/worst ranges on per-result and charge-on-null steps. |
| `freshness` | No | `if-present` | `if-present` (cheaper, cached) or `if-recent` (fresher, adds credits). |

## Tools & Credit Budget

Only one tool is called: `enrich_credit_balance` on `https://mcp.enrichlayer.com/v2/mcp` — **0 credits**. This skill never executes the paid plan; it prices it.

Pricing table applied (23 active tools):

| Tool | Cost |
|---|---|
| `enrich_company_profile` | 1 base; officially +1 each `categories`, `funding_data`, `exit_data`, `acquisitions`, `extra`; +1 with `use_cache="if-recent"`. Live account billing occasionally bundles below this additive ceiling (the 5-flag stack has billed 5 live) — still estimate safely at the documented ceiling (≤ 6 for all 5 flags). |
| `enrich_company_lookup` | 2 — charged on 200 even with no match; +1 with `enrich_profile="enrich"` |
| `enrich_company_id_lookup` | 0 |
| `enrich_company_picture` | 0 |
| `enrich_employee_list` | 3 per employee returned; `boolean_role_search` +10/call +3/employee; `sort_by` (anything but `none`) +50/call +10/employee; `country` +3/employee; `enrich_profiles="enrich"` +1/employee; `use_cache="if-recent"` +1 (Growth+) or +2 (other plans)/employee; `resolve_numeric_id="true"` +2/call (single page per MCP call; `page_size` ≤ 10 with `enrich_profiles="enrich"`) |
| `enrich_employee_count` | **Must pass `use_cache="if-present"`** (1 credit current; `at_date` 2 on Growth+ / 6 on other plans) **or `estimated_employee_count="include"`** (3 with the `if-recent` default) — calls with neither return HTTP 400 on accounts defaulting to `if-recent`. Pass `coy_name_match="exclude"` when scoping one company URL. |
| `enrich_employee_search` | **10 per request + 6 per employee returned** (live billing; URL-only by default); `enrich_profiles="enrich"` +1/employee; `resolve_numeric_id="true"` +2/call — not a flat 10 per request |
| `enrich_person_profile` | 1 base; +1 `use_cache="if-recent"` (new accounts default to `if-recent`); +1 `extra`; +1 per `personal_contact_number`; +1 per `personal_email`; `skills` free |
| `enrich_person_lookup` | 2 — charged on null unless `similarity_checks="skip"`; +1 with `enrich_profile="enrich"` |
| `enrich_person_picture` | 0 |
| `enrich_role_lookup` | 3 — charged even when it returns `null` (the +1 `enrich_profile="enrich"` surcharge is not charged on null). Returned `null` for Stripe's CEO in live tests: budget `enrich_employee_list(coy_name_match="exclude", employment_status="current", boolean_role_search=..., enrich_profiles="enrich")` as the primary role finder instead |
| `enrich_reverse_email` | 3 — charged on null with `lookup_depth="deep"`; use `superficial` to avoid; +1 with `enrich_profile="enrich"` |
| `enrich_reverse_phone` | 3; 0 when no profile found |
| `enrich_work_email` | 3 deducted upfront on the HTTP 202 async queue; refunded if not found; delivered via `callback_url` or dashboard logs (`pending (async)`) |
| `enrich_personal_contact` | 1 per number returned |
| `enrich_personal_email` | 1 per email returned; `email_validation="precise"` +1/email (`fast` 0 extra) |
| `enrich_disposable_email` | 0; rate limited to ~2 calls / 30s — use a local free/disposable domain list + per-domain cache first |
| `enrich_company_search` | 3 per URL returned; +1/result with `enrich_profiles="enrich"`; +1 or +2 with `use_cache="if-recent"` |
| `enrich_person_search` | 3 per URL returned (URLs only in MCP) |
| `enrich_job_profile` | 2 |
| `enrich_job_search` | 2 per page (single page per MCP call); use `len(job)` (or `"10+"` when `next_page_no` is present) for demand counts. The job-count endpoint is excluded from skills due to unreliable 0/503 responses — use `enrich_job_search` at 2 credits/page instead |
| `enrich_school_profile` | 1 base; `use_cache="if-recent"` +1; `live_fetch="force"` +9 |
| `enrich_credit_balance` | 0; **lags 5–30 seconds** behind recent charges |

The deprecated student-list tool is never priced or recommended.

**Empty searches cost 0 and prove nothing.** `enrich_company_search`, `enrich_person_search`, and `enrich_employee_search` charge per result returned, so an empty result costs 0 credits — but it is not evidence of absence. The search index lags roughly 12 months: for example, a funding-date window covering the last few months can silently return 0 results even when matching companies exist. Flag such windows in the plan and budget a fallback (e.g. profile-level `funding_data`) instead of reporting "none found".

**Worked employee-list example (stacked surcharges):** 3 employees returned with `boolean_role_search` + `sort_by="recently-joined"` + `country` = `10 + 50 + 3 × (3 + 3 + 10 + 3)` = **117 credits**; adding `enrich_profiles="enrich"` adds `+1 × 3` → **120 credits**. The same pull without `sort_by` is `10 + 3 × (3 + 3 + 3)` = 37 — drop `sort_by` unless recency ordering is essential.

## Workflow

1. **Parse the plan** into ordered steps; map each to exactly one tool from the table. If a step needs data no tool provides, say so instead of inventing a tool.
2. **Fill volumes:** per step, `calls` and `results_per_call`. Propagate counts (e.g. 200 search URLs → 200 profile calls).
3. **Price each step** with three scenarios using `expected_match_rate` (m):
   - Fixed-per-call tools: `calls × cost`.
   - Per-result tools (search, employee list, personal contact/email): best = 0, expected = `calls × results × m × cost`, worst = `calls × page_size × cost`. Tools with fixed per-call surcharges (`enrich_employee_list` with `boolean_role_search` +10/call, `sort_by` +50/call, `resolve_numeric_id` +2/call; `enrich_employee_search` +10/call) have best = `calls × fixed_base`, NOT 0 — the fixed base is charged even when 0 employees return; add it to expected and worst too.
   - Charge-on-null tools: same cost in all scenarios (charged regardless).
   - Refund/zero-on-null tools (`enrich_work_email`, `enrich_reverse_phone`): best 0, expected `× m`, worst full.
4. **Apply modifiers:** `freshness="if-recent"` surcharges; flags like `funding_data="include"` (+1 each); `enrich_profile(s)="enrich"`; employee-list per-call bases (`boolean_role_search` +10, `sort_by` +50, `resolve_numeric_id` +2) plus per-employee surcharges; `at_date` snapshots at 2 (Growth+) or 6 (other plans). Ask the user's plan when `at_date` or employee-list `if-recent` is involved; if the plan tier is unknown, always show Growth+ and other-plans totals side-by-side.
5. **Live balance:** call `enrich_credit_balance`; read `credit_balance`. The balance lags 5–30 seconds behind charges, so during a batch track a local running spend instead of relying on per-call balance deltas. Compute `remaining = balance − worst`. If worst > balance, propose the max affordable volume.
6. **Optimize** — list each saving with its credit delta:
   - `enrich_disposable_email` (0) before email tools to drop free/disposable addresses.
   - `similarity_checks="skip"` on `enrich_person_lookup`; `lookup_depth="superficial"` on `enrich_reverse_email`.
   - `use_cache="if-present"` unless freshness is required.
   - Dedupe domains/URLs before charge-on-null tools.
   - Drop `sort_by` on `enrich_employee_list` unless recency ordering is essential (saves 50 + 10 per employee).
   - Use `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present")` (1) before `enrich_employee_list` to size pulls.
   - For single roles, budget `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="current", boolean_role_search=..., enrich_profiles="enrich", page_size="5")` = `10 + 5×7` = 45 worst case; `enrich_role_lookup` (3, charged even on `null`) is only an optional quick pre-try.
   - `enrich_employee_search` costs 10 + 6 per employee returned — cap `page_size` tightly.
   - Use free `enrich_company_picture` / `enrich_person_picture` / `enrich_company_id_lookup` instead of full profiles when only assets or IDs are needed.
7. **Gate:** state clearly that any execution > 20 credits requires the user's explicit confirmation.
8. Never fabricate signals or fields; stamp the balance with its retrieval date.

## Output Format

| # | Step | Tool | Calls | Best | Expected | Worst | Notes |
|---|---|---|---|---|---|---|---|
| 1 | Find VPs Sales in DE | `enrich_person_search` | 2 pages × 100 | 0 | 360 | 600 | URLs only |
| 2 | Profiles | `enrich_person_profile` | 200 | 200 | 200 | 200 | `if-present` |
| 3 | Work emails | `enrich_work_email` | 200 | 0 | 360 | 600 | deducted upfront, refunded if not found; `pending (async)` |
| | **Total** | | | **200** | **920** | **1,400** | |

Balance as of 2026-12-15: 1,150 → worst case exceeds balance by 250; affordable volume ≈ 160 people.

```json
{
  "balance": { "credit_balance": 1150, "as_of": "2026-12-15" },
  "steps": [{ "step": "Profiles", "tool": "enrich_person_profile", "calls": 200, "best": 200, "expected": 200, "worst": 200 }],
  "totals": { "best": 200, "expected": 920, "worst": 1400 },
  "savings": [{ "change": "use_cache=if-present instead of if-recent", "credits_saved": 200 }],
  "requires_confirmation": true
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid key — still return the estimate, marked `balance: unknown`. |
| 403 | Account restricted — return the estimate; advise checking plan/credits. |
| 404 | Unexpected for balance — report and return the estimate only. |
| 429 | Back off 1s/2s/4s and retry the balance call. |
| 503 | Retry once; else estimate without balance. |
| Empty/null match | Not applicable to the balance call; for planned steps, charge-on-null tools are priced at full cost in every scenario. |
| Pending `enrich_work_email` | Price as worst case 3 per person (deducted upfront on HTTP 202); note results arrive later via `callback_url` or dashboard logs and refunds apply on not-found. |
| Balance does not reflect recent calls | Expected: `enrich_credit_balance` lags 5–30 seconds; reconcile against the local running spend. |
