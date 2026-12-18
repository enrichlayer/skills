---
name: job-posting-benchmark
description: Benchmarks open roles and job descriptions for one role keyword across 3–6 peer companies (yours plus 2–5 talent competitors), pairing live posting volume with applicant counts, seniority, and normalized JD requirements. Use when asked to "benchmark our job posting", "compare our JD to competitors", "how competitive is this role", or "what are peers asking for in this role".
---

# Job Posting Benchmark

See how your open role stacks up against the companies you compete with for talent: how many similar roles they have open, how many applicants those postings attract, what level they pitch, and which requirements are standard versus differentiating.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 3–6 company profile URLs or domains: yours first, then 2–5 talent competitors. |
| `role_keyword` | Yes | — | e.g. `"Account Executive"`, `"Data Engineer"`. |
| `geo_id` | No | — | Region geo ID for `enrich_job_search`. |
| `experience_level` | No | — | Optional seniority filter passed through to `enrich_job_search`. |
| `when` | No | `past-month` | `yesterday`, `past-week`, `past-month`, or `anytime`. |
| `sample_per_company` | No | `2` | JDs read per company (max `5`). |
| `my_jd` | No | — | Your own JD text or job URL to compare against peers. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight (lags 5–30s behind charges). |
| `enrich_company_lookup` | 2 (charged on null) | Only when a company is given as a domain. |
| `enrich_company_profile` | 1 with `use_cache="if-present"` | Read `search_id` from the company profile. |
| `enrich_job_search` | 2 per request (single page, up to 10 jobs) | Open postings per company; retry once on HTTP 503. |
| `enrich_job_profile` | 2 per job | `total_applicants`, `seniority_level`, `employment_type`, `location`, `job_description`. |

**Estimate = search + sampling:** companies × (1 + 2) + companies × `sample_per_company` × 2 (+2 per domain to resolve). Example: 5 companies given as URLs, 2 samples each = `5×3 + 5×2×2 = 35` credits (`45` if all 5 are domains). Never use any job-count endpoint — count the jobs `enrich_job_search` returns.

## Workflow

1. **Pre-flight.** `enrich_credit_balance()`; quote search + sampling cost and confirm before spending.
2. **Resolve companies.** For domains: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")`. Then `enrich_company_profile(url=<company url>, use_cache="if-present")` and read `search_id`. **Verify the resolved domain:** take the host of the profile `website` (lowercase, strip protocol, `www.`, path) and accept only if `host === domain || host.endsWith("." + domain)`; otherwise mark "domain mismatch — confirm LinkedIn URL" and skip that company (lookups resolved to the wrong company 7 of 26 times live). Companies without `search_id` are listed as "not scannable".
3. **Search postings.** Per company: `enrich_job_search(search_id=<id>, keyword=<role_keyword>, when=<when>, geo_id=<geo_id>, experience_level=<experience_level>)` (omit unset filters). Retry once on HTTP 503. Open count = number of jobs returned, or `"10+"` when `next_page_no` is present. Parse `list_date` as ISO `"YYYY-MM-DD"` and keep the latest. When a company returns `0` postings, report `"0 LinkedIn postings in <when> (may recruit off-LinkedIn)"`. If fewer than 2 companies have postings (a one-column matrix), offer a 2-credit-per-company fallback to `when="anytime"` or a broader `role_keyword`, confirming first if it raises the quoted budget. If fewer than 3 companies were supplied, say so upfront in the summary.
4. **Sample JDs.** Pick up to `sample_per_company` (cap 5) of the newest matching `job_url`s and call `enrich_job_profile(url=<job url>)`. Extract `total_applicants`, `seniority_level`, `employment_type`, `location`, and `job_description`. Ignore `job_functions` (usually `[]`) and `apply_url` (often `null`). `total_applicants` caps at `200` (LinkedIn's 200+ cap): render `200` as `"200+"`.
5. **Normalize requirements.** `job_description` arrives as raw HTML or Markdown: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings) first. From each cleaned `job_description`, extract: years of experience, must-have skills/tools, nice-to-haves, education, travel/on-site expectations, and comp/equity if stated. Normalize synonyms (e.g. "SFDC" → Salesforce). Only list items present in the text.
6. **Synthesize three sections:**
   1. **Peer Hiring & Competition Benchmark** — per company: open count, sampled `total_applicants` range, `seniority_level`, `employment_type`, latest `list_date`.
   2. **Requirements & Skills Matrix** — requirement × company, marked ✓ when stated; flag requirements shared by most peers as "table stakes".
   3. **Positioning & JD Differentiators** — where applicant volume is saturated (high `total_applicants`), recommend sharper title/level/requirements to stand out; where it is scarce, recommend widening requirements or level. Ground every recommendation in a cited posting.

## Output Format

```markdown
## Job Posting Benchmark — "Account Executive" — past-month — run 2026-12-16
Credits: quoted 35, spent 35

### 1. Peer Hiring & Competition
| Company | Open roles | Applicants (sampled) | Seniority | Type | Latest posting |
|---|---|---|---|---|---|
| Acme (you) | 2 | 45–80 | Mid-Senior level | Full-time | 2026-12-10 |
| Globex | 10+ | 120–200+ | Mid-Senior level | Full-time | 2026-12-14 |

### 2. Requirements & Skills Matrix
| Requirement | Acme | Globex | Initech | Status |
|---|---|---|---|---|
| 3+ yrs closing SaaS | ✓ | ✓ | ✓ | table stakes |

### 3. Positioning & JD Differentiators
- Globex postings draw 120–200+ applicants (job URL, 2026-12-14): …
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop and show partial results with credits spent. |
| 404 | Company or job not found — mark "not found", do not retry. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 on `enrich_job_search` | Retry once; if it fails again mark the company "temporarily unavailable". |
| No `search_id` | List the company as "not scannable"; skip its job steps. |
| 0 matching postings | Report `"0 LinkedIn postings in <when> (may recruit off-LinkedIn)"`; do not sample. If fewer than 2 companies have postings, offer the `when="anytime"` / broader `role_keyword` fallback (2 credits per company; confirm if over the quote). |
| Missing `total_applicants` / `job_description` | Write "not returned"; never estimate. |
