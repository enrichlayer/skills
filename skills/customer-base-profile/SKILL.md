---
name: customer-base-profile
description: Turns a customer list (a file or pasted text with emails, and names and spend when you have them) into an aggregate profile of who your customers are — work vs personal email mix, accounts with several users, company industry, size, country, 12-month headcount change and funding for business customers, and location, seniority, job function and education for the people behind the emails — delivered as a shareable one-file HTML report with charts and plain-words findings. Use when a SaaS team asks "who are our customers", "profile my user base", "what kinds of companies sign up", "where are our users", or "break down my customer list", or "customer report".
---

# Customer Base Profile

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Give it the customer list you already have, as a file or pasted straight into the chat — emails are enough; names and a spend column are used when present, and nothing else is asked for — and get back a report on your customer base as a whole: charts, counts and shares, and the findings in plain words — not a row-by-row export. Free and disposable addresses are sorted out locally before anything is paid for.

> **Privacy guardrail:** only run this on emails you are allowed to process for analytics. Output is aggregate by default, groups of people smaller than `min_group_size` are shown as `<5`, and the skill never reports birth date, gender, personal phone numbers, or personal emails. Income is not available from Enrich Layer and is never estimated; seniority is shown instead and labelled as a proxy.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `customers` | Yes | — | A file or pasted text containing customer emails, in any layout. A name column (or first / last name) and a spend column are picked up automatically when present. Never ask the user for columns that are missing. |
| `max_companies` | No | `25` | Work-email domains to enrich, taken in order of spend per domain when a spend column exists, else users per domain. |
| `depth` | No | `basic` | `basic` = industry, size, country, type, founding year. `growth` adds 12-month headcount change and funding. |
| `people_sample` | No | `25` | Emails to resolve to a person (random sample across work and personal emails). `0` turns the people side off. |
| `include_interests` | No | `false` | Opt-in: adds person industry and interests (often not on file). No extra cost. |
| `min_group_size` | No | `5` | Smaller groups of people are reported as `<5`. |
| `row_level` | No | `false` | `true` also returns one row per enriched company (never per person). |
| `report` | No | `customer-base-profile.html` | Output path of the HTML report; `none` returns Markdown and JSON only. |

## Tools & Credit Budget

All calls go to the Enrich Layer MCP server. Sections are passed as `"include"`, numbers unquoted.

| Tool | Credits | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds a customer by name and company when none are supplied (teasers only) |
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | Resolve a work domain to its company URL; a domain that resolves is a company domain. |
| `enrichlayer_company_enrich(url=<company url>)` | 1 | `basic`: firmographics per domain. |
| `enrichlayer_company_enrich(url=<company url>, funding="include", extra="include")` | 1 + 1 per section that returns data = at most 3 | `growth`: firmographics, `companySize.employeeCountOverTime`, `headcountGrowthMetrics`, `funding`. |
| `enrichlayer_people_profile_enrich(email=<email>)` | 1 on a match; 0 on 404 | Person behind an email. `industries` and `interests` come with the base profile. |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1; 0 when not found | Fallback when the email finds nobody and the row has a name and a work domain. |
| `enrichlayer_contact_validate(email=<email>)` | 1 | Disposable / consumer check for an unknown domain that did not resolve to a company, at most 10 per run. |

- **Companies:** `basic` = `1 × C`; `growth` = at most `3 × C`. 25 companies = **25**, or at most **75** with `growth`. Unresolved domains cost 0.
- **People:** at most `2 × P` (1 for a match; 1 for `enrichlayer_work_contact_find` + 1 for the profile on the fallback). 25 people = at most **50**; emails with no match and no fallback cost 0.
- **Domain checks:** at most **10** (`enrichlayer_contact_validate`).
- **Default run (25 companies `basic`, 25 people):** at most **85 credits** on stored copies, typically 40–55. Worst case: +9 per profile that has to be fetched live (a record not refreshed in the last 30 days). Quote the estimate and the live-fetch worst case, and wait for confirmation. `enrichlayer_credits_check` reads the remaining balance for free; never state a balance you have not read with it. Report **spent** as the sum of `creditCost` across calls.
- Do not lower `maxAgeSeconds`; the 30-day default keeps calls on stored copies.

## Workflow

