---
name: best-customer-segments
description: Joins a customer list (a file or pasted text with emails, plus spend, plan, or churn columns when you have them) to Enrich Layer company data and reports which customer segments pay the most and stay the longest — by industry, company size, country, account size, and optionally growth and funding — as a one-file HTML report, then turns the best segment into a search you can run to find more companies like it. Use when a SaaS team asks "who are our best customers", "which segments churn", "what should our ICP be", "where does our revenue come from", or "segment report".
---

# Best Customer Segments

Give it the customer list you already have, as a file or pasted straight into the chat. With a spend, plan, or churn column you get a report that shows which kinds of customers are worth the most, which leave, and what your ideal customer profile looks like based on your own data. With emails only it still runs, ranking segments by how many customers and accounts they hold. It works with whatever columns are there and never asks for more.

> **Reading the results:** segments describe patterns in your list, not causes. Small segments are hidden or marked, and every figure shows how many customers it is based on. Analysis is at company level; no person-level data is looked up.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `customers` | Yes | — | A file or pasted text with customer emails or domains, in any layout. Spend, plan, and churn columns are picked up automatically when present; never ask the user for columns that are missing. |
| `revenue_column` | No | auto-detect | Numeric spend per customer (a column named like spend, revenue, amount, total, MRR, ARR or LTV). |
| `churn_column` | No | auto-detect | Churned / active flag, or a cancel date. |
| `plan_column` | No | auto-detect | Plan or tier name. |
| `max_companies` | No | `"50"` | Work-email domains to enrich, taken in order of revenue (or users when there is no revenue column). |
| `depth` | No | `basic` | `basic` = industry, size, country, type. `growth` adds 12-month headcount change and funding. |
| `company_data` | No | — | Company rows from an earlier `customer-base-profile` run (`row_level=true`); reused at 0 credits. |
| `min_segment_size` | No | `5` | Segments with fewer accounts are not ranked. |
| `preview_matches` | No | `"0"` | Opt-in: number of new companies (1–10) to list that match the best segment. |
| `report` | No | `best-customer-segments.html` | Output path of the HTML report; `none` returns Markdown and JSON only. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`. Every parameter value is passed as a string.

| Tool | Credits | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight. |
| `enrich_disposable_email` | 0 (about 2 calls per 30 s) | Free / disposable check for domains not on the local list. |
| `enrich_company_lookup(enrich_profile="enrich")` | 2 + 1 = 3 (charged on 200 even on null) | `basic`: company firmographics per domain. |
| `enrich_company_lookup(enrich_profile="skip")` | 2 (charged on null) | `growth`: resolve the domain to a company URL. |
| `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` | 3 | `growth`: firmographics plus funding. |
| `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` | 1 now; `at_date` 2 (Growth+) / 6 (other plans) | `growth`: 12-month headcount change. |
| `enrich_company_search(enrich_profiles="enrich")` | 3 + 1 = 4 per company returned | Opt-in `preview_matches`. |

- **Companies:** `basic` = `3 × C`; `growth` = `8 × C` (Growth+) / `12 × C` (other plans). 50 companies = **150**, or **400 / 600** with `growth`. Companies supplied in `company_data` cost 0.
- **Preview:** `4 × preview_matches` (5 companies = 20).
- A call can be charged less than its listed cost when optional data is empty; quote the listed cost.
- Company responses can be large. If your client truncates tool output, read from the full response and check it is the company you asked for.
- Quote the total after `enrich_credit_balance` (both plan tiers when `depth="growth"`) and wait for confirmation. Report **spent** as the sum of per-call charges.

## Workflow

1. **Read the input (0 credits).** Accept the input in whatever form it arrives: an uploaded CSV or spreadsheet, rows pasted from a spreadsheet (tab-separated), a comma- or semicolon-separated list, one email per line, `Name <email>` entries copied from a mail client, or free text with emails in it. With no header row, find emails by pattern, take text next to an email as the name, and a number on the same line as spend (strip currency symbols and thousands separators). A bare domain or website counts as one customer at that company. If only part of the input can be read, use that part and say how many lines were skipped. In tabular input, find the email or domain column and any spend, plan, and churn columns; state in one line which were used and carry on without asking. Dedupe customers. With no metric column at all, run in **count mode**: every "revenue" figure below is replaced by customers and accounts, the index is share of customers, and the report says once that adding a spend column would rank segments by revenue.
2. **Triage (0 credits).** Classify each email domain as `work`, `free`, or `disposable` from a local list; check an unknown domain with `enrich_disposable_email(email=<one address at that domain>)` only when it is selected for paid enrichment, once per domain, spaced to the rate limit (on HTTP 429, or beyond 10 checks, treat as `work`, mark `unchecked`). Group work emails into accounts by domain and add up revenue and users per account.
3. **Free segments (0 credits).** Before any paid call, compare the metrics by email type (work vs free) and by account size (`1 user`, `2–4`, `5+`). Show this table first.
4. **Pre-flight.** `enrich_credit_balance()`; quote the estimate; state how much of total revenue (or customers) the selected `max_companies` accounts cover; confirm.
5. **Enrich accounts** not already in `company_data` (rows marked `unresolved` or `uncertain` there are not looked up again).
   - `basic`: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → `{url, profile, last_updated}`; read `profile.website`, `industry`, `company_size` (a `[min, max]` pair; `max` may be null), `hq.country`, `company_type`, `founded_year`.
   - `growth`: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")` (skip it when the company URL is already known), `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")`, then `enrich_employee_count(url=<company url>, use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<company url>, at_date=<today − 12 months>, use_cache="if-present", coy_name_match="exclude")`. Read `verified_employee_count` from each count. Total raised = `extra.total_funding_amount` first; latest round = the newest dated `funding_data[]` entry; none → "no funding on file".
   - A null lookup is charged: mark the account `unresolved`, never retry, and keep it in an "unknown" segment so totals still add up. Identity check: read `profile.website` (it may lack a scheme — add `https://`), lower-case the host and drop `www.`. Accept the company only when the host equals the domain and the path is empty or `/`. A subdomain or a deeper path (a regional or sub-brand page) is `uncertain`: keep the account in the "unknown" segment, list it, and do not spend further credits on it.
