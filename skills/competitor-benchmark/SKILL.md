---
name: competitor-benchmark
description: Benchmark your company against 3–5 competitors on funding, M&A, headcount growth (6m/12m from the stored headcount series) and open postings on the company profile, using Enrich Layer; a senior-hire check is opt-in and runs only on profile URLs you supply. Use when asked to "benchmark us against competitors", "compare these companies side by side", or "how fast are our rivals growing".
---

# Competitor Benchmark

Produce a dated, side-by-side comparison matrix of your company and 3–5 competitors, followed by evidence-backed findings.

On v3, employee lists and job search are not available yet. Hiring velocity uses `jobs.count` (open postings on the company profile now, not a past-month window), and the senior-hire row only covers profile URLs the user supplies; the skill does not discover hires on its own.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Your domain | Yes | — | e.g. `acme.example` |
| Competitor domains | Yes | — | 3–5 domains or company profile URLs |
| `include_ma` | No | `false` | Adds `acquisitions` and `exits` sections (+1 each per company, only when the section returns data) |
| `include_senior_hires` | No | `false` | Opt-in. Needs user-supplied person profile URLs (e.g. from a CRM export or press releases) of suspected recent senior hires per company. Employee lists are not available on v3 yet, so the skill does not find hires itself |
| Senior-hire profile URLs | Only with `include_senior_hires=true` | — | Up to 10 per company; 1 credit each |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params used | Cost per company (stored copy) |
|---|---|---|
| `search_company_logos` | `q=<domain>` | 0 — skip if a URL is given |
| `search_companies` | `q=<name>` (only if the logo search has no exact domain match) | 0 |
| `get_company_profile` | `url`, `funding="include"`, `extra="include"`, `activities="include"` (+ `acquisitions="include"`, `exits="include"` only when `include_ma=true`) | 1 base + 1 `funding` + 1 `extra` (each only when non-empty) = ≤ 3 (≤ 5 with `include_ma`); `activities` 0 |
| `get_person_profile` (opt-in `include_senior_hires=true` only) | `profile=<user-supplied URL>` | 1 per profile |
| `get_more` | `cursor` | Same as the lookup; only if a list the output needs was left out |

Headcount history (`companySize.employeeCountOverTime`, `headcountGrowthMetrics`), `jobs.count`, `affiliatedCompanies[]` and the 10 newest posts come with the base profile at no extra charge.

**Estimate (default core matrix):** ≤ **3 credits per company** from stored copies (≤ 5 with `include_ma=true`) → **≤ 15 credits for 5 companies** (≤ 25 with M&A). Worst case: +9 per company whose profile must be fetched live → ≤ 60 for 5 companies (≤ 70 with M&A). Opt-in senior hires add 1 per supplied profile URL (+9 each if fetched live); quote it separately. 404s and errors are free.

- There is no credit-balance tool. Quote the estimate (stored-copy total and live-fetch worst case) and wait for confirmation before the paid calls; never claim to know the remaining balance.
- Report the actual total from the summed `creditCost` next to the estimate.

## Workflow

1. Normalize all domains; dedupe; confirm 4–6 companies total (yours + 3–5).
2. Dates: `today`, `d6 = today − 182 days`, `d12 = today − 365 days` (`YYYY-MM-DD`).
3. Quote the estimate; wait for confirmation.
4. Resolve each domain with `search_company_logos(q="globex.example")` (free). Keep the match whose `domain.resolved` equals the domain; if none, try `search_companies(q=<company name>)` and pick by domain, location and size, saying when several match. No match → mark "unresolved", exclude from the matrix (no credits spent). After step 5, take the host of `websiteUrl` (lowercase, strip protocol, `www.`, path) and accept only if `host === domain || host.endsWith("." + domain)`; otherwise mark "domain mismatch — confirm company profile URL" and exclude it.
5. `get_company_profile(url=..., funding="include", extra="include", activities="include")` (add `acquisitions="include", exits="include"` only when `include_ma=true`). Extract: `name`, primary `industries[]`, `companySize.range`, `companySize.employeeCount`, `foundedYear`, total funding (`funding.summary.totalFundingAmountUsd` first; only if missing, sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed rounds)"`), `funding.summary.lastRoundType` / `lastRoundDate`, `stock.ipoStatus`, `jobs.count`, `affiliatedCompanies[]`, the newest dated `activities.posts[]`, and `meta.updatedAt`. With `include_ma`: `acquisitions.acquired[]` count, `acquisitions.acquiredBy`, `exits[]` count.
6. Headcount growth from `companySize.employeeCountOverTime[]`: take the latest point as "now" and the points nearest `d6` and `d12`; show each point's own date and never interpolate. Growth% = (now − then)/then × 100, one decimal. If no point lies within 45 days of the target date, or then is 0/missing, growth is null with "no data point near d6/d12". Show `headcountGrowthMetrics.quarterlyGrowthRate`, `annualGrowthRate` and `trend` (with `lastComputedAt`) as a cross-check, not a substitute.
7. Hiring: report `jobs.count` as open postings on the company profile as of `meta.updatedAt`, bucketed `0` / `1–9` / `10+` for scoring. It has no titles, locations or posting dates, so it is not a past-month rate. Missing → "not on file"; 0 → "none listed on the profile; may recruit elsewhere". Job search by window or title is not available on v3 yet.
   **M&A rendering (`include_ma=true` only):** an empty or missing `acquisitions.acquired` shows "not on file", never `0`. `acquisitions.acquiredBy` is a single object (never iterate it). `affiliatedCompanies[]`: drop `/showcase/` URLs, label the rest with `relationship` or "declared affiliate (unverified ownership)".
