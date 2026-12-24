---
name: job-posting-benchmark
description: Benchmarks one role across 3–6 peer companies (yours plus 2–5 talent competitors) by comparing job descriptions you paste in, side by side with each company's open-posting count, headcount trend and role-related company posts. Job search, job profiles and applicant counts are not available on v3 yet, so peer JDs must be supplied by the user. Use when asked to "benchmark our job posting", "compare our JD to competitors", "how competitive is this role", or "what are peers asking for in this role".
---

# Job Posting Benchmark

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

See how your open role stacks up against the companies you compete with for talent: which requirements are standard versus differentiating, how much each peer is hiring overall, and whether their headcount is growing.

**Reduced scope on v3.** Job search and job profiles are not available on v3 yet, so this skill cannot find peers' postings for a role keyword, count postings per role, or read applicant counts, seniority or employment type from postings. Instead, you paste the job descriptions (yours and the peers'), and the skill adds each company's total open-posting count (`jobs.count`, all roles), headcount trend, and company posts that mention the role.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 3–6 company profile URLs or domains: yours first, then 2–5 talent competitors. |
| `role_keyword` | Yes | — | e.g. `"Account Executive"`, `"Data Engineer"`. Used to label the run and to match company posts. |
| `jds` | Yes for the matrix | — | Job description text per company, pasted by the user (1–5 per company). A job URL alone cannot be read: v3 has no job profile tool. |
| `my_jd` | No | — | Your own JD text, if not already in `jds`. |
| `post_window_days` | No | `30` | How far back to scan company posts for the role keyword. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_company_logo_search` | 0 | Resolve a domain to a company profile URL. |
| `enrichlayer_company_search` | 0 | Resolve a company given only by name. |
| `enrichlayer_company_enrich` | 1 base from the stored copy (no paid sections needed); +9 if fetched live | `jobs.count`, `companySize.employeeCount`, `companySize.employeeCountOverTime`, `headcountGrowthMetrics`, `websiteUrl`, `meta.updatedAt`. |
| `enrichlayer_company_posts` | 0 | Company posts mentioning the role or hiring. |

**Estimate = 1 credit per company.** Example: 5 companies = `5 × 1 = 5` credits from stored copies; worst case `5 × 10 = 50` if every profile has to be fetched live. Domain resolution, company posts, 404s and errors are free. JD analysis is done locally and costs nothing. Report the actual total from the summed `creditCost`.

## Workflow

1. **Quote.** State the estimate (1 credit per company, +9 per live fetch worst case) and wait for confirmation before any paid call. `enrichlayer_credits_check` reads the remaining balance for free; a 403 means out of credits.
2. **Resolve companies.** For domains: `enrichlayer_company_logo_search(q=<domain>)` and keep the match whose `domain.resolved` equals the domain; for names: `enrichlayer_company_search(q=<name>)` and say when several match. Then `enrichlayer_company_enrich(url=<company url>)`. **Verify the domain:** take the host of `websiteUrl` (lowercase, strip protocol, `www.`, path) and accept only if `host === domain || host.endsWith("." + domain)`; otherwise mark "domain mismatch — confirm company URL" and skip that company.
3. **Hiring signals.** From each profile read `jobs.count` (open postings across all roles on the company profile — not filtered to `role_keyword`), `companySize.employeeCount`, `headcountGrowthMetrics.annualGrowthRate` / `trend`, and the latest point of `companySize.employeeCountOverTime` with its own `date`. When `jobs.count` is 0, report "0 postings on the company profile (may recruit elsewhere)". A missing field is "not on file".
4. **Role-related posts.** `enrichlayer_company_posts(url=<company url>, page=1, pageSize=50)`; keep posts within `post_window_days` whose `title` mentions `role_keyword` or hiring for it. List `publishedDate` and `url`. These are announcements, not postings: never count them as open roles.
5. **Say what is not available.** Per-role posting counts, applicant counts, seniority level and employment type of postings need job search and job profiles, which v3 does not have yet. Say so once in the summary; do not estimate them, and do not look up people or extra profiles to infer them.
6. **Normalize requirements.** From each pasted JD: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings), then extract years of experience, must-have skills/tools, nice-to-haves, education, travel/on-site expectations, stated level, and comp/equity if stated. Normalize synonyms (e.g. "SFDC" → Salesforce). Only list items present in the text. Companies without a pasted JD get "no JD supplied" in the matrix.
7. **Synthesize three sections:**
   1. **Peer Hiring Signals** — per company: `jobs.count` (all roles), employees, annual growth / trend, role-related posts, profile `meta.updatedAt`.
   2. **Requirements & Skills Matrix** — requirement × company, marked ✓ when stated in a supplied JD; flag requirements shared by most peers as "table stakes".
   3. **Positioning & JD Differentiators** — where peers hire heavily (high `jobs.count`, growing headcount), recommend sharper title, level or requirements to stand out; where the requirement set is narrow or unusual, recommend widening. Ground every recommendation in a supplied JD or a cited company figure.

## Output Format

```markdown
## Job Posting Benchmark — "Account Executive" — run 2026-12-16
Credits: quoted 5 (worst case 50), spent 5
Not available on v3 yet: per-role posting counts, applicant counts, posting seniority/type (job search and job profiles). Peer JDs supplied by user.

### 1. Peer Hiring Signals
| Company | Open postings (all roles) | Employees | Annual growth / trend | Role-related posts (30d) | Profile updated |
|---|---|---|---|---|---|
| Acme (you) | 12 | 240 (2026-11) | +18% / growing | 1 (2026-12-10) | 2026-12-01 |
| Globex | 45 | 1,150 (2026-11) | +32% / growing | 3 (latest 2026-12-14) | 2026-11-28 |

### 2. Requirements & Skills Matrix
| Requirement | Acme | Globex | Initech | Status |
|---|---|---|---|---|
| 3+ yrs closing SaaS | ✓ | ✓ | ✓ | table stakes |

### 3. Positioning & JD Differentiators
- Globex has 45 open postings and +32% annual headcount growth (profile 2026-11-28); its supplied JD asks for …
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the input and retry once; otherwise mark the company "invalid input". |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop and show partial results with credits spent. |
| 404 | Company not found (free) — mark "not found", do not retry. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once; if it fails again mark the company "temporarily unavailable". |
| Domain mismatch | Skip the company and ask for its company profile URL. |
| `jobs.count` 0 or missing | Report "0 postings on the company profile (may recruit elsewhere)" or "not on file"; never zero for a missing field. |
| Job URL given instead of JD text | Say job profiles are not available on v3 yet and ask for the pasted text; do not fetch or guess its contents. |
| No JDs supplied | Produce section 1 only and say the matrix needs pasted JDs. |
