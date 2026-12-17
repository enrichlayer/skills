---
name: ghost-job-detector
description: Reduced scope on v3 (no job search or job posting data) - compare a company's open-posting count (jobs.count) with its dated 6-month headcount change and hiring posts, and score any posting details the user pastes (posted date, applicants, description), to flag likely ghost or evergreen hiring. Use when asked "is this job real", "are they actually hiring", "ghost jobs at", "evergreen postings", or "which of these companies is really growing".
---

# Ghost Job Detector

**Reduced scope on v3.** v3 has no job search or job posting lookup, so the skill cannot list a company's postings, read their dates, applicant counts or descriptions, or open a job URL. It compares the number of open postings on the company profile (`jobs.count`, no titles or dates) with the dated 6-month headcount change (`companySize.employeeCountOverTime`, `headcountGrowthMetrics`) and recent hiring posts on the company page (`get_company_posts`, free). Posting age, applicant counts and description wording are scored only when the user pastes them.

Every classification is an **evidence-based likelihood, never proof**: a stale posting can still be a real backfill, and companies may recruit elsewhere.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 1–10 company domains or company profile URLs. For a single posting, the hiring company's URL or domain |
| `postings` | No | none | Posting details the user pastes, per company: title, posted date or "posted N days ago", applicant count, description text. The only source of posting age, applicants and wording on v3 |
| `role_keyword` | No | none | Used to scan pasted descriptions and company post titles. `jobs.count` cannot be filtered by role |
| `joiner_profiles` | No | none | Opt-in: up to 5 profile URLs the user supplies to check for recent joiners. v3 has no employee list, so the skill does not find joiners itself |

A job posting URL alone is not enough: v3 cannot open job postings. Ask the user for the hiring company's URL or domain and, if they want the posting scored, its posted date, applicant count and description text.

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Domain → company profile URL (`linkedinUrl`, match on `domain.resolved`) |
| `search_companies` | 0 | Name → company profile URL when only a name is given |
| `get_company_profile` | 1 base (no paid sections asked); +9 if fetched live | `jobs.count`, `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `meta.updatedAt` |
| `get_company_posts` | 0 | Recent company-page posts with `publishedDate`, scanned for hiring wording |
| `get_person_profile` | 1 base; +9 if fetched live | Opt-in only: verify user-supplied joiner profiles via `experience[]` |

Estimate (stored copies):
- Per company: **1 credit** (domain resolution and posts are free). Worst case 10 if the profile has to be fetched live.
- 10 companies by domain: **10 credits**, worst case 100.
- Opt-in joiner check: **1 per supplied profile**, so up to 5 per company; worst case 50.
- Pasted posting details are scored locally: 0 credits.

Rules:
- No credit-balance tool exists. Quote the estimate (stored copy and live worst case) and wait for confirmation before more than five paid calls or above 20 credits; confirm the joiner check separately.
- Ask for no paid sections: `funding`, `exits`, `acquisitions` and `extra` are not used.
- Keep the default `maxAgeSeconds` (30 days) unless the user asks for fresh data; a small value forces a live fetch (+9, up to 5 minutes).
- Sum `creditCost` from every answer and report the actual total next to the estimate.

## Workflow

1. **Say what v3 cannot do.** Open with one line: "v3 has no job search or job posting lookup; posting age, applicants and wording come only from details you paste." If the user gave only a job URL, ask for the company URL or domain (and optionally the posting details) and stop until they reply.
2. **Quote and confirm.** Show the estimate (1/company, worst case 10/company; +1 per joiner profile) and wait for confirmation when the thresholds above are crossed.
3. **Resolve companies (free).**
   - Domain: `search_company_logos(q="acme.example")`; keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`.
   - Name: `search_companies(q="Acme")`; pick by domain, location and size, and say when several match.
   - No match: report `company not resolved` (0 credits) and skip it.
4. **Profile.** `get_company_profile(url="<company_url>")` and read:
   - `jobs.count`: open postings on the company profile. No titles, locations, dates or descriptions. Missing means "not on file"; 0 means none listed there.
   - `companySize.employeeCountOverTime[]`: take the latest point and the point nearest 6 months before it. Show both points' own dates. Never interpolate. If no point lies within about 45 days of the 6-month mark, mark the 6m Δ `not on file` and show `headcountGrowthMetrics.quarterlyGrowthRate` / `annualGrowthRate` / `trend` instead, labelled as such.
   - `companySize.employeeCount` for scale, and `meta.updatedAt` as the record date.
