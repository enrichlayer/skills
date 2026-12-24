---
name: best-customer-segments
description: Joins a customer list (a file or pasted text with emails, plus spend, plan, or churn columns when you have them) to Enrich Layer company data and reports which customer segments pay the most and stay the longest — by industry, company size, country, account size, and optionally headcount growth and funding — as a one-file HTML report, then turns the best segment into an ideal customer profile with seed accounts and an opt-in preview of similar companies drawn from those seeds. Use when a SaaS team asks "who are our best customers", "which segments churn", "what should our ICP be", "where does our revenue come from", or "segment report".
---

# Best Customer Segments

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Give it the customer list you already have, as a file or pasted straight into the chat. With a spend, plan, or churn column you get a report that shows which kinds of customers are worth the most, which leave, and what your ideal customer profile looks like based on your own data. With emails only it still runs, ranking segments by how many customers and accounts they hold. It works with whatever columns are there and never asks for more.

> **Reading the results:** segments describe patterns in your list, not causes. Small segments are hidden or marked, and every figure shows how many customers it is based on. Analysis is at company level; no person-level data is looked up.

> **On v3:** filtered company search (by industry, size and country) is not available yet, so new matching companies are previewed from the `similarCompanies[]` of your best-segment accounts, not from a search of the whole market.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `customers` | Yes | — | A file or pasted text with customer emails or domains, in any layout. Spend, plan, and churn columns are picked up automatically when present; never ask the user for columns that are missing. |
| `revenue_column` | No | auto-detect | Numeric spend per customer (a column named like spend, revenue, amount, total, MRR, ARR or LTV). |
| `churn_column` | No | auto-detect | Churned / active flag, or a cancel date. |
| `plan_column` | No | auto-detect | Plan or tier name. |
| `max_companies` | No | `50` | Work-email domains to enrich, taken in order of revenue (or users when there is no revenue column). |
| `depth` | No | `basic` | `basic` = industry, size, country, type. `growth` adds 12-month headcount change and funding. |
| `company_data` | No | — | Company rows from an earlier `customer-base-profile` run (`row_level=true`); reused at 0 credits. |
| `min_segment_size` | No | `5` | Segments with fewer accounts are not ranked. |
| `preview_matches` | No | `0` | Opt-in: number of new companies (1–10) to list that resemble the best segment, taken from its accounts' `similarCompanies[]`. |
| `report` | No | `best-customer-segments.html` | Output path of the HTML report; `none` returns Markdown and JSON only. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed as numbers, sections as `"include"`.

| Tool | Credits | Used for |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | Resolve each customer domain to a company profile URL. |
| `enrichlayer_company_enrich(url=<company url>)` | 1 (+9 if fetched live) | `basic`: firmographics per account. |
| `enrichlayer_company_enrich(url=<company url>, funding="include")` | 1 + 1 when funding is on file = up to 2 (+9 if fetched live) | `growth`: firmographics, headcount history, growth metrics and funding in one call. |
| `enrichlayer_company_enrich(url=<candidate url>)` | 1 (+9 if fetched live) | Opt-in `preview_matches`: verify each candidate before listing it. |

