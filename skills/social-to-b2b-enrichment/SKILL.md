---
name: social-to-b2b-enrichment
description: Turns 1–25 X/Twitter handles or URLs (or Facebook profile URLs) into B2B person profiles — current role, employer, career history, recent posts — plus deduplicated employer firmographics and funding, using the Enrich Layer v3 tools. Use when the user says "who is behind these X handles", "enrich these Twitter accounts", "social to B2B", or "turn these social profiles into leads".
---

# Social-to-B2B Enrichment

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Resolve social handles into professional profiles and their employers, keeping unresolved or pseudonymous handles clearly separate.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `handles` | Yes | — | 1–25 items: bare `@handle`, `https://x.com/<handle>`, `https://twitter.com/<handle>`, or `https://www.facebook.com/<id>`. |
| `include_employers` | No | `true` | Enrich each unique current employer with firmographics and funding. |
| `include_pictures` | No | `false` | Add person and company image URLs from the profiles already fetched (no extra call). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | When |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds coworkers at an employer when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich(twitter="https://x.com/<handle>", activities="include")` | 1 per profile found (`activities` free); 404 free; +9 if fetched live | Every X/Twitter handle. |
| `enrichlayer_people_profile_enrich(facebook="<url>", activities="include")` | 1 per profile found; 404 free; +9 if fetched live | Every Facebook URL. |
| `enrichlayer_company_enrich(url="<company url>", funding="include", extra="include")` | 1 base + 1 `funding` + 1 `extra` when each returns data = up to 3 per unique employer; +9 if fetched live | Current employers with a company profile URL. |
| `enrichlayer_company_search(q="<company name>")` | 0 | Fallback only when the current experience has a company name but no `company.url`. |
| `enrichlayer_results_more(cursor="<cursor>")` | 1 per page (charged like the person lookup) | Only for `experience` or `activities.posts` left out of `data` and named in `more` (see step 3). |

- People (stored copies): `handles × 3` as a ceiling (1 base + up to 2 paged lists: one page of `experience`, one of `activities.posts`). 404s cost 0. Full career history can add more `experience` pages; say so when it is requested.
- Employers (stored copies): `unique_employers × 3`. The count is unknown until profiles return (one person can hold many ongoing roles), so it is quoted separately in step 6.
- Worst case: +9 per profile or page fetched live (not looked up in the last 30 days): `handles × 12 + unique_employers × 12`. Example: 10 handles ≈ **30** stored / **120** worst case; then 7 primary employers ≈ **21** / **84**.
- `enrichlayer_credits_check` reads the remaining balance for free. Do not state a balance you have not read with `enrichlayer_credits_check`; report the actual total from the summed `creditCost` of every answer.
- Do not include `careerInsight`, `socialLink`, or any contact section on person profiles: the output does not use them and each adds credits.
- Do not pass `maxAgeSeconds` unless the user asks for fresh data; a small value forces a live fetch (+9, up to 5 minutes).

## Workflow

1. **Normalize:** convert bare `@handle` to `https://x.com/<handle>`; rewrite `twitter.com` to `x.com`; lowercase the handle; strip query strings, fragments, and trailing slashes. Deduplicate. Cap at 25 and say what was dropped.
2. **Quote A (people):** always print the quote as a message before the first paid call: `handles × 3` stored and `handles × 12` worst case, stating that employer cost is unknown until profiles return. If the user pre-approved a cap that covers the stored-copy estimate, proceed without waiting; if the worst case exceeds the cap, say so in the quote, then stop before any call that could breach it. Otherwise wait for confirmation.
3. **Resolve people:** for each X URL call `enrichlayer_people_profile_enrich(twitter="https://x.com/<handle>", activities="include")`; for Facebook URLs call `enrichlayer_people_profile_enrich(facebook="<url>", activities="include")`. Keep each answer's `creditCost`. If `more` names a left-out list: for `activities.posts`, read only the first page with `enrichlayer_results_more`; for `experience`, read the first page, and page on until complete only when career history is requested. Never call a cursor twice.
4. **Classify:** a handle is **Resolved** when the response has `slug.linkedin` and at least one `experience[]` entry. A 404, an empty body, or a profile with no `experience[]` and no `headline` is **Unresolved / Pseudonymous** — report it honestly and never guess an identity.
5. **Current role:** ongoing roles are `experience[]` entries with no `endDate` (a year-only `endDate` equal to the current year is approximate: keep it and label it `approx (year-only)`). The **primary employer** is the ongoing entry whose `title` matches `jobTitle` (tie-break: first listed); every other ongoing entry (board, advisory, academic, investor roles) is an **Other current affiliation**. Summarize the role in your own words from `experience[]`, `headline`, and the 3 most recent `activities.posts[]` (`title`, `publishedDate`). **Never quote the person `about` text verbatim.** Education is out of scope unless asked.
6. **Dedupe employers and Quote B:** collect primary-employer `company.url`s; normalize trailing slashes and `www.`, then deduplicate across all people. List them with `count × 3` stored and `count × 12` worst case, plus actual spend so far; confirm, or proceed if the total fits the pre-approved cap.
7. **Enrich employers** (if `include_employers`): `enrichlayer_company_enrich(url="<company url>", funding="include", extra="include")` for primary employers. List other current affiliations by name and title only; enrich them only on request or while a stated budget allows, in `experience[]` order. Read `funding.summary.totalFundingAmountUsd` first; individual `funding.rounds[].moneyRaisedUsd` can be missing. Take the last round from `funding.summary.lastRoundType` and `lastRoundDate`. When `companyType` is `PUBLIC_COMPANY` (or `stock.tickerSymbol` is present), show Total Funding as `public company — rounds on file not meaningful` and set `funding_caveat` in the JSON. When `funding` is absent, write only `not on file`, with no explanation. If a role has only `company.name`, call `enrichlayer_company_search(q="<name>")` (free); continue only when one result clearly matches (by `domain.resolved` against `company.websiteUrl`, location, or size), flag it as a name match, and use its `linkedinUrl`. If several match or none does, report `employer not matched` and do not pick one.
8. **Pictures** (optional): use `profileImageUrl.linkedin` from the person and company answers already fetched. Image URLs can expire — download or mirror them rather than hotlinking permanently.
9. Report missing fields as `not on file`, never `0`. Show dates as returned (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). Fill every **As of** cell with `meta.updatedAt` from its answer.

