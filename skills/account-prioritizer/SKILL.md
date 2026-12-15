---
name: account-prioritizer
description: Prioritizes an existing territory, book, or CSV of account domains into Tier A / B / C using Enrich Layer funding, 6-month headcount change, and past-month hiring. Use when the user says "prioritize my accounts", "tier my territory", or "which of these accounts should I work first".
---

# Account Prioritizer

Deduplicate a list of account domains, enrich each with dated growth, funding, and hiring signals, and assign Tier A / B / C.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `domains` | Yes | — | Pasted list or CSV column (`domain` / `website`). |
| `max_accounts` | No | 25 | Hard cap per batch; larger books run in batches of 25. |
| `job_keyword` | No | — | Restrict hiring count to a function. |
| `funding_window_months` | No | 12 | How recent a round counts as "fresh". |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per account |
|---|---|---|
| `enrich_credit_balance` | 0 | once per batch |
| `enrich_company_lookup(enrich_profile="enrich")` | 2 + 1 enrich = 3 (charges on 200 even on null match) | 3 |
| `enrich_company_profile(funding_data="include")` | 2 | 2 |
| `enrich_employee_count` × 2 | 1 now + `at_date` snapshot 2 (Growth+) or 6 (other plans) | 3 or 7 |
| `enrich_job_count(when="past-month")` | 2 | 2 |

- Estimate ≈ **10 credits per account on Growth+ plans, 14 on other plans** (25 accounts ≈ 250 / 350). Pre-flight `enrich_credit_balance` is mandatory; confirm every batch over 20 credits.
- Charge-on-null guard: dedupe and validate domains first, skip free-mail domains (gmail.com etc.), and never retry a null lookup.

## Workflow

1. Parse domains, normalise (lowercase, strip protocol/`www.`/path), dedupe; report removed duplicates and invalid entries.
2. `enrich_credit_balance`; show `10 × count` (Growth+) or `14 × count` (other plans); confirm if > 20; split into batches of `max_accounts`.
3. `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → LinkedIn URL. Null → Tier "Unresolved".
4. `enrich_company_profile(url=<linkedin_url>, funding_data="include")` → `name`, `industry`, `company_size`, `search_id`, `funding_data[]` (`funding_type`, `money_raised`, `announced_date`).
5. Date math: `t_minus_6m` = today minus 6 months (clamp to month end). Call `enrich_employee_count(url)` and `enrich_employee_count(url, at_date=t_minus_6m)`. Delta % = `(now − then)/then × 100`.
6. If `search_id` present: `enrich_job_count(search_id=<search_id>, when="past-month", keyword=job_keyword)`.
7. Points: delta ≥ 20% = 3, 5–19% = 2, 0–4% = 1, negative = 0; jobs ≥ 10 = 3, 3–9 = 2, 1–2 = 1, 0 = 0; round with `announced_date` within `funding_window_months` = 2. Tier A ≥ 6, Tier B 3–5, Tier C ≤ 2. Unknown signals score 0 and are flagged.
8. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Tier | Company | Domain | 6m delta | Jobs (past month) | Last round (date) | Points | Why | As of |
|---|---|---|---|---|---|---|---|---|

CSV: `tier,company,domain,linkedin_url,headcount_now,headcount_6m_ago,delta_pct,jobs_past_month,last_round_type,last_round_date,points,reasons,as_of`

JSON:

```json
{"summary": {"tier_a": 0, "tier_b": 0, "tier_c": 0, "unresolved": 0, "duplicates_removed": 0}, "accounts": [{"tier": "A", "domain": "", "points": 0, "reasons": [], "as_of": "YYYY-MM-DD"}], "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — stop, output tiers for accounts completed. |
| 404 | Profile missing — mark field `n/a`, continue. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; then flag `unavailable`. |
| Null lookup | Tier "Unresolved" (2 credits spent); suggest checking the domain. |
| No `search_id` / no `funding_data` | Score 0 for that signal and flag; never infer. |
| `enrich_work_email` pending | Not used by this skill. |
