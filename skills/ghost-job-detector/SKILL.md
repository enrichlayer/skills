---
name: ghost-job-detector
description: Reduced scope on v3 (no job search or job posting data) - compare a company's open-posting count (jobs.count) with its dated 6-month headcount change and hiring posts, and score any posting details the user pastes (posted date, applicants, description), to flag likely ghost or evergreen hiring. Use when asked "is this job real", "are they actually hiring", "ghost jobs at", "evergreen postings", or "which of these companies is really growing".
---

# Ghost Job Detector

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

**Reduced scope on v3.** v3 has no job search or job posting lookup, so the skill cannot list a company's postings, read their dates, applicant counts or descriptions, or open a job URL. It compares the number of open postings on the company profile (`jobs.count`, no titles or dates) with the dated 6-month headcount change (`companySize.employeeCountOverTime`, `headcountGrowthMetrics`) and recent hiring posts on the company page (`enrichlayer_company_posts`, free). Posting age, applicant counts and description wording are scored only when the user pastes them.

Every classification is an **evidence-based likelihood, never proof**: a stale posting can still be a real backfill, and companies may recruit elsewhere.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes | — | 1–10 company domains or company profile URLs. For a single posting, the hiring company's URL or domain |
| `postings` | No | none | Posting details the user pastes, per company: title, posted date or "posted N days ago", applicant count, description text. The only source of posting age, applicants and wording on v3 |
| `role_keyword` | No | none | Used to scan pasted descriptions and company post titles. `jobs.count` cannot be filtered by role |
| `joiner_profiles` | No | none | Opt-in: up to 5 profile URLs to check for recent joiners. When the user asks for joiners without URLs, the skill searches (see [Finding people](#finding-people)) |

A job posting URL alone is not enough: v3 cannot open job postings. Ask the user for the hiring company's URL or domain and, if they want the posting scored, its posted date, applicant count and description text.

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds recent joiners when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (`linkedinUrl`, match on `domain.resolved`) |
| `enrichlayer_company_search` | 0 | Name → company profile URL when only a name is given |
| `enrichlayer_company_enrich` | 1 base (no paid sections asked); +9 if fetched live | `jobs.count`, `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `meta.updatedAt` |
| `enrichlayer_results_more` | 1 per page of `employeeCountOverTime`; 0 for posts pages | Read the headcount series when it is left out of the profile answer and named in `more` |
| `enrichlayer_company_posts` | 0 | Recent company-page posts with `publishedDate`, scanned for hiring wording |
| `enrichlayer_people_profile_enrich` | 1 base; +9 if fetched live | Opt-in only: verify supplied or picked joiners via `experience[]` |

Estimate (stored copies):
- Per company: **1 credit**; **2–3** for large companies whose headcount series must be paged with `enrichlayer_results_more` (domain resolution and posts are free). Worst case +9 if the profile has to be fetched live.
- 10 companies by domain: **10–30 credits**, worst case 100 if all fetched live, plus paging.
- Opt-in joiner check: **1 per supplied profile**, so up to 5 per company; worst case 50.
- Pasted posting details are scored locally: 0 credits.

Rules:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored copy and live worst case) and wait for confirmation before more than five paid calls or above 20 credits; confirm the joiner check separately.
- Ask for no paid sections: `funding`, `exits`, `acquisitions` and `extra` are not used.
- Keep the default `maxAgeSeconds` (30 days) unless the user asks for fresh data; a small value forces a live fetch (+9, up to 5 minutes).
- Sum `creditCost` from every answer and report the actual total next to the estimate, itemising profile credits and `enrichlayer_results_more` paging credits separately.

## Workflow

1. **Say what v3 cannot do.** A one-sentence verdict may come first; directly after it (or first, if there is no verdict) put: "v3 has no job search or job posting lookup; posting age, applicants and wording come only from details you paste." If the user gave only a job URL, ask for the company URL or domain (and optionally the posting details) and stop until they reply.
2. **Quote and confirm.** Show the estimate (1/company, 2–3 for large companies needing headcount paging, worst case +9/company live; +1 per joiner profile) and wait for confirmation when the thresholds above are crossed.
3. **Resolve companies (free).**
   - Domain: `enrichlayer_company_logo_search(q="acme.example")`; keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`.
   - Name: `enrichlayer_company_search(q="Acme")`; pick by domain, location and size, and say when several match.
   - No match: report `company not resolved` (0 credits) and skip it.
4. **Profile.** `enrichlayer_company_enrich(url="<company_url>")` and read:
   - `jobs.count`: open postings on the company profile, a single undated number. v3 has no dated job-count history: never cite earlier counts or a posting trend. No titles, locations, dates or descriptions. Missing means "not on file"; 0 means none listed there. Exactly 1,000 may be a cap: render it "1,000 (possibly capped)" and compute no ratios from it.
   - `companySize.employeeCountOverTime[]`: if it is named in `more` instead of `data` (large companies), each `enrichlayer_results_more(cursor=...)` page costs 1 credit, the list is oldest-first, and the latest points are on the last page (about 680 points per page). Add ceil(items/680) credits per company to the quote before paging. If that pushes the run over the confirmed budget, skip paging and use `headcountGrowthMetrics`, labelled as such.
   - Take the latest point and the point nearest 6 months before it. Show both points' own dates. Never interpolate. If no point lies within about 45 days of the 6-month mark, mark the 6m Δ `not on file` and show `headcountGrowthMetrics.quarterlyGrowthRate` / `annualGrowthRate` / `trend` instead, labelled as such.
   - **Step changes:** scan the points inside the 6-month window. If one step between consecutive points accounts for more than half of the Δ, flag a "step change" (dates and values), also report the Δ from the first point after the step to the latest point, and classify on that post-step Δ. Do not guess the cause of the step.
   - `companySize.employeeCount` for scale, and `meta.updatedAt` as the record date (shown per company in the output).
5. **Hiring posts (free).** `enrichlayer_company_posts(url="<company_url>", page=1, pageSize=50)`. If the oldest `publishedDate` on the page is newer than 90 days ago, fetch the next page (free), up to 4 pages, until 90 days are covered. Always state the date span scanned. Scan `posts[].title` for "hiring", "join our team", "open roles", or `role_keyword`; report the count and the newest matching `publishedDate`. These are company-page posts, not job postings; never present them as postings.
6. **Score pasted posting details (free, only if supplied).**
   - Age in days from the posted date the user gave.
   - Applicants: render 200 or more as `"200+"`.
   - Description: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings), then look for "evergreen", "pipeline", "talent pool" or "future opportunities" wording.
   - Mark these columns "user-supplied". Without pasted details show `—`, never a guessed value.
7. **Opt-in joiner check** (only when the user asks for it and confirms the cost): `enrichlayer_people_profile_enrich(profile="<profile_url>")` per URL, up to 5. Keep only profiles with an `experience[]` entry with no `endDate` whose `company.url` matches the company URL (normalize trailing slashes and `www.`); report its `title` and `startDate` as evidence of real hiring. Same-name companies do not count. Without `joiner_profiles`, search by role and start date (see [Finding people](#finding-people)); do not guess profile URLs.
8. **Classify** (likelihood, not proof). 6m Δ (post-step Δ when a step change was flagged) is positive above +2%, flat within ±2%, negative below −2%.
   - **LIKELY ACTIVE HIRING**: `jobs.count` > 0 AND positive 6m headcount Δ, with any pasted posting ≤ 14 days old or a hiring post in the last 30 days.
   - **GROWING, HIRING UNCONFIRMED**: `jobs.count` > 0 AND positive 6m Δ, with no pasted posting and no hiring post in the last 30 days. Say the signal rests on posting count and headcount only.
   - **MIXED / COMPETITIVE**: pasted applicants `200+`, OR flat 6m Δ with postings open.
   - **EVERGREEN / STALLED SIGNAL**: `jobs.count` > 0 AND flat or negative 6m Δ with a pasted posting older than 45–60 days or evergreen/pipeline wording; OR `jobs.count` > 0 with a negative 6m Δ and no hiring post in 90 days. Always state caveats: replacement backfills, reposting cadence, recruiting elsewhere.
   - **NO POSTINGS LISTED (insufficient data)**: `jobs.count` is 0 or not on file. Report the 6m Δ alone and note the company may recruit elsewhere. Never label it MIXED or EVERGREEN.
   - Without pasted details, say the signal rests on posting count and headcount only. Headcount can lag announced layoffs.

### Finding people

Use this when the user asks whether anyone joined recently and gave no `joiner_profiles`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "<role words from the posting>", "startDate": {"after": "<posting date or 6 months ago>"}, "company": {"name": "<company name>"}}}, pageSize=5)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Finding nobody is not proof that no one was hired: profiles lag. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```
Ghost job audit — 2026-12-17 (likelihood, not proof)
v3 has no job search or job posting lookup: posting age, applicants and wording are user-supplied where shown.

| Company | Record date (meta.updatedAt) | Open postings (jobs.count) | Posting age (user-supplied) | Applicants (user-supplied) | JD wording | Hiring posts (newest; span scanned) | 6m Δ headcount | Signal |
|---|---|---|---|---|---|---|---|---|
| acme.example | 2026-12-02 | 48 | 92d | 200+ | "talent pool" | 0 (2026-09-10 → 2026-12-16) | −4% (2026-06-01 → 2026-12-01) | EVERGREEN / STALLED SIGNAL |
| globex.example | 2026-12-05 | 4 | — | — | — | 2, newest 2026-12-09 (2026-08-01 → 2026-12-15) | +9% (2026-06-01 → 2026-12-01) | LIKELY ACTIVE HIRING |
| hooli.example | 2026-12-08 | 1,000 (possibly capped) | — | — | — | 0 (2026-09-12 → 2026-12-14) | +8% (2026-06-08 → 2026-12-07); step change 2026-07-07 (15,850 → 16,700); post-step +2.4% (2026-07-07 → 2026-12-07) | GROWING, HIRING UNCONFIRMED |
| initech.example | 2026-11-20 | 0 | — | — | — | 0 (2026-05-02 → 2026-12-01) | +1% (2026-06-01 → 2026-12-01) | NO POSTINGS LISTED (insufficient data) |

Joiners checked (user-supplied, acme.example): 1 of 3 current, Data Engineer since 2026-10
Caveats: stale postings can be real backfills; companies may recruit elsewhere; jobs.count has no titles or dates.
Credits: estimate 9 = 4 profiles + 2 headcount pages + 3 joiner profiles (worst case +9 per profile fetched live); actual 9 = 4 profile + 2 paging + 3 joiner (sum of creditCost)
```

Omit the Posting age, Applicants and JD wording columns when no posting details were pasted; the v3 limitation line covers them.

## Error Handling

- **400**: bad parameter (malformed URL, `pageSize` out of range); fix the input and retry once.
- **401**: authentication failed; stop and ask the user to reconnect the MCP server.
- **403**: out of credits or no access; stop, report what finished and the credits spent so far.
- **404**: company or profile not found (free); report `not found` and continue with the rest.
- **409**: a fresh copy could not be fetched and the stored one is older than `maxAgeSeconds`; retry with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age (not charged).
- **429**: rate limited; wait and retry once, then continue with the remaining companies.
- **5xx**: retry once; then mark the company `unavailable` and continue (not charged).
- **No `employeeCountOverTime` points**: mark `6m Δ not on file`, use `headcountGrowthMetrics` if present, and classify on postings evidence only.