1. **Read the input (0 credits).** Accept the input in whatever form it arrives: an uploaded CSV or spreadsheet, rows pasted from a spreadsheet (tab-separated), a comma- or semicolon-separated list, one email per line, `Name <email>` entries copied from a mail client, or free text with emails in it. With no header row, find emails by pattern, take text next to an email as the name, and a number on the same line as spend (strip currency symbols and thousands separators). A bare domain or website counts as one customer at that company. If only part of the input can be read, use that part and say how many lines were skipped. In tabular input, find the email column, and if present a name column (full name, or first and last) and a spend column (a numeric column named like spend, revenue, amount, total, MRR, ARR or LTV). State in one line which columns were used and carry on; a missing name or spend column is never a reason to stop or ask. Trim, lower-case, and dedupe emails (adding up spend for duplicates); drop malformed ones and count them.
2. **Triage (0 credits).** Classify each domain as `free` (gmail.com, outlook.com, yahoo.com, icloud.com, …), `disposable`, or `work` from a local list. Unknown domains are counted as `work (unchecked)`. Disposable addresses are counted and never enriched.
3. **Account rollup (0 credits).** Group work emails by domain: users per domain (and spend per domain when available), number of domains, and the share of customers on multi-user domains (2+ users). This table costs nothing and is always shown.
4. **Estimate and confirm.** Quote the stored-copy estimate for the chosen `max_companies`, `depth`, and `people_sample`, plus the live-fetch worst case; state what share of work-email customers the selected domains cover; wait for confirmation.
5. **Companies.** Take the top `max_companies` domains by spend when available, else by user count (ties in alphabetical order).
   - Resolve: `enrichlayer_company_logo_search(q=<domain>)` (free). Keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. No such match → mark the domain `unresolved` (0 credits) and do not retry. A resolved unknown domain is now `work (checked)`.
   - `basic`: `enrichlayer_company_enrich(url=<company url>)`. Read `name`, `websiteUrl`, `industries[]` (the `primary: true` entry), `companySize.range` (`[min, max]`; `max` is null for 10,001+), `location.country` (`type: "hq"`), `companyType`, `foundedYear`, `meta.updatedAt`.
   - `growth`: `enrichlayer_company_enrich(url=<company url>, funding="include", extra="include")`. 12-month headcount change: take the latest point of `companySize.employeeCountOverTime[]` and the point nearest today − 12 months; growth % = (latest − earlier) / earlier, and show both points' own dates. Never interpolate. No point between 9 and 15 months back → use `headcountGrowthMetrics.annualGrowthRate` labelled as the source's rate with its `lastComputedAt`, else `n/a`. Total raised = `funding.summary.totalFundingAmountUsd`; latest round = `funding.summary.lastRoundDate` and `lastRoundType`, else the newest `funding.rounds[]` entry by `announcedDate` (skip undated ones). No `funding` on file → "no funding on file", never `0`.
   - Identity check: read `websiteUrl` (add `https://` when it lacks a scheme), lower-case the host and drop `www.`. Accept the company only when the host equals the domain and the path is empty or `/`. A subdomain or a deeper path (a regional or sub-brand page) is `uncertain`: leave it out of the tables, list it, and spend nothing further on it.
   - If a list is left out of the answer and named in `more`, do not page it; the tables only need the fields above.
