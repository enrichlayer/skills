---
name: customer-base-profile
description: Turns a customer list (a file or pasted text with emails, and names and spend when you have them) into an aggregate profile of who your customers are — work vs personal email mix, accounts with several users, company industry, size, country, growth and funding for business customers, and location, seniority, job function and education for the people behind the emails — delivered as a shareable one-file HTML report with charts and plain-words findings. Use when a SaaS team asks "who are our customers", "profile my user base", "what kinds of companies sign up", "where are our users", or "break down my customer list", or "customer report".
---

# Customer Base Profile

Give it the customer list you already have, as a file or pasted straight into the chat — emails are enough; names and a spend column are used when present, and nothing else is asked for — and get back a report on your customer base as a whole: charts, counts and shares, and the findings in plain words — not a row-by-row export. Free and disposable addresses are sorted out at 0 credits before anything is paid for.

> **Privacy guardrail:** only run this on emails you are allowed to process for analytics. Output is aggregate by default, groups of people smaller than `min_group_size` are shown as `<5`, and the skill never reports birth date, gender, personal phone numbers, or personal emails. Income is not available from Enrich Layer and is never estimated; seniority is shown instead and labelled as a proxy.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `customers` | Yes | — | A file or pasted text containing customer emails, in any layout. A name column (or first / last name) and a spend column are picked up automatically when present. Never ask the user for columns that are missing. |
| `max_companies` | No | `"25"` | Work-email domains to enrich, taken in order of spend per domain when a spend column exists, else users per domain. |
| `depth` | No | `basic` | `basic` = industry, size, country, type, founding year. `growth` adds 12-month headcount change and funding. |
| `people_sample` | No | `"25"` | Emails to resolve to a person (random sample across work and personal emails). `"0"` turns the people side off. |
| `include_interests` | No | `false` | Opt-in: adds person industry and interests (often not on file). |
| `min_group_size` | No | `5` | Smaller groups of people are reported as `<5`. |
| `row_level` | No | `false` | `true` also returns one row per enriched company (never per person). |
| `report` | No | `customer-base-profile.html` | Output path of the HTML report; `none` returns Markdown and JSON only. |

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
| `enrich_reverse_email(lookup_depth="superficial", enrich_profile="enrich")` | 3 + 1 = 4 on a match; 0 when no match | Person behind an email. |
| `enrich_person_lookup(similarity_checks="skip", enrich_profile="enrich")` | 2 + 1 = 3 on a match; 0 when no match | Fallback by name and company domain when the email finds nobody. |
| `enrich_person_profile(extra="include", use_cache="if-present")` | 2 | Opt-in `include_interests`. |

- **Companies:** `basic` = `3 × C`; `growth` = `8 × C` (Growth+) / `12 × C` (other plans). 25 companies = **75**, or **200 / 300** with `growth`.
- **People:** at most `4 × P` (`6 × P` with `include_interests`). 25 people = at most **100**; unmatched emails cost 0.
- A call can be charged less than its listed cost when optional data is empty; quote the listed cost.
- Company responses can be large. If your client truncates tool output, read from the full response and check it is the company you asked for.
- **Default run (25 companies `basic`, 25 people):** at most **175 credits**. Quote the total after `enrich_credit_balance` (both plan tiers when `depth="growth"`) and wait for confirmation. Report **spent** as the sum of per-call charges.

## Workflow