5. **Hiring posts (free).** `get_company_posts(url="<company_url>", page=1, pageSize=50)`. Scan `posts[].title` for "hiring", "join our team", "open roles", or `role_keyword`; report the count and the newest matching `publishedDate`. These are company-page posts, not job postings; never present them as postings.
6. **Score pasted posting details (free, only if supplied).**
   - Age in days from the posted date the user gave.
   - Applicants: render 200 or more as `"200+"`.
   - Description: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings), then look for "evergreen", "pipeline", "talent pool" or "future opportunities" wording.
   - Mark these columns "user-supplied". Without pasted details show `—`, never a guessed value.
7. **Opt-in joiner check** (only when the user supplies `joiner_profiles` and confirms the cost): `get_person_profile(profile="<profile_url>")` per URL, up to 5. Keep only profiles with an `experience[]` entry with no `endDate` whose `company.url` matches the company URL (normalize trailing slashes and `www.`); report its `title` and `startDate` as evidence of real hiring. Same-name companies do not count. v3 cannot find recent joiners on its own; do not guess profile URLs.
8. **Classify** (likelihood, not proof):
   - **LIKELY ACTIVE HIRING**: `jobs.count` > 0 AND positive 6m headcount Δ, with any pasted posting ≤ 14 days old or a hiring post in the last 30 days.
   - **MIXED / COMPETITIVE**: pasted applicants `200+`, OR flat 6m Δ (within ±2%) with postings open.
   - **EVERGREEN / STALLED SIGNAL**: `jobs.count` > 0 AND flat or negative 6m Δ with a pasted posting older than 45–60 days or evergreen/pipeline wording; OR `jobs.count` > 0 with a negative 6m Δ and no hiring post in 90 days. Always state caveats: replacement backfills, reposting cadence, recruiting elsewhere.
   - **NO POSTINGS LISTED (insufficient data)**: `jobs.count` is 0 or not on file. Report the 6m Δ alone and note the company may recruit elsewhere. Never label it MIXED or EVERGREEN.
   - Without pasted details, say the signal rests on posting count and headcount only. Headcount can lag announced layoffs.

## Output Format

```
Ghost job audit — 2026-12-17 (likelihood, not proof)
v3 has no job search or job posting lookup: posting age, applicants and wording are user-supplied where shown.

| Company | Open postings (jobs.count) | Posting age (user-supplied) | Applicants (user-supplied) | JD wording | Hiring posts (newest) | 6m Δ headcount | Signal |
|---|---|---|---|---|---|---|---|
| acme.example | 48 | 92d | 200+ | "talent pool" | 0 in 90d | −4% (2026-06-01 → 2026-12-01) | EVERGREEN / STALLED SIGNAL |
| globex.example | 4 | — | — | — | 2 (2026-12-09) | +9% (2026-06-01 → 2026-12-01) | LIKELY ACTIVE HIRING |
| initech.example | 0 | — | — | — | 0 | +1% (2026-06-01 → 2026-12-01) | NO POSTINGS LISTED (insufficient data) |

Joiners checked (user-supplied, acme.example): 1 of 3 current, Data Engineer since 2026-10
Caveats: stale postings can be real backfills; companies may recruit elsewhere; jobs.count has no titles or dates.
Credits: estimate 6 = 3 companies + 3 joiner profiles (worst case 60 if all fetched live); actual 6 (sum of creditCost)
```

## Error Handling

- **400**: bad parameter (malformed URL, `pageSize` out of range); fix the input and retry once.
- **401**: authentication failed; stop and ask the user to reconnect the MCP server.
- **403**: out of credits or no access; stop, report what finished and the credits spent so far.
- **404**: company or profile not found (free); report `not found` and continue with the rest.
- **409**: a fresh copy could not be fetched and the stored one is older than `maxAgeSeconds`; retry with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age (not charged).
- **429**: rate limited; wait and retry once, then continue with the remaining companies.
- **5xx**: retry once; then mark the company `unavailable` and continue (not charged).
- **No `employeeCountOverTime` points**: mark `6m Δ not on file`, use `headcountGrowthMetrics` if present, and classify on postings evidence only.