- **Companies:** `basic` = `1 × C`; `growth` = up to `2 × C`. 50 companies = **50**, or up to **100** with `growth`. Domains that resolve to no company cost 0 (the logo search is free and no profile is fetched). Companies supplied in `company_data` cost 0.
- **Preview:** `1 × preview_matches` (5 companies = 5). Candidates come from profiles already fetched, at 0 credits.
- **Worst case:** +9 per profile that has to be fetched live (not looked up in the last 30 days): 50 `basic` accounts = up to **500**, `growth` up to **550**; a 5-company preview up to **50**. Quote the stored-copy estimate and name the worst case.
- 404s and errors are not charged. Every answer carries `creditCost`; report **spent** as the sum of `creditCost` across the run.
- `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate and wait for confirmation; never state a balance you have not read with `enrichlayer_credits_check`.
- An answer is at most 24,000 bytes. A list left out of `data` is named in `more` with a `cursor`; do not page it with `enrichlayer_results_more` (each page is charged like the profile). A missing field means "not on file".

## Workflow

1. **Read the input (0 credits).** Accept the input in whatever form it arrives: an uploaded CSV or spreadsheet, rows pasted from a spreadsheet (tab-separated), a comma- or semicolon-separated list, one email per line, `Name <email>` entries copied from a mail client, or free text with emails in it. With no header row, find emails by pattern, take text next to an email as the name, and a number on the same line as spend (strip currency symbols and thousands separators). A bare domain or website counts as one customer at that company. If only part of the input can be read, use that part and say how many lines were skipped. In tabular input, find the email or domain column and any spend, plan, and churn columns; state in one line which were used and carry on without asking. Dedupe customers. With no metric column at all, run in **count mode**: every "revenue" figure below is replaced by customers and accounts, the index is share of customers, and the report says once that adding a spend column would rank segments by revenue.
2. **Triage (0 credits).** Classify each email domain as `work`, `free`, or `disposable` from a local list of well-known consumer and disposable providers. Treat unknown domains as `work`; a domain that resolves to no company in Step 5 lands in the "unknown" segment. Do not call `enrichlayer_contact_validate` per domain: it costs 1 credit and adds nothing to the segments. Group work emails into accounts by domain and add up revenue and users per account.
3. **Free segments (0 credits).** Before any paid call, compare the metrics by email type (work vs free) and by account size (`1 user`, `2–4`, `5+`). Show this table first.
4. **Quote and confirm.** Quote the stored-copy estimate and the live-fetch worst case; state how much of total revenue (or customers) the selected `max_companies` accounts cover; wait for confirmation.
5. **Enrich accounts** not already in `company_data` (rows marked `unresolved` or `uncertain` there are not looked up again).
   - **Resolve (0 credits):** `enrichlayer_company_logo_search(q=<domain>)`. Keep the match whose `domain.resolved` equals the domain (lower-case, drop `www.`). No exact match → mark the account `unresolved` (or `uncertain` when only a subdomain or a related domain matches), keep it in the "unknown" segment so totals still add up, and spend nothing on it.
   - `basic`: `enrichlayer_company_enrich(url=<linkedinUrl of the match>)`. Read `industries[]` (the entry with `primary: true`), `companySize.range` (`[min, max]`; `max` is null for 10,001+), `location.country` (the `type: "hq"` location), `companyType`, `foundedYear`, `websiteUrl`, `meta.updatedAt`.
   - `growth`: `enrichlayer_company_enrich(url=<linkedinUrl of the match>, funding="include")`. Also read:
     - **12-month headcount change:** from `companySize.employeeCountOverTime[]`, take the newest point and the point nearest today − 12 months; use them only when that older point is within 2 months of the target date, and show both points' own dates. Never interpolate. Without such a point, use `headcountGrowthMetrics.annualGrowthRate` (with its `lastComputedAt`); with neither, growth is `n/a`.
     - **Funding:** latest round = `funding.summary.lastRoundDate` (else the newest `funding.rounds[].announcedDate`); no `funding` in the answer → "no funding on file".
   - **Identity check:** read `websiteUrl` (it may lack a scheme — add `https://`), lower-case the host and drop `www.`. Accept the company only when the host equals the domain and the path is empty or `/`. A subdomain or a deeper path (a regional or sub-brand page) is `uncertain`: keep the account in the "unknown" segment, list it, and spend no further credits on it.
   - A 404 is free: mark the account `unresolved`, do not retry.
6. **Bucket (0 credits).** Size from `companySize.range`: `1–10`, `11–50`, `51–200`, `201–1,000`, `1,001–5,000`, `5,001+` (put a range that spans two buckets in the one holding its minimum). Growth: `shrinking` (< −5%), `flat`, `growing` (+5% to +25%), `fast-growing` (> +25%), `n/a`. Funding: `no funding on file`, `last round > 24 months ago`, `last round ≤ 24 months ago` (a year-only date is approximate). Keep the primary industry and `location.country` as returned.
7. **Score segments.** Company dimensions are scored per account over the enriched accounts (the "unknown" segment included, so totals add up); the 0-credit table in Step 3 is scored per customer over the whole export. For each value of each dimension compute:
   - accounts and customers;
   - share of revenue = segment revenue ÷ revenue of all scored accounts;
   - average revenue per account, and revenue index = that average ÷ the average across all scored accounts (1.0 = average);
   - churn rate = churned customers ÷ customers in the segment, and retention index = (1 − segment churn) ÷ (1 − overall churn).
   Then score the two-way combinations of industry × size the same way. Rank only segments with at least `min_segment_size` accounts; mark those under 20 accounts "small sample". Never rank on a metric the export does not contain.
