---
name: gtm-context-setup
description: Builds a reusable go-to-market context file (persona, voice, positioning, competitors, company facts, and buyer ICP screening criteria derived from 2–3 customer domains or three ICP questions) from a single LinkedIn person or company URL using Enrich Layer. The ICP criteria are for screening user-supplied company lists, since filtered company search is not on v3 yet. Use when the user says "set up my GTM context", "learn about my company from this URL", or "prepare context for outbound skills".
---

# GTM Context Setup

Turn one LinkedIn profile or company URL into `.enrichlayer/gtm-context.md` so downstream prospecting skills work without interrogating the user.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_url` | Yes | — | A LinkedIn person URL (`/in/...`) or company URL (`/company/...`). |
| `company_url` | No | Derived from the person's current experience | Override when the seller's current employer is ambiguous. A bare domain is accepted and resolved free with `search_company_logos`. |
| `customer_domains` | No | — | 2–3 existing customer domains. Buyer ICP criteria are derived from these; without them the skill asks three ICP questions. |
| `output_path` | No | `.enrichlayer/gtm-context.md` | Overwrite only after showing a diff summary to the user. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | When | Credits (stored copy) |
|---|---|---|
| `get_person_profile(profile=<seed_url>, activities="include")` | Seed is a person URL | 1 (`activities` free) |
| `get_company_profile(url=<company_url>, extra="include", activities="include")` | Always (seller's company) | 1 base +1 when `extra` returns data = 1–2 |
| `get_company_posts(url=<company_url>, page=1, pageSize=20)` | Only when `activities.posts[]` has fewer than 3 dated posts | 0 |
| `search_company_logos(q=<domain>)` | Per `customer_domains` entry, or when the seller is given as a domain | 0 |
| `get_company_profile(url=<customer linkedinUrl>)` | Per resolved customer (no sections) | 1 |

- Size baseline comes from `companySize` on the seller's company profile; no separate call.
- Typical budget (stored copies): **2–3 credits** for the seed (person + company, or company only = 1–2), **+1 per resolved customer** (2–3 customers → 4–6 total). Worst case: +9 for every profile that has to be fetched live (not looked up in the last 30 days); with a person seed and 3 customers that is 5 profiles → up to +45.
- Quote the stored-copy estimate and the live-fetch worst case before the first paid call and wait for confirmation. There is no credit-balance tool; never claim to know the remaining balance.
- Dedupe `customer_domains` and skip free-mail domains (gmail.com, outlook.com, …) before any lookup. A customer whose domain does not resolve costs nothing; list it as unresolved and do not guess a company URL.
- Report the actual total from the summed `creditCost` of every answer next to the estimate.

## Workflow

1. Classify `seed_url`: `/in/` → person path; `/company/` → company path; anything else → ask for a LinkedIn URL. Quote the estimate (see above) and wait for confirmation.
2. Person path: call `get_person_profile(profile=<seed_url>, activities="include")`. Capture `fullName`, `headline`, `jobTitle`, `currentCompanies[]`, `experience[]` (`title`, `company.name`, `company.url`, `startDate`, `endDate`, `seniority`), `activities.posts[]` (`title`, `publishedDate`), `activities.articles[]` (often empty), `meta.updatedAt`. Never quote or derive voice from `about`. The current employer is the `experience[]` entry with no `endDate`; if several, pick the most recent `startDate`. If none, ask for `company_url`.
3. Call `get_company_profile(url=<company_url>, extra="include", activities="include")` (no `funding`, `exits` or `acquisitions`: nothing downstream reads them). Capture `name`, `tagline`, `description`, `industries[]` (`primary: true`), `categories[].name`, `specialties[]`, `companySize.range`, `companySize.employeeCount`, `headcountGrowthMetrics.trend`, `location` (`type: "hq"`), `funding.summary.totalFundingAmountUsd`, `stock.ipoStatus`, `activities.posts[]` (`title`, `publishedDate`: launches and positioning), `similarCompanies[]` (peers), `profileImageUrl.linkedin` (logo), `meta.updatedAt`. If fewer than 3 dated posts come back, call `get_company_posts(url=<company_url>, page=1, pageSize=20)` (free).
   - Size baseline = `companySize.employeeCount` (employee profiles listed); if missing, use `companySize.range` and say so. This sizes the seller (peer criteria), not the buyer.
4. Buyer ICP source:
   - If `customer_domains` given: for each domain call `search_company_logos(q=<domain>)` and keep only the match whose `domain.resolved` equals the domain; then `get_company_profile(url=<linkedinUrl>)`. Buyer ICP = the customers' common primary `industries[]` values, HQ `location.country` values, a headcount band spanning their `companySize.range` (`employee_count_min` ≥ 11), plus `keywords` from `specialties[]` or `categories[].name` shared by ≥ 2 customers.
   - Otherwise ask exactly three ICP questions: (1) which industries buy from you, (2) what headcount range, (3) which countries. Use the answers as buyer ICP criteria.
   - If the user declines both, write only the self-derived block labelled `"Peer / competitor criteria (not buyer ICP)"`: seller primary industry, `employee_count_min = max(11, floor(baseline / 5))`, `employee_count_max = baseline × 5`, top specialties. Never present it as the buyer ICP.
   - Not available on v3 yet: filtered company search (by industry, country, size). The ICP block is written as screening criteria that downstream skills apply to a company list the user supplies (CSV, CRM export, domains) or to `similarCompanies[]` of seed companies. Do not run name searches with guessed company names to stand in for it.
5. Derive sections strictly from returned fields:
   - **Persona**: seller's `jobTitle`, `seniority`, tenure (today minus the current role's `startDate`, in months; approximate when `startDate` is year-only).
   - **Voice**: 3 traits inferred from `headline`, the person's `activities.posts[].title`, `activities.articles[].title` (if any), and the company's `activities.posts[].title` (quote short snippets from posts as evidence, never from `about`).
   - **Positioning**: one-line value statement paraphrased from `description`/`tagline` plus top 3 `specialties`, and the 3 newest dated company posts (launches, announcements) with `publishedDate`.
   - **Peers / competitors**: names, URLs, primary industries and `location.rawLocationString` from `similarCompanies[]` (label as "similar companies (source suggestions)", not confirmed competitors).
   - **Company facts**: company URL, primary industry, categories, size baseline (`employeeCount`, `range`), `headcountGrowthMetrics.trend`, total funding (`funding.summary.totalFundingAmountUsd`), `meta.updatedAt`. No numeric company ID or job search handle: company lookup by ID and job search are not on v3 yet; downstream skills use the company URL, and `jobs.count` where open-role counts matter.
   - **Buyer ICP criteria**: for `icp-account-list` and `signal-led-outreach` to screen user-supplied lists, from step 4 (`source`: `customer_domains` or `user_answers`): `industry`, `country`, `employee_count_min`/`employee_count_max`, `keywords`.
   - **Peer / competitor criteria (not buyer ICP)**: the seller-derived block from step 4, useful for `competitor-benchmark` or `lookalike-accounts`, never for buyer targeting.
6. Never fabricate signals or fields; stamp every claim with its date (`meta.updatedAt` of the record, plus `publishedDate` where present). Missing fields are written as `unknown` ("not on file"), never as 0.
7. Write the file to `output_path` and print a summary table with the estimate and the actual credits (summed `creditCost`).

## Output Format

`.enrichlayer/gtm-context.md`:

```markdown
# GTM Context — <Company> (record updated 2026-12-15)
## Persona
| Field | Value | Source |
## Voice
- Trait — evidence "<snippet>" (activities.posts[], publishedDate 2026-11-02)
## Positioning
| Published | Post (launch / positioning) |
## Company Facts
| Company URL | Industry | Employees (companySize.employeeCount) | Range | Headcount trend | Total funding (USD) | Updated |
## Peers (similarCompanies[], source suggestions)
| Name | URL | Industry | Location |
## Buyer ICP Criteria (for icp-account-list, signal-led-outreach; screen user-supplied lists) — source: customer_domains | user_answers
```json
{"industry": "...", "country": "US", "employee_count_min": 50, "employee_count_max": 500, "keywords": ["payments", "billing"]}
```
## Peer / competitor criteria (not buyer ICP)
```json
{"industry": "...", "employee_count_min": 11, "employee_count_max": 2500, "keywords": ["payments", "billing"]}
```
```

Structured JSON echoed to chat:

```json
{"seller": {"name": "", "title": "", "tenure_months": 0}, "company": {"name": "", "url": "", "industry": "", "specialties": [], "employee_count_baseline": 0, "size_range": [0, 0], "posts": [{"publishedDate": "", "summary": ""}], "updatedAt": ""}, "peers": [{"name": "", "url": "", "industry": ""}], "icp_criteria": {"source": "customer_domains|user_answers|none"}, "peer_criteria_not_buyer_icp": {}, "customers": [{"domain": "", "linkedin_url": "", "industry": "", "size_range": [0, 0], "hq_country": ""}], "unresolved_customers": [], "not_on_v3": ["filtered company search"], "credits_estimated": 0, "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the call; do not retry unchanged. Not charged. |
| 401 | API key missing/invalid — ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop, report what finished and the credits used so far. |
| 404 | Profile/company not found (free) — ask for a corrected URL; do not guess. |
| 409 | Fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Rate limited — wait and retry up to 3 times with backoff (2s, 4s, 8s). |
| 5xx | Upstream failure — retry once; then report the step as unfinished. Not charged. |
| Empty/missing fields | Write `unknown`; never fill with assumptions. |
| Customer domain does not resolve | Free; list it under `unresolved_customers`; never retry or guess a URL. |
| No `customer_domains` and no ICP answers | Write only the "Peer / competitor criteria (not buyer ICP)" block. |
| User asks to run the ICP as a search | Filtered company search is not on v3 yet — ask for a company list (CSV, CRM export, domains) or seed companies instead. |
| No current employer | Ask for `company_url` explicitly. |
| `about` text | Ignore; never quote it in voice or persona. |