6. **Bucket (0 credits).** Size from `company_size_on_linkedin` when present, else from `company_size`: `1–10`, `11–50`, `51–200`, `201–1,000`, `1,001–5,000`, `5,001+`. Growth: `shrinking` (< −5%), `flat`, `growing` (+5% to +25%), `fast-growing` (> +25%), `n/a`. Funding: `no funding on file`, `last round > 24 months ago`, `last round ≤ 24 months ago`. Keep `industry` and `hq.country` as returned.
7. **Score segments.** Company dimensions are scored per account over the enriched accounts (the "unknown" segment included, so totals add up); the 0-credit table in Step 3 is scored per customer over the whole export. For each value of each dimension compute:
   - accounts and customers;
   - share of revenue = segment revenue ÷ revenue of all scored accounts;
   - average revenue per account, and revenue index = that average ÷ the average across all scored accounts (1.0 = average);
   - churn rate = churned customers ÷ customers in the segment, and retention index = (1 − segment churn) ÷ (1 − overall churn).
   Then score the two-way combinations of industry × size the same way. Rank only segments with at least `min_segment_size` accounts; mark those under 20 accounts "small sample". Never rank on a metric the export does not contain.
8. **Name the best and worst.** Candidates are ranked company segments, never "unknown". Best = highest revenue index among those with retention index ≥ 1.0 (revenue only, or retention only, when one metric is missing). If that segment's revenue index is below 1.0, say "no segment clearly beats the average" and show the top segment by revenue and the top by retention separately. Also list the segment that churns most and the segment with the largest revenue share. Write each as one sentence with its numbers and its base.
9. **Ideal customer profile.** Express the best segment as filters: industry, employee range, country, and (with `growth`) growth and funding bucket. Give the hand-off: `icp-account-list` with those filters, or `lookalike-accounts` with the 3–5 highest-revenue accounts in the segment as seeds (with fewer than 3, offer `icp-account-list` only).
10. **Opt-in preview** (`preview_matches` > 0, quoted separately): `enrich_company_search(industry=<industry>, country=<country>, employee_count_min=<min>, employee_count_max=<max>, page_size=<preview_matches>, enrich_profiles="enrich")`. Each result is `{linkedin_profile_url, profile, last_updated}`. Drop results whose `hq.country` differs (the filter matches any office) and any company whose website domain is already in the customer list. The industry filter matches broadly: show each result's own `industry` and flag those that differ. An empty result is "no matches returned", not proof that none exist.
11. **Build the report.** One HTML file with inline CSS only (no CDN, no external fonts or scripts): header with list size, run date and coverage; headline numbers (customers, accounts, total revenue, overall churn); the best / worst / largest sentences; one horizontal bar chart per dimension (bar = revenue index, with accounts, average revenue and churn beside it); the industry × size table; the ideal customer profile box; and a "How to read this" note (patterns not causes, sample sizes, unresolved share). HTML-escape all text and include no person-level rows. Stamp the run date. Never invent a figure the export or the API did not provide.

