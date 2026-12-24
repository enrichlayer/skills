---
name: competitor-benchmark
description: Benchmark your company against 3–5 competitors on funding, M&A, headcount growth (6m/12m from the stored headcount series) and open postings on the company profile, using Enrich Layer; a senior-hire check is opt-in. Use when asked to "benchmark us against competitors", "compare these companies side by side", or "how fast are our rivals growing".
---

# Competitor Benchmark

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Produce a dated, side-by-side comparison matrix of your company and 3–5 competitors, followed by evidence-backed findings.

Job search is not available on v3 yet. Hiring velocity uses `jobs.count` (open postings on the company profile now, not a past-month window), and the opt-in senior-hire row covers profile URLs the user supplies or people found with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Your domain | Yes | — | e.g. `acme.example` |
| Competitor domains | Yes | — | 3–5 domains or company profile URLs |
| `include_ma` | No | `false` | Adds `acquisitions` and `exits` sections (+1 each per company, only when the section returns data) |
| `include_senior_hires` | No | `false` | Opt-in. Uses person profile URLs the user supplies (e.g. from a CRM export or press releases), or searches for recent senior hires (see [Finding people](#finding-people)) |
| Senior-hire profile URLs | Only with `include_senior_hires=true` | — | Up to 10 per company; 1 credit each |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params used | Cost per company (stored copy) |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | Finds recent senior hires when none are supplied (teasers only) | 0; each person returned uses one of the plan's free results |
| `enrichlayer_company_logo_search` | `q=<domain>` | 0 — skip if a URL is given |
| `enrichlayer_company_search` | `q=<name>` (only if the logo search has no exact domain match) | 0 |
| `enrichlayer_company_enrich` | `url`, `funding="include"`, `extra="include"` (+ `acquisitions="include"`, `exits="include"` only when `include_ma=true`). No `activities`: it bloats the answer and pushes the headcount series into `more` | 1 base + 1 `funding` + 1 `extra` (each only when non-empty) = ≤ 3 (≤ 5 with `include_ma`) |
| `enrichlayer_company_posts` | `url`, `page=1`, `pageSize=1` (latest post) | 0 |
| `enrichlayer_results_more` | `cursor` from `more` for `employeeCountOverTime` (or another list the matrix needs) | Same as the lookup: ≤ 3 (≤ 5 with `include_ma`) |
| `enrichlayer_people_profile_enrich` (opt-in `include_senior_hires=true` only) | `profile=<user-supplied URL>` or `personId=<from search>` | 1 per profile |

`headcountGrowthMetrics`, `jobs.count` and `affiliatedCompanies[]` are in the base profile. `companySize.employeeCountOverTime[]` is too, unless the answer exceeds 24 KB (large `funding.rounds[]`), in which case it is listed in `more` and costs a paid `enrichlayer_results_more`.

**Estimate (default core matrix):** ≤ **3 credits per company** from stored copies, ≤ **6** if the headcount series needs `enrichlayer_results_more` (≤ 5 / ≤ 10 with `include_ma=true`) → **≤ 15–30 credits for 5 companies** (≤ 25–50 with M&A). Worst case: +9 per company whose profile must be fetched live, and an `enrichlayer_results_more` page is charged like that lookup → ≤ 24 per company (≤ 28 with M&A). Opt-in senior hires add 1 per supplied profile URL (+9 each if fetched live); quote it separately. 404s and errors are free.

- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy total and live-fetch worst case) and wait for confirmation before the paid calls; never state a balance you have not read with `enrichlayer_credits_check`.
- Report the actual total from the summed `creditCost` next to the estimate.

## Workflow

1. Normalize all domains; dedupe; confirm 4–6 companies total (yours + 3–5).
2. Dates: `today`, `d6 = today − 182 days`, `d12 = today − 365 days` (`YYYY-MM-DD`).
3. Quote the estimate; wait for confirmation.
4. Resolve each domain with `enrichlayer_company_logo_search(q="globex.example")` (free). Keep the match whose `domain.resolved` equals the domain. When several share the domain (hosted pages, affiliates, clubs), keep the one whose `companyName` matches the brand and, among those, the highest `employeeCount`; name the rejected ones. If none matches by name, run `enrichlayer_company_search(q=<brand>)` and accept a result whose domain differs from the input only by TLD (e.g. notion.so vs notion.com), noting the alias. No match → "unresolved", excluded (no credits spent).
5. `enrichlayer_company_enrich(url=..., funding="include", extra="include")` (add `acquisitions="include", exits="include"` only when `include_ma=true`). If `employeeCountOverTime` is listed in `more`, read it with `enrichlayer_results_more(cursor=...)` (counted in the estimate). Latest post: `enrichlayer_company_posts(url=..., page=1, pageSize=1)` (free). Extract: `name`, primary `industries[]`, `companySize.range`, `companySize.employeeCount`, `foundedYear`, total funding (`funding.summary.totalFundingAmountUsd` first; only if missing, sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed rounds)"`), `funding.summary.lastRoundType` / `lastRoundDate`, `stock.ipoStatus`, `jobs.count`, `affiliatedCompanies[]`, the post's `publishedDate` and `title`, and `meta.updatedAt`. With `include_ma`: `acquisitions.acquired[]` count, `acquisitions.acquiredBy`, `exits[]` count.
   **Website check (flag, never a hard exclude):** take the `websiteUrl` host (lowercase, strip protocol, `www.`, path). Ignore link-shortener hosts (bit.ly, lnkd.in, linktr.ee). If the host is neither the domain nor a subdomain of it:
   - exact `domain.resolved` match in step 4 → accepted; add "website on profile differs: <host>" to `missing`;
   - resolved by name → "accepted, flagged" if the brand is the same on another TLD or the input domain appears in `slug.*` or `domain.original`;
   - mark "unconfirmed match" only when name, slug and domain all disagree.
6. **Always render the matrix** from the data in hand after the paid lookups. Unconfirmed matches stay in as columns marked "unconfirmed match: <reason>" and are left out of scoring; list all flags above the matrix and ask for confirmation (or a company profile URL) below it, not instead of it. Stop without a matrix only on 401/403.
7. Headcount growth from `companySize.employeeCountOverTime[]`: take the latest point as "now" and the points nearest `d6` and `d12`; show each point's own date and never interpolate. Growth% = (now − then)/then × 100, one decimal. If no point lies within 45 days of the target date, or then is 0/missing, growth is null with "no data point near d6/d12". Show `headcountGrowthMetrics.quarterlyGrowthRate`, `annualGrowthRate` and `trend` (with `lastComputedAt`) as a cross-check, not a substitute.
8. Hiring: report `jobs.count` as open postings on the company profile as of `meta.updatedAt`, bucketed `0` / `1–9` / `10+` for scoring. It has no titles, locations or posting dates, so it is not a past-month rate. Missing → "not on file"; 0 → "none listed on the profile; may recruit elsewhere". Job search by window or title is not available on v3 yet.
   **M&A rendering (`include_ma=true` only):** an empty or missing `acquisitions.acquired` shows "not on file", never `0`. `acquisitions.acquiredBy` is a single object (never iterate it). `affiliatedCompanies[]`: drop `/showcase/` URLs, label the rest with `relationship` or "declared affiliate (unverified ownership)".
9. Senior hires (opt-in `include_senior_hires=true` only): use the profile URLs the user supplies, or find recent senior hires (see [Finding people](#finding-people)). For each supplied or picked person: `enrichlayer_people_profile_enrich(profile=...)`. Keep the person only if `experience[]` has an entry with no `endDate` whose `company.url` matches the target company URL (normalize trailing slash and `www.`), and a senior `seniority` or `isDecisionMaker: true`. Count those whose `startDate` falls after `d6` (year-only dates are approximate). Label the row "N of M checked profiles", never a company-wide count. Do not guess names or URLs and do not use `relatedProfiles[]` to fill the list.
10. Score each company 0–100 (accepted and flagged matches; not unconfirmed ones). Default: growth 6m (35), growth 12m (25), posting bucket (20: `0` → 0, `1–9` → 10, `10+` → 20), funding recency ≤ 18 months from `funding.summary.lastRoundDate` (20). With `include_senior_hires=true` and URLs supplied for every company: growth 6m (30), growth 12m (20), posting bucket (20), senior hires in 6m (15), funding recency (15); otherwise use the default weights. Normalize growth and hires min–max across the set; missing data scores 0 and is flagged.
11. Write 3–6 findings, each citing a specific cell and its date (e.g. "Globex grew +14.1% from 2026-06 to 2026-12 (employeeCountOverTime) vs our +3.0%").

Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the data point's own date.

### Finding people

Use this when `include_senior_hires=true` and no profile URLs were supplied. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head OR president)", "startDate": {"after": "<d6>"}, "company": {"name": "<company name>"}}}, pageSize=10)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per company, with the same title words and page size, so the rows compare. `totalCount` is an approximate count, because the name can match other firms. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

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
{"as_of": "YYYY-MM-DD", "credits": {"estimate": 0, "actual": 0}, "companies": [{"name": "", "domain": "", "url": "", "match": "accepted | flagged | unconfirmed", "updated_at": "", "employees_now": 0, "employees_now_date": "", "growth_6m_pct": 0.0, "growth_6m_from_date": "", "growth_12m_pct": 0.0, "growth_12m_from_date": "", "headcount_trend": "", "jobs_count": 0, "postings_bucket": "0 | 1-9 | 10+", "senior_hires_6m": null, "senior_hires_checked": 0, "total_funding_usd": null, "total_funding_source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds)", "last_round": {"type": "", "date": ""}, "acquisitions": "not on file", "acquired_by": null, "exits_count": null, "ipo_status": "", "affiliated_companies": [], "latest_post": {"published_date": "", "summary": ""}, "score": 0, "missing": []}]}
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
| `websiteUrl` host differs from the input domain | Follow step 5's website check: accept or flag, keep the column, ask below the matrix; never stop the run or drop paid data. |
| `employeeCountOverTime` in `more` | `enrichlayer_results_more(cursor=...)` once; if it fails, growth is null with "series not retrieved". |
| Senior hires requested without profile URLs | Find them with a people search (see [Finding people](#finding-people)); if none are found or picked, leave the row "not run". Do not guess people. |
| Null/empty | Show "—" or "not on file" and list in `missing`; never estimate a value. |
