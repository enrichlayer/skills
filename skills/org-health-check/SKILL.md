---
name: org-health-check
description: Produce an organizational health scorecard for a company — 18-month headcount curve, funding context, hiring activity, and opt-in verified leadership turnover — with a plain-language verdict. Use when asked "is X healthy", "org health", "are they shrinking", "should a candidate join X", or "company due diligence on headcount".
---

# Org Health Check

Score a company's organizational health from dated Enrich Layer headcount, funding, and job-posting data, with an opt-in leadership-departure check.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `example.com`) or LinkedIn company URL (skips the lookup) |
| `company_name` | No | none | Improves lookup |
| `include_leadership_moves` | No | `false` | Opt-in sorted, enriched leadership-leaver slice (+230 credits) |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Domain → URL (skipped for a URL input) |
| `enrich_company_profile` | 1 base, `funding_data="include"` +1 | Funding + `search_id` |
| `enrich_employee_count` | Always `use_cache="if-present"` + `coy_name_match="exclude"` (omitting `use_cache` returns HTTP 400 on `if-recent` accounts): 1 today + 3 `at_date` snapshots (2 each on Growth+, 6 each on other plans) | 18m / 12m / 6m / today curve = 7 credits (Growth+) or 19 (other plans) |
| `enrich_employee_list` | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles="enrich"` (`+1`/employee) + `boolean_role_search` (`+10`/call, `+3`/employee); **one page per MCP call** | Leadership leavers — opt-in only |
| `enrich_job_search` | 2 per page | Open roles posted in the past month: `len(job)`, or `"10+"` when `next_page_no` is present. (The job-count endpoint is excluded — it returned `0`/503 live.) |

Estimate (default): lookup 2 + profile 2 + curve 7 (Growth+; 19 on other plans) + jobs 2 → **13 credits on Growth+ / 25 on other plans** (2 less for a URL input). Opt-in `include_leadership_moves=true` adds 230 (`10 + 50 + 10×17`, one sorted, enriched page of 10). Joiner/leaver lists are not pulled: a 10/10 page saturates for any company over ~200 people, so the ratio is a constant — use `talent-flow-report` for movement. Confirm when > 20.

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. If a LinkedIn company URL was given, use it directly. Otherwise `enrich_company_lookup(company_domain=..., company_name=..., enrich_profile="skip")`; if null, stop (credit spent).
3. `enrich_company_profile(url=..., funding_data="include")` → last round date/type, total raised, `search_id`.
4. Headcount curve: `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", at_date=...)` for today − 18m, today − 12m, today − 6m (YYYY-MM-DD), plus `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present")` for today (no `at_date`). Use the same cache policy for all four points. Compute 6-month deltas and the 18-month change %.
5. Leadership (opt-in `include_leadership_moves=true` only): `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="past", sort_by="recently-left", boolean_role_search="VP OR (Vice AND President) OR Chief OR Head OR Director", enrich_profiles="enrich", page_size="10")`. Keep only people whose `experiences[]` contain the target's normalized `company_linkedin_profile_url` with a leadership title and `ends_at` within 12 months. **Mandatory:** drop anyone who still has ANY `experiences[]` entry at the target company URL with `ends_at == null` — "past" lists include current employees after internal moves (4 of 10 live). Clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"` — do not count it as a leave. Report the count next to current headcount (leaders left per 100 employees) so it is size-normalised. Joiner/leaver movement is owned by `talent-flow-report`; this skill does not pull joiner/leaver lists.
6. Hiring: if `search_id` exists, `enrich_job_search(search_id=..., when="past-month")`; retry once on 503. `jobs_past_month = len(job)`, reported as `"10+"` when `next_page_no` is present; on repeated 503 or no `search_id`, mark `hiring=unknown`.
7. **Scorecard (0–100)** — default weights (with `include_leadership_moves=true` in brackets):
   - Headcount trend 40 [35]: 18m change > +15% → full; 0..15% → ⅔; −10..0% → ⅓; < −10% → 0.
   - Momentum 25 [20]: latest 6m delta ≥ prior 6m delta → full, else ⅓.
   - Leadership stability — [15]: ≤ 1 verified leader left per 100 employees in 12m → 15; ≤ 3 → 8; more → 0.
   - Hiring activity 15 [10]: `jobs_past_month` > 0 (or `"10+"`) → full; 0 → 0; unknown → half.
   - Funding recency 20 [20]: last round ≤ 24 months → 20; older or none → 6.
8. Verdict: ≥75 "Healthy", 50–74 "Stable with watch-outs", 30–49 "Under strain", < 30 "Contracting". Cite the 2–3 strongest data points and always add the caveat: "verified headcount can lag announced layoffs".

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
{"company":{"url":"","domain":""},"headcount":[{"at_date":"YYYY-MM-DD","count":0}],"leadership_moves_checked":false,"leaders_left_12m":null,"jobs_past_month":null,"funding":{"last_round_type":null,"last_round_date":null},"score":0,"verdict":"","caveats":["verified headcount can lag announced layoffs"],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits insufficient — drop the leadership slice first.
- **Leaver still has an active entry at the company**: drop it — internal move, not a departure.
- **404**: company not found — ask for URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once; else partial scorecard with missing metrics marked `unknown`.
- **Null lookup / null count at a date**: record `null` and re-weight remaining metrics; never interpolate invented values.