## Output Format

```markdown
## Best Customer Segments — 840 customers, 310 accounts — run 2026-12-18
Credits: quoted 150, spent 147 (sum of per-call charges) · 50 accounts enriched, covering 72% of revenue

### Before enrichment (0 credits)
| Segment | Customers | Avg revenue | Churn | Revenue index |
|---|---|---|---|---|
| Work email | 520 | 310 | 9% | 1.4 |
| Free email | 320 | 95 | 24% | 0.4 |

### By company size — 47 of 50 accounts resolved
| Size | Accounts | Share of revenue | Avg revenue / account | Churn | Revenue index | Note |
|---|---|---|---|---|---|---|
| 51–200 | 14 | 38% | 2,900 | 4% | 1.8 | small sample |
| 11–50 | 19 | 22% | 1,200 | 11% | 0.8 | small sample |

### By industry
| Industry | Accounts | Share of revenue | Avg revenue / account | Churn | Revenue index | Note |
|---|---|---|---|---|---|---|
| Financial Services | 9 | 31% | 3,600 | 0% | 2.2 | small sample |

### Findings
- **Best:** 51–200 person financial-services companies pay 2.2× the average and none churned (9 accounts).
- **Churns most:** free-email customers, 24% churn (320 customers).
- **Largest:** software companies, 41% of revenue (17 accounts).

### Ideal customer profile
Industry: Financial Services · Employees: 51–200 · Country: US
Next: `icp-account-list` with these filters, or `lookalike-accounts` seeded with acme.example, globex.example, initech.example.
```

Plus `best-customer-segments.html` (the same content as a report with bar charts) and JSON:

```json
{"as_of": "YYYY-MM-DD", "customers": 0, "accounts": 0, "metrics_used": {"revenue": "", "churn": "", "plan": ""}, "coverage": {"enriched": 0, "resolved": 0, "revenue_share": 0}, "segments": [{"dimension": "industry|size|country|growth|funding|email_type|account_size|industry_x_size", "value": "", "accounts": 0, "customers": 0, "revenue_share": 0, "avg_revenue": 0, "churn_rate": null, "revenue_index": 0, "retention_index": null, "note": "ranked|small sample|below minimum"}], "best": {}, "worst": {}, "icp": {"industry": "", "employee_count_min": "", "employee_count_max": "", "country": "", "seed_domains": []}, "preview": [], "report_path": "best-customer-segments.html", "credits": {"quoted": 0, "spent": 0}}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop and report on the accounts enriched so far with credits spent. |
| 404 / null company lookup | Mark the account `unresolved` (charged); do not retry; keep it in the "unknown" segment. |
| 429 on `enrich_disposable_email` | Treat the domain as `work`, mark `unchecked`, continue. Other tools: back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once after a pause, then mark the account `unavailable`. |
| No metric column found | Do not stop or ask: run in count mode and note that a spend column would add revenue ranking. |
| Only one metric present | Rank on that metric alone and say which one is missing. |
| No segment reaches `min_segment_size` | Show the tables without a "best" segment and suggest enriching more accounts. |
| Only free emails in the list | Report the 0-credit tables only; company segments are not possible. |
| Empty preview search | "no matches returned"; suggest widening the employee range or dropping the country. |