8. Senior hires (opt-in `include_senior_hires=true` only): employee lists and role search are not available on v3 yet, so this step runs only on profile URLs the user supplies; if none are given, say so and leave the row "not run". For each URL: `get_person_profile(profile=...)`. Keep the person only if `experience[]` has an entry with no `endDate` whose `company.url` matches the target company URL (normalize trailing slash and `www.`), and a senior `seniority` or `isDecisionMaker: true`. Count those whose `startDate` falls after `d6` (year-only dates are approximate). Label the row "N of M supplied profiles", never a company-wide count. Do not guess names or URLs and do not use `relatedProfiles[]` to fill the list.
9. Score each company 0–100. Default: growth 6m (35), growth 12m (25), posting bucket (20: `0` → 0, `1–9` → 10, `10+` → 20), funding recency ≤ 18 months from `funding.summary.lastRoundDate` (20). With `include_senior_hires=true` and URLs supplied for every company: growth 6m (30), growth 12m (20), posting bucket (20), senior hires in 6m (15), funding recency (15); otherwise use the default weights. Normalize growth and hires min–max across the set; missing data scores 0 and is flagged.
10. Write 3–6 findings, each citing a specific cell and its date (e.g. "Globex grew +14.1% from 2026-06 to 2026-12 (employeeCountOverTime) vs our +3.0%").

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date.

## Output Format

Markdown matrix (companies as columns, yours first):

| Metric | Acme (you) | Globex | Initech |
|---|---|---|---|
| Employees listed (`companySize.employeeCount`) · range | | | |
| 6m / 12m growth (point dates) | | | |
| Open postings on profile (`jobs.count`; 0 / 1–9 / 10+) | | | |
| Senior hires (6m; N of M supplied profiles; opt-in) | | | |
| Total funding / last round | | | |
| Acquisitions / acquired by / exits / IPO status (`include_ma` for the first three; "not on file" when empty) | | | |
| Affiliated companies · latest dated post | | | |
| Score | | | |

Then **Findings** (bullets) and a JSON block:

```json
{"as_of": "YYYY-MM-DD", "credits": {"estimate": 0, "actual": 0}, "companies": [{"name": "", "domain": "", "url": "", "updated_at": "", "employees_now": 0, "employees_now_date": "", "growth_6m_pct": 0.0, "growth_6m_from_date": "", "growth_12m_pct": 0.0, "growth_12m_from_date": "", "headcount_trend": "", "jobs_count": 0, "postings_bucket": "0 | 1-9 | 10+", "senior_hires_6m": null, "senior_hires_checked": 0, "total_funding_usd": null, "total_funding_source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds)", "last_round": {"type": "", "date": ""}, "acquisitions": "not on file", "acquired_by": null, "exits_count": null, "ipo_status": "", "affiliated_companies": [], "latest_post": {"published_date": "", "summary": ""}, "score": 0, "missing": []}]}
```

CSV export uses the same flat keys.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — check the URL and section values (`"include"`), fix once; else mark the company "not run". |
| 401 | Invalid/missing API key — stop, ask the user to reconnect. |
| 403 | Out of credits or no access — stop; report what finished, the credits spent so far (summed `creditCost`) and the remaining work. |
| 404 | Company or person not found (free) — drop from matrix with a note. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries; then return partial matrix. |
| 5xx | Retry once; else mark the metric null with "upstream unavailable". |
| Resolved `websiteUrl` host does not match the input domain | Exclude the company; ask for its company profile URL. |
| Senior hires requested without profile URLs | Say employee lists are not available on v3 yet; leave the row "not run"; do not guess people. |
| Null/empty | Show "—" or "not on file" and list in `missing`; never estimate a value. |