6. **People.** Draw `people_sample` emails at random from work and free emails in proportion to their counts. Before a drawn email from an unknown domain that did not resolve in Step 5 is looked up, check it once per domain with `enrichlayer_contact_validate(email=<that address>)` (at most 10 per run, most users first; cache the verdict). `isDisposable: true` → reclassify the domain as `disposable` and skip it; `isConsumer: true` → `free`. Past 10 checks, keep the domain as `work (unchecked)`.
   - `enrichlayer_people_profile_enrich(email=<email>)` each. A 404 is no match (0 credits).
   - No match, and the row has a name and a work email at a resolved domain: `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` once. Look up `enrichlayer_people_profile_enrich(email=<candidate>)` only for a candidate whose `validity` is `valid` and that differs from the email already tried. Keep the result only if its current employer is that company, and count it as "resolved via work email". Never look up `catchall` or unverified candidates.
   - A row with a name and a resolved company can be found with a people search instead (see [Finding people](#finding-people)). A row with no name, or a free email with no company, stays `unmatched`. Do not guess a person from a name or a domain.
   - From a match read `location.country`, `location.state`, `location.city`, the current `experience[]` entry (no `endDate`) for `title`, `seniority`, `jobFunction` and `company.url`, and `education[]` (`degreeName`). Never quote `about`. If `include_interests=true`, also read `industries[]` and `interests`; never read or report `gender`.
7. **Classify (0 credits).**
   - *Company size:* `1–10`, `11–50`, `51–200`, `201–1,000`, `1,001–5,000`, `5,001+` from `companySize.range`.
   - *Growth (12 months):* `shrinking` (< −5%), `flat` (−5% to +5%), `growing` (+5% to +25%), `fast-growing` (> +25%), `n/a`.
   - *Company age:* `under 5 years`, `5–10 years`, `over 10 years`, `not on file` from `foundedYear`.
   - *Funding:* `no funding on file`, `funded, last round > 24 months ago`, `funded, last round ≤ 24 months ago`.
   - *Seniority:* `founder / C-level`, `VP / head`, `director`, `manager`, `individual contributor`, `student / intern`, `unclear` — from `experience[].seniority` when present, else from the current title.
   - *Function:* engineering, product, design, data, marketing, sales, customer success, operations, finance, HR, IT / security, other — from `experience[].jobFunction` when present, else from the current title.
   - *Education:* highest `degreeName` on file — `doctorate`, `master's`, `bachelor's`, `other / not on file`.
8. **Aggregate.** For every dimension report count and share of the enriched group, weighting company dimensions by companies, by customers (users at those domains), and by share of spend when a spend column exists. Names are used only for matching and never appear in the output. In the people tables, replace any group below `min_group_size` with `<5`; company tables show every count. State the base for each table ("23 of 25 companies resolved, covering 61% of work-email customers"; "14 of 25 sampled people matched"). People shares come from a sample of matched emails: call them estimates and say that people with public professional profiles are over-represented.
9. **Findings and next steps.** Write 3–5 findings in plain words, each with the number behind it ("44% of business customers work at software companies"; with spend, "companies with 51–200 employees are 35% of accounts but 58% of spend"), then name the two or three most common customer types. For tech-stack questions point to `tech-adoption-signals`; to find more companies like the top segment, `lookalike-accounts` or `icp-account-list`; to see which segment pays and stays, `best-customer-segments`. Stamp the run date and the oldest `meta.updatedAt` used. Never invent a field the API did not return.
10. **Build the report.** Write one HTML file with inline CSS only (no CDN, no external fonts or scripts): a header with the list size, run date and bases; a row of headline numbers (customers, work-email share, accounts, multi-user share); the findings; then one horizontal bar chart per dimension drawn with plain `<div>` bars, each with its count, share and base, in the same order as the Markdown. Add a short "How to read this" note (sample sizes, estimates, hidden small groups, no income data). HTML-escape all text, include no person-level rows, and keep `<5` groups as `<5`.

### Finding people

Use this in step 6 when an email finds no person but the row has a name and a resolved company, and the user approved it in the estimate. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Accept a match only when exactly one teaser fits the name and the company; otherwise the row stays `unmatched`. Never show names in the report. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Customer Base Profile — 1,240 emails — run 2026-12-18
Credits: quoted 85 (stored copies; up to +9 per live fetch), spent 47 (sum of creditCost)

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
{"as_of": "YYYY-MM-DD", "emails": {"total": 0, "work": 0, "free": 0, "disposable": 0, "invalid": 0}, "accounts": {"domains": 0, "multi_user_share": 0, "top": [{"domain": "", "users": 0}]}, "companies": {"requested": 0, "resolved": 0, "customer_coverage": 0, "by_industry": [], "by_size": [], "by_country": [], "by_growth": [], "by_funding": []}, "people": {"sampled": 0, "matched": 0, "resolved_via_work_email": 0, "by_seniority": [], "by_function": [], "by_location": [], "by_education": [], "by_interest": []}, "findings": [], "report_path": "customer-base-profile.html", "credits": {"quoted": 0, "worst_case_live": 0, "spent": 0}}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (one identifier per lookup, numbers unquoted) and retry once; otherwise mark the item `unavailable`. |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop and return the tables built so far with credits spent. |
| 404 | Not found, free — company: mark the domain `unresolved`; person: count as `unmatched`. Do not retry. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds` — repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age, or mark the item `unavailable`. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries, then mark the item `unavailable`. |
| 5xx | Retry once after a pause, then mark the item `unavailable`. |
| Domain resolves to a regional or sub-brand page | Mark `uncertain`, leave it out of the tables, and list it. |
| No person match | Count as `unmatched`; never guess a role or location. The only fallbacks are `enrichlayer_work_contact_find` and a people search by name and company (see [Finding people](#finding-people)). |
| No `employeeCountOverTime` point near 12 months back and no `headcountGrowthMetrics` | Growth `n/a`; do not estimate. |
| No `funding` section and no `funding.summary.totalFundingAmountUsd` | "no funding on file", never `0`. |
| Fewer than `min_group_size` enriched items overall | Show counts only, no shares, and suggest a larger sample. |
| Only free emails in the list | Skip the company tables, say so, and run the people side only. |
| Request for income, age, or gender | Say it is not provided; offer seniority and function instead. |
