---
name: org-health-check
description: Produce an organizational health scorecard for a company — 18-month headcount curve, joiner vs leaver mix, leadership turnover, funding context, and hiring activity — with a plain-language verdict. Use when asked "is X healthy", "org health", "are they shrinking", "should a candidate join X", or "company due diligence on headcount".
---

# Org Health Check

Score a company's organizational health from dated Enrich Layer headcount, employee movement, funding, and job-posting data.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company_domain` | Yes | — | e.g. `example.com` |
| `company_name` | No | none | Improves lookup |
| `include_leadership_check` | No | `true` | Extra leadership-leaver slice |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Domain → URL |
| `enrich_company_profile` | 1 base, `funding_data="include"` +1 | Funding + `search_id` |
| `enrich_employee_count` | 1 today + 3 `at_date` snapshots (2 each on Growth+, 6 each on other plans) | 18m / 12m / 6m / today curve = 7 credits (Growth+) or 19 (other plans) |
| `enrich_employee_list` | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles="enrich"` (`+1`/employee); `boolean_role_search` adds `+10`/call `+3`/employee; **one page per MCP call** | Joiners, leavers, leadership leavers |
| `enrich_job_count` | 2 per request | Open roles posted in the past month |

Estimate: 2 + 2 + 7 (Growth+; 19 on other plans) + 190 joiners (`50 + 10×14`) + 190 leavers + 230 leadership (optional, `10 + 50 + 10×17`) + 2 → **~393 credits on Growth+ / ~405 on other plans (~623 / ~635 with leadership)**. `sort_by` is essential here (recent joiners/leavers) and dominates cost; smaller `page_size` cuts it. Lists use `enrich_profiles="enrich"` so join/leave dates are available, which caps `page_size` at `"10"`. Confirm (> 20).

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. `enrich_company_lookup(company_domain=..., company_name=...)`; if null, stop (credit spent).
3. `enrich_company_profile(url=..., funding_data="include")` → last round date/type, total raised, `search_id`.
4. Headcount curve: `enrich_employee_count(url=..., at_date=...)` for today − 18m, today − 12m, today − 6m (YYYY-MM-DD), plus today (no `at_date`). Compute 6-month deltas and 18-month CAGR-style change %.
5. `enrich_employee_list(url=..., employment_status="current", sort_by="recently-joined", enrich_profiles="enrich", page_size="10")` and `enrich_employee_list(url=..., employment_status="past", sort_by="recently-left", enrich_profiles="enrich", page_size="10")`. Count joins vs leaves dated within the last 6 months.
6. Leadership (optional): `enrich_employee_list(url=..., employment_status="past", sort_by="recently-left", boolean_role_search="\"VP\" OR \"Vice President\" OR \"Chief\" OR \"Head of\" OR \"Director\"", enrich_profiles="enrich", page_size="10")`; count leaders who left within 12 months.
7. Hiring: if `search_id` exists, `enrich_job_count(search_id=..., when="past-month")`; else mark `hiring=unknown`.
8. **Scorecard (0–100)**:
   - Headcount trend 30: 18m change > +15% → 30; 0..15% → 20; −10..0% → 10; < −10% → 0.
   - Momentum 15: latest 6m delta ≥ prior 6m delta → 15 else 5.
   - Joiner/leaver ratio 20: ≥1.5 → 20; 1–1.49 → 12; < 1 → 4.
   - Leadership stability 15: 0–1 leaders left in 12m → 15; 2–3 → 8; ≥4 → 0.
   - Hiring activity 10: job count > 0 → 10; 0 → 0; unknown → 5.
   - Funding recency 10: last round ≤ 24 months → 10; older or none → 3.
9. Verdict: ≥75 "Healthy", 50–74 "Stable with watch-outs", 30–49 "Under strain", < 30 "Contracting". Cite the 2–3 strongest data points.

Never fabricate signals or fields; stamp every claim with its API date and `at_date`.

## Output Format

| Metric | Value | Points | As Of |
|---|---|---|---|
| Headcount 18m → now | 420 → 510 (+21%) | 30/30 | 2026-12-15 |

Headcount curve:

| at_date | Employees |
|---|---|

JSON:
```json
{"company":{"url":"","domain":""},"headcount":[{"at_date":"YYYY-MM-DD","count":0}],"joiners_6m":0,"leavers_6m":0,"leaders_left_12m":0,"jobs_past_month":null,"funding":{"last_round_type":null,"last_round_date":null},"score":0,"verdict":"","api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — drop leadership slice first.
- **404**: company not found — ask for URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial scorecard with missing metrics marked `unknown`.
- **Null lookup / null count at a date**: record `null` and re-weight remaining metrics; never interpolate invented values.