8. **Name the best and worst.** Candidates are ranked company segments, never "unknown". Best = highest revenue index among those with retention index ≥ 1.0 (revenue only, or retention only, when one metric is missing). If that segment's revenue index is below 1.0, say "no segment clearly beats the average" and show the top segment by revenue and the top by retention separately. Also list the segment that churns most and the segment with the largest revenue share. Write each as one sentence with its numbers and its base.
9. **Ideal customer profile.** Express the best segment as filters: industry, employee range, country, and (with `growth`) growth and funding bucket. Give the 3–5 highest-revenue accounts in the segment as seeds. Hand-off: `lookalike-accounts` with those seeds, or `icp-account-list` with these filters applied to a company list the user supplies (filtered company search is not available on v3 yet). With fewer than 3 seed accounts, offer `icp-account-list` only.
10. **Opt-in preview** (`preview_matches` > 0, quoted separately). v3 has no filtered company search, so this step does not search the market. Instead:
    - Pool `similarCompanies[]` from the seed accounts' profiles already fetched in Step 5 (0 credits). If a seed's list was left out of `data` (named in `more`), skip it rather than page it.
    - Drop candidates whose domain or URL is already in the customer list, and those whose `location.rawLocationString` or `industries[]` plainly contradict the ICP country or industry.
    - Verify up to `preview_matches` candidates with `enrichlayer_company_enrich(url=<candidate url>)` and keep those whose `companySize.range` overlaps the ICP employee range and whose `location.country` matches. Show each result's own primary industry and flag those that differ.
    - Label the list "similar to your best accounts", not "all companies matching the ICP". Fewer verified matches than asked → show what passed; none → "no similar companies passed the filters".
11. **Build the report.** One HTML file with inline CSS only (no CDN, no external fonts or scripts): header with list size, run date and coverage; headline numbers (customers, accounts, total revenue, overall churn); the best / worst / largest sentences; one horizontal bar chart per dimension (bar = revenue index, with accounts, average revenue and churn beside it); the industry × size table; the ideal customer profile box; and a "How to read this" note (patterns not causes, sample sizes, unresolved share, the oldest `meta.updatedAt` used). HTML-escape all text and include no person-level rows. Stamp the run date. Never invent a figure the export or the API did not provide.

## Output Format

```markdown
## Best Customer Segments — 840 customers, 310 accounts — run 2026-12-18
Credits: quoted 50 (worst case 500 if every profile is fetched live), spent 47 (sum of creditCost) · 50 accounts selected, 47 resolved, covering 72% of revenue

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
Seeds: acme.example, globex.example, initech.example
Next: `lookalike-accounts` with these seeds, or `icp-account-list` with these filters on a company list you supply.
```

Plus `best-customer-segments.html` (the same content as a report with bar charts) and JSON:

```json
{"as_of": "YYYY-MM-DD", "customers": 0, "accounts": 0, "metrics_used": {"revenue": "", "churn": "", "plan": ""}, "coverage": {"enriched": 0, "resolved": 0, "revenue_share": 0}, "segments": [{"dimension": "industry|size|country|growth|funding|email_type|account_size|industry_x_size", "value": "", "accounts": 0, "customers": 0, "revenue_share": 0, "avg_revenue": 0, "churn_rate": null, "revenue_index": 0, "retention_index": null, "note": "ranked|small sample|below minimum"}], "best": {}, "worst": {}, "icp": {"industry": "", "employee_count_min": 0, "employee_count_max": 0, "country": "", "seed_domains": []}, "preview": [{"name": "", "url": "", "industry": "", "employee_range": [0, 0], "country": "", "source": "similarCompanies of <seed domain>", "updated_at": ""}], "report_path": "best-customer-segments.html", "credits": {"quoted": 0, "worst_case": 0, "spent": 0}}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (for example a malformed company URL) — fix the call once; otherwise mark the account `unresolved`. Not charged. |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop and report on the accounts enriched so far with credits spent. |
| 404 / no logo match | Mark the account `unresolved` (free); do not retry; keep it in the "unknown" segment. |
| 409 | A fresh copy could not be fetched and the stored one is older than allowed — repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the account with its data age, or mark it `unavailable`. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries, then mark the account `unavailable`. |
| 5xx | Retry once after a pause, then mark the account `unavailable`. |
| No metric column found | Do not stop or ask: run in count mode and note that a spend column would add revenue ranking. |
| Only one metric present | Rank on that metric alone and say which one is missing. |
| No segment reaches `min_segment_size` | Show the tables without a "best" segment and suggest enriching more accounts. |
| Only free emails in the list | Report the 0-credit tables only; company segments are not possible. |
| Preview asked for | Say filtered company search is not available on v3 yet and that the preview comes from the seeds' `similarCompanies[]`; never guess company names or URLs to fill it. |