1. **Read the input (0 credits).** Accept the input in whatever form it arrives: an uploaded CSV or spreadsheet, rows pasted from a spreadsheet (tab-separated), a comma- or semicolon-separated list, one email per line, `Name <email>` entries copied from a mail client, or free text with emails in it. With no header row, find emails by pattern, take text next to an email as the name, and a number on the same line as spend (strip currency symbols and thousands separators). A bare domain or website counts as one customer at that company. If only part of the input can be read, use that part and say how many lines were skipped. In tabular input, find the email column, and if present a name column (full name, or first and last) and a spend column (a numeric column named like spend, revenue, amount, total, MRR, ARR or LTV). State in one line which columns were used and carry on; a missing name or spend column is never a reason to stop or ask. Trim, lower-case, and dedupe emails (adding up spend for duplicates); drop malformed ones and count them.
2. **Triage (0 credits).** Classify each domain as `free` (gmail.com, outlook.com, yahoo.com, icloud.com, …), `disposable`, or `work` from a local list. Check an unknown domain with `enrich_disposable_email(email=<one address at that domain>)` only when it is about to be paid for (a domain selected in Step 5 or an email drawn in Step 6), once per domain, most users first, spaced to the rate limit; cache the verdict. On HTTP 429, or beyond 10 checks in a run, treat the domain as `work` and mark it `unchecked`. All other unknown domains are counted as `work (unchecked)`. Disposable addresses are counted and never enriched.
3. **Account rollup (0 credits).** Group work emails by domain: users per domain (and spend per domain when available), number of domains, and the share of customers on multi-user domains (2+ users). This table costs nothing and is always shown.
4. **Pre-flight.** `enrich_credit_balance()`; quote the estimate for the chosen `max_companies`, `depth`, and `people_sample`; state what share of work-email customers the selected domains cover; confirm.
5. **Companies.** Take the top `max_companies` domains by spend when available, else by user count (ties in alphabetical order).
   - `basic`: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`. The response is `{url, profile, last_updated}`; read `profile.name`, `website`, `industry`, `company_size` (a `[min, max]` pair; `max` may be null), `hq.country`, `company_type`, `founded_year`.
   - `growth`: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")` (skip it when the company URL is already known from this run), then `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")`, then `enrich_employee_count(url=<company url>, use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<company url>, at_date=<today − 12 months>, use_cache="if-present", coy_name_match="exclude")`. Read `verified_employee_count` from each count; growth % = (now − then) / then. Total raised = `extra.total_funding_amount` first; latest round = the newest `funding_data[]` entry by `announced_date` (`{day, month, year}`; skip undated ones); none → "no funding on file", never `0`.
   - A null lookup is charged: mark the domain `unresolved` and never retry it. Identity check: read `profile.website` (it may lack a scheme — add `https://`), lower-case the host and drop `www.`. Accept the company only when the host equals the domain and the path is empty or `/`. A subdomain or a deeper path (a regional or sub-brand page) is `uncertain`: leave it out of the tables, list it, and do not spend further credits on it.
   - Take `industry` from one endpoint only within a run, because the two endpoints can label the same company differently.
6. **People.** Draw `people_sample` emails at random from work and free emails in proportion to their counts. `enrich_reverse_email(email=<email>, lookup_depth="superficial", enrich_profile="enrich")` each. No match is an HTTP 200 with `linkedin_profile_url: null` and no `profile` (0 credits); when that row has a name and a work email, try once more with `enrich_person_lookup(first_name=<first>, last_name=<last>, company_domain=<domain>, similarity_checks="skip", enrich_profile="enrich")` and keep the result only if the profile's current employer is that company. From a match read `country`, `state`, `city`, the current `experiences[]` entry (`ends_at == null`) for title and employer, and `education[]`. Never quote `summary`. If `include_interests=true`: `enrich_person_profile(profile_url=<profile url>, extra="include", use_cache="if-present")` and read only `industry` and `interests`.
7. **Classify (0 credits).**
   - *Company size:* `1–10`, `11–50`, `51–200`, `201–1,000`, `1,001–5,000`, `5,001+` from `company_size_on_linkedin` when present, else from `company_size`.
   - *Growth (12 months):* `shrinking` (< −5%), `flat` (−5% to +5%), `growing` (+5% to +25%), `fast-growing` (> +25%), `n/a`.
   - *Company age:* `under 5 years`, `5–10 years`, `over 10 years`, `not on file` from `founded_year`.
   - *Funding:* `no funding on file`, `funded, last round > 24 months ago`, `funded, last round ≤ 24 months ago`.
   - *Seniority (from the current title):* `founder / C-level`, `VP / head`, `director`, `manager`, `individual contributor`, `student / intern`, `unclear`.
   - *Function (from the current title):* engineering, product, design, data, marketing, sales, customer success, operations, finance, HR, IT / security, other.
   - *Education:* highest degree on file — `doctorate`, `master's`, `bachelor's`, `other / not on file`.