### Finding people

Use this only when the user asks for other people at an employer. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "finance", "company": {"name": "<company name>"}}}, pageSize=10)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

**Resolved B2B Profiles**

| Handle | Name | Current Role | Primary Employer | Location | Recent Posts (title → url, date) | As of |
|---|---|---|---|---|---|---|

**Other Current Affiliations** (ongoing roles besides the primary employer; enriched only on request)

| Handle | Company | Title | Start |
|---|---|---|---|

**Career History** (one table per person, newest first, max 10 rows, then `N more in JSON`)

| Title | Company | Start | End |
|---|---|---|---|

**Employer Firmographics** (deduplicated)

| Company | Industry | Size | HQ | Total Funding (USD) | Last Round | People Linked | As of |
|---|---|---|---|---|---|---|---|

Size is `employeeCount` (range `companySize.range`); flag it when the count falls outside the range.

**Unresolved / Pseudonymous Handles**

| Handle | Reason (404 / no experience / thin profile) |
|---|---|

JSON (`experience` holds every entry read; dates as returned: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`):

```json
{"resolved": [{"handle": "https://x.com/example", "profile_url": "", "fullName": "", "role_summary": "", "jobTitle": "", "company": {"name": "", "url": ""}, "other_affiliations": [{"company": "", "url": "", "title": "", "startDate": "", "enriched": false}], "experience": [{"title": "", "company": "", "startDate": "", "endDate": null}], "experience_total": 0, "experience_read": 0, "recent_posts": [{"title": "", "url": "", "publishedDate": ""}], "updatedAt": ""}], "employers": [{"url": "", "name": "", "industry": "", "employeeCount": null, "companySize": [0, 0], "hq": "", "totalFundingAmountUsd": null, "funding_caveat": null, "lastRoundType": "", "lastRoundDate": "", "name_match": false, "people": ["https://x.com/example"], "updatedAt": ""}], "unresolved": [{"handle": "", "reason": "404"}], "credits_estimated": 0, "credits_worst_case": 0, "credits_actual": 0, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad input (malformed handle or URL): fix the normalization once, otherwise list the handle as unresolved. |
| 401 | Authentication failed: stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access: stop, report what finished and the actual credits used, and offer to run the remaining handles later. |
| 404 | Free. Person: list under Unresolved / Pseudonymous; no retry, no guessing. Company: report `employer not on file`. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds`: retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the row with its age. Not charged. |
| 429 | Back off and retry once; report any skipped handles. |
| 5xx | Retry once after a short wait; otherwise list the handle or company as `not fetched (server error)`. Not charged. |
| Profile with no current experience | Keep in Resolved with role `not on file`; skip employer enrichment. |
| `enrichlayer_company_search` has no clear match | Report `employer not matched`; do not guess a company. |
| More than 25 handles | Process the first 25 and list the rest as deferred. |
| Request for coworkers or other people at an employer | Search by company and role (see [Finding people](#finding-people)), or enrich profile URLs the user supplies. |
