---
name: ma-signal-radar
description: Scan companies for M&A, corporate development, and spin-off signals — acquisition history, acquirer relationships, affiliated entities, IPO status, recent CorpDev/integration hires, and M&A-related job postings — using Enrich Layer. Use when asked "is <company> an acquirer or a target", "M&A signals for", "corp dev activity at", or "spin-off watch".
---

# M&A Signal Radar

Classify each company as an active acquirer, likely target, spin-off candidate, or quiet, backed only by dated Enrich Layer evidence.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Company domains or URLs | Yes | — | 1–10 companies |
| Lookback window | No | 12 months | For recent acquisitions and hires |
| CorpDev filter | No | `("M&A" OR "Corporate Development" OR Integration)` | `boolean_role_search` |
| Hire sample size | No | 10 | `page_size` |
| Job keyword | No | `integration OR M&A` | `keyword` for `enrich_job_search` |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost per company |
|---|---|---|
| `enrich_credit_balance` | — | 0 (once) |
| `enrich_company_lookup` | `company_domain` | 2 (charged on null) — skip if URL given |
| `enrich_company_profile` | `acquisitions="include"`, `exit_data="include"`, `extra="include"` | 4 |
| `enrich_employee_list` | `boolean_role_search`, `sort_by="recently-joined"`, `employment_status="current"`, `page_size` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `sort_by` (`+50`/call, `+10`/employee) → ≤ `10 + 50 + 10×16` = 220 |
| `enrich_job_search` | `search_id`, `keyword`, `when="past-month"` | 2 |

**Estimate:** ≤ 228 credits per company (lookup 2 + profile 4 + CorpDev hires 220 + job search 2); 5 companies ≈ 1,140. `sort_by` is essential (the signal is *recent* CorpDev hires) and is most of the cost; `page_size="5"` cuts the list to 140. Check `enrich_credit_balance`, quote, and confirm (> 20 credits). `enrich_employee_list` and `enrich_job_search` each return one page per MCP call — counts are lower bounds.

## Workflow

1. Normalize inputs; dates `today` and `lookback_start = today − window`.
2. Pre-flight `enrich_credit_balance`; quote; confirm.
3. Resolve domains with `enrich_company_lookup(company_domain=...)` where needed.
4. `enrich_company_profile(url=..., acquisitions="include", exit_data="include", extra="include")`. Extract:
   - `acquisitions.acquired[]` (acquiree name, URL, announced date, price if present) → total and count within window.
   - `acquisitions.acquired_by[]` → existing parent/acquirer.
   - `affiliated_companies[]` → subsidiaries/related entities (spin-off surface area).
   - `extra.ipo_status`, `extra.number_of_acquisitions`.
   - `exit_data[]`, `search_id`.
5. CorpDev hires: `enrich_employee_list(url=..., boolean_role_search=<filter>, employment_status="current", sort_by="recently-joined", page_size="10")`. Count those starting on/after `lookback_start`. Boolean rules: uppercase operators, quote multi-word phrases, parentheses for grouping.
6. M&A postings: `enrich_job_search(search_id=..., keyword="integration OR M&A", when="past-month")`. Keep title, location, listed date.
7. Score signals (show each with date):
   - **Acquirer score (0–10):** acquisitions in window (≤ 4 pts, 1 per deal), `extra.number_of_acquisitions` ≥ 5 (2), CorpDev hires in window (≤ 2), M&A/integration postings (≤ 2).
   - **Target score (0–10):** `extra.ipo_status` not public (3), no acquisitions of its own in window (2), no CorpDev hires in window (2), ≤ 1 `affiliated_companies[]` entry (1), funding or exit data showing no exit yet (2). If `acquired_by[]` is non-empty, classify as "already acquired" instead of scoring.
   - **Spin-off score (0–10):** ≥ 3 `affiliated_companies[]` (3), recent integration/separation-themed postings (3), CorpDev hires (2), recent acquisition activity creating overlapping units (2).
8. Classify by highest score ≥ 5; otherwise "quiet". Explain the classification in one sentence citing evidence.

Never fabricate signals or fields; stamp every claim with its API date. These are signals, not predictions — say so in the output.

## Output Format

| Company | Class | Acquirer | Target | Spin-off | Deals in window | CorpDev hires | M&A postings | IPO status | As of |
|---|---|---|---|---|---|---|---|---|---|

Then an evidence list per company and JSON:

```json
{"as_of": "YYYY-MM-DD", "window_months": 12, "companies": [{"name": "", "url": "", "class": "acquirer|target|spin-off|quiet", "scores": {"acquirer": 0, "target": 0, "spinoff": 0}, "acquired": [{"name": "", "url": "", "announced_date": ""}], "acquired_by": [], "affiliated_companies": [], "ipo_status": null, "number_of_acquisitions": null, "corpdev_hires": [{"name": "", "title": "", "start": ""}], "postings": [{"title": "", "listed": ""}]}]}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits — stop; return scored companies so far. |
| 404 | Company not found — skip with note. |
| 429 | Back off 2s/4s/8s. |
| 503 | Retry once; mark section "unavailable" and exclude it from scoring (state reduced confidence). |
| Missing `acquisitions` / `extra` fields | Treat as unknown (not zero) and say so. |
| No `search_id` | Skip job search; postings = null. |