8. **Aggregate.** For every dimension report count and share of the enriched group, weighting company dimensions by companies, by customers (users at those domains), and by share of spend when a spend column exists. Names are used only for matching and never appear in the output. In the people tables, replace any group below `min_group_size` with `<5`; company tables show every count. State the base for each table ("23 of 25 companies resolved, covering 61% of work-email customers"; "14 of 25 sampled people matched"). People shares come from a sample of matched emails: call them estimates and say that people with public professional profiles are over-represented.
9. **Findings and next steps.** Write 3–5 findings in plain words, each with the number behind it ("44% of business customers work at software companies"; with spend, "companies with 51–200 employees are 35% of accounts but 58% of spend"), then name the two or three most common customer types. For tech-stack questions point to `tech-adoption-signals`; to find more companies like the top segment, `lookalike-accounts` or `icp-account-list`; to see which segment pays and stays, `best-customer-segments`. Stamp the run date. Never invent a field the API did not return.
10. **Build the report.** Write one HTML file with inline CSS only (no CDN, no external fonts or scripts): a header with the list size, run date and bases; a row of headline numbers (customers, work-email share, accounts, multi-user share); the findings; then one horizontal bar chart per dimension drawn with plain `<div>` bars, each with its count, share and base, in the same order as the Markdown. Add a short "How to read this" note (sample sizes, estimates, hidden small groups, no income data). HTML-escape all text, include no person-level rows, and keep `<5` groups as `<5`.

## Output Format

```markdown
## Customer Base Profile — 1,240 emails — run 2026-12-18
Credits: quoted 175, spent 131 (sum of per-call charges)

### Email mix
| Type | Customers | Share |
|---|---|---|
| Work email | 702 | 57% |
| Free email | 498 | 40% |
| Disposable | 31 | 3% |
| Invalid | 9 | 1% |

### Accounts (work emails)
412 domains · 52% of work-email customers are on a domain with 2+ users
| Domain | Users |
|---|---|
| acme.example | 41 |
| globex.example | 17 |

### Companies — 23 of 25 resolved, covering 61% of work-email customers
| Industry | Companies | Share | Customers | Share |
|---|---|---|---|---|
| Software Development | 9 | 39% | 188 | 44% |
| Financial Services | 5 | 22% | 71 | 17% |

| Size | Companies | Share |
|---|---|---|
| 51–200 | 8 | 35% |
| 201–1,000 | 6 | 26% |

| HQ country | Companies | Share |
|---|---|---|
| US | 14 | 61% |
| GB | 3 | 13% |

### People — 14 of 25 sampled emails matched (estimates)
| Seniority (proxy, not income) | People | Share |
|---|---|---|
| Manager | 6 | 43% |
| Individual contributor | 5 | 36% |
| Director | <5 | — |

| Location | People | Share |
|---|---|---|
| US — California | 5 | 36% |

### In plain words
Most business customers are 51–1,000 person software and financial-services companies based in the US; the people signing up are mostly managers and individual contributors in engineering and operations.
```

Plus `customer-base-profile.html` (the same content as a report with bar charts) and JSON:

```json
{"as_of": "YYYY-MM-DD", "emails": {"total": 0, "work": 0, "free": 0, "disposable": 0, "invalid": 0}, "accounts": {"domains": 0, "multi_user_share": 0, "top": [{"domain": "", "users": 0}]}, "companies": {"requested": 0, "resolved": 0, "customer_coverage": 0, "by_industry": [], "by_size": [], "by_country": [], "by_growth": [], "by_funding": []}, "people": {"sampled": 0, "matched": 0, "by_seniority": [], "by_function": [], "by_location": [], "by_education": [], "by_interest": []}, "findings": [], "report_path": "customer-base-profile.html", "credits": {"quoted": 0, "spent": 0}}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop and return the tables built so far with credits spent. |
| 404 / null company lookup | Mark the domain `unresolved` (charged); do not retry. |
| Lookup returns a regional or sub-brand page | Mark `uncertain`, leave it out of the tables, and list it. |
| 429 on `enrich_disposable_email` | Treat the domain as `work`, mark `unchecked`, continue. Other tools: back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once after a pause, then mark the item `unavailable`. |
| No person match | Count as `unmatched` (0 credits); never guess a role or location. |
| `enrich_employee_count` `at_date` missing | Growth `n/a`; do not estimate. |
| Empty `funding_data[]` and no `extra` total | "no funding on file", never `0`. |
| Fewer than `min_group_size` enriched items overall | Show counts only, no shares, and suggest a larger sample. |
| Only free emails in the list | Skip the company tables, say so, and run the people side only. |
| Request for income, age, or gender | Say it is not provided; offer seniority and function instead. |
