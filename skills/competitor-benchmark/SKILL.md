---
name: competitor-benchmark
description: Benchmark your company against 3–5 competitors on funding, M&A, headcount growth, hiring velocity, and recent senior hires using Enrich Layer. Use when asked to "benchmark us against competitors", "compare these companies side by side", or "how fast are our rivals growing".
---

# Competitor Benchmark

Produce a dated, side-by-side comparison matrix of your company and 3–5 competitors, followed by evidence-backed findings.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Your domain | Yes | — | e.g. `acme.example` |
| Competitor domains | Yes | — | 3–5 domains or company profile URLs |
| Focus functions | No | `(VP OR Head OR Director OR Chief)` | Boolean string for `boolean_role_search` |
| Recent-hire sample | No | 10 | `page_size` for `enrich_employee_list` |
| Include M&A/exit data | No | yes | Adds `acquisitions` and `exit_data` add-ons |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params used | Cost per company |
|---|---|---|
| `enrich_credit_balance` | — | 0 (once) |
| `enrich_company_lookup` | `company_domain` | 2 (charged on 200 even when null) — skip if a URL is given |
| `enrich_company_profile` | `url`, `funding_data="include"`, `acquisitions="include"`, `exit_data="include"`, `extra="include"` | 1 + 4 = 5 |
| `enrich_employee_count` ×3 | `url`, `use_cache="if-present"`, `coy_name_match="exclude"` (current, 1) + `at_date` (6m and 12m ago; 2 each on Growth+, 6 each on other plans) | 5 (Growth+) or 13 |
| `enrich_job_search` | `search_id`, `when="past-month"` (up to 10 jobs per call) | 2 |
| `enrich_employee_list` | `url`, `coy_name_match="exclude"`, `sort_by="recently-joined"`, `boolean_role_search`, `employment_status="current"`, `page_size` | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `boolean_role_search` (`+10`/call, `+3`/employee) → ≤ `10 + 50 + 10×16` = 220 at `page_size=10` |

**Estimate:** up to 234 credits per company on Growth+ (242 on other plans) → **~936–1,404 credits** (Growth+) or **~968–1,452** (other plans) for 4–6 companies. The `sort_by` senior-hire pull is ~220 of that; reduce `page_size` (e.g. 5 → 140) to cut it.

- Run `enrich_credit_balance` first; quote the estimate and require confirmation (always > 20 credits).
- `enrich_employee_list` returns one page per MCP call — treat recent hires as a sample, not a census.
- Lower `page_size` (e.g. 5) to cut cost; tell the user the trade-off.

## Workflow

1. Normalize all domains; dedupe; confirm 4–6 companies total (yours + 3–5).
2. Dates: `today`, `d6 = today − 182 days`, `d12 = today − 365 days` (`YYYY-MM-DD`).
3. Pre-flight `enrich_credit_balance`; quote estimate; wait for confirmation.
4. Resolve each domain via `enrich_company_lookup(company_domain=...)`. Null → mark "unresolved", exclude from matrix, note the 2 credits spent.
5. `enrich_company_profile(url=..., funding_data="include", acquisitions="include", exit_data="include", extra="include")`. Extract: `name`, `industry`, `company_size`, `founded_year`, total funding (`extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"` — individual rounds are often `null`), last round type/date, acquisitions, `exit_data[]` count, `affiliated_companies[]`, the newest dated `updates[]`, `extra.ipo_status`, `search_id`.
6. Headcount: `enrich_employee_count(url=..., employment_status="current", use_cache="if-present", coy_name_match="exclude")`, plus the same call with `at_date=d6` and `at_date=d12` (identical cache policy on all three snapshots — never mix `if-present` and `if-recent`). Growth% = (now − then)/then × 100, one decimal; null if then is 0/missing.
7. Hiring velocity: `enrich_job_search(search_id=..., when="past-month")`; retry once on HTTP 503. Open roles = `len(job)` if `< 10` and no `next_page_no`, else `"10+"` (scored as 10). Skip (null) if no `search_id`.
   **M&A rendering:** `acquisitions.acquired` is often `[]` even for prolific acquirers — show "not on file", never `0`. `acquisitions.acquired_by` is a single object or `null` (never iterate it). Surface `affiliated_companies[]` and dated `updates[]` as the corporate-activity evidence.
8. Senior hires: `enrich_employee_list(url=..., coy_name_match="exclude", sort_by="recently-joined", boolean_role_search=<focus>, employment_status="current", page_size="10")`. Strict post-filter: keep only profiles whose `experiences[]` contains an entry matching the normalized target `company_linkedin_profile_url` with `ends_at == null` (drop unrelated same-name companies and subsidiaries). Count hires whose start date falls after `d6`. Boolean rules: uppercase operators, parentheses, quoted multi-word titles.
9. Score each company 0–100: growth 6m (30), growth 12m (20), open roles per 100 employees (20), senior hires in 6m (15), funding recency ≤ 18 months (15). Normalize each component min–max across the set; missing data scores 0 and is flagged.
10. Write 3–6 findings, each citing a specific cell and its date (e.g. "Globex grew +14.1% in 6m (count as of 2026-12-15) vs our +3.0%").

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Markdown matrix (companies as columns, yours first):

| Metric | Acme (you) | Globex | Initech |
|---|---|---|---|
| Employees (now) | | | |
| 6m / 12m growth | | | |
| Open roles (past month) | | | |
| Senior hires (6m sample) | | | |
| Total funding / last round | | | |
| Acquisitions / acquired by / exits / IPO status ("not on file" when empty) | | | |
| Affiliated companies · latest dated update | | | |
| Score | | | |

Then **Findings** (bullets) and a JSON block:

```json
{"as_of": "YYYY-MM-DD", "companies": [{"name": "", "domain": "", "url": "", "employees_now": 0, "growth_6m_pct": 0.0, "growth_12m_pct": 0.0, "open_roles_past_month": "3 | 10+", "senior_hires_6m": 0, "total_funding_usd": null, "total_funding_source": "extra.total_funding_amount | partial (N undisclosed rounds)", "last_round": {"type": "", "date": ""}, "acquisitions": "not on file", "acquired_by": null, "affiliated_companies": [], "latest_update": {"posted_on": "", "summary": ""}, "exits_count": 0, "ipo_status": "", "score": 0, "missing": []}]}
```

CSV export uses the same flat keys.

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid/missing API key — stop, ask the user to reconnect. |
| 403 | Insufficient credits — stop; show balance and remaining work. |
| 404 | Company not found — drop from matrix with a note. |
| 429 | Back off 2s/4s/8s, max 3 retries; then return partial matrix. |
| 503 | Retry once; else mark the metric null with "upstream unavailable". |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Null/empty | Show "—" and list in `missing`; never estimate a value. |
