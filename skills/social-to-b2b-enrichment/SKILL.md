---
name: social-to-b2b-enrichment
description: Turns 1–25 X/Twitter handles or URLs (or Facebook profile URLs) into B2B person profiles — current role, employer, career history, recent posts — plus deduplicated employer firmographics and funding, using the Enrich Layer v3 tools. Use when the user says "who is behind these X handles", "enrich these Twitter accounts", "social to B2B", or "turn these social profiles into leads".
---

# Social-to-B2B Enrichment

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
| `get_person_profile(twitter="https://x.com/<handle>", activities="include")` | 1 per profile found (`activities` free); 404 free; +9 if fetched live | Every X/Twitter handle. |
| `get_person_profile(facebook="<url>", activities="include")` | 1 per profile found; 404 free; +9 if fetched live | Every Facebook URL. |
| `get_company_profile(url="<company url>", funding="include", extra="include")` | 1 base + 1 `funding` + 1 `extra` when each returns data = up to 3 per unique employer; +9 if fetched live | Current employers with a company profile URL. |
| `search_companies(q="<company name>")` | 0 | Fallback only when the current experience has a company name but no `company.url`. |

- Estimate (stored copies): `handles × 1 + unique_employers × 3`. Handles that 404 cost 0, so this is a ceiling. Example: 10 handles at 7 unique employers ≈ `10 + 21` = **31 credits**.
- Worst case: +9 per profile that has to be fetched live (not looked up in the last 30 days). For the example: `31 + 17 × 9` = **184 credits**. Quote both, then wait for confirmation before paid calls.
- There is no credit-balance tool. Do not claim to know the remaining balance; report the actual total from the summed `creditCost` of every answer.
- Do not include `careerInsight`, `socialLink`, or any contact section on person profiles: the output does not use them and each adds credits.
- Do not pass `maxAgeSeconds` unless the user asks for fresh data; a small value forces a live fetch (+9, up to 5 minutes).

## Workflow

1. **Normalize:** convert bare `@handle` to `https://x.com/<handle>`; rewrite `twitter.com` to `x.com`; lowercase the handle; strip query strings, fragments, and trailing slashes. Deduplicate. Cap at 25 and say what was dropped.
2. **Quote:** show the stored-copy estimate and the live-fetch worst case from the budget table; wait for confirmation.
3. **Resolve people:** for each X URL call `get_person_profile(twitter="https://x.com/<handle>", activities="include")`; for Facebook URLs call `get_person_profile(facebook="<url>", activities="include")`. Keep each answer's `creditCost`.
4. **Classify:** a handle is **Resolved** when the response has `slug.linkedin` and at least one `experience[]` entry. A 404, an empty body, or a profile with no `experience[]` and no `headline` is **Unresolved / Pseudonymous** — report it honestly and never guess an identity.
5. **Current role:** pick `experience[]` entries with no `endDate`. A year-only `endDate` equal to the current year is approximate: keep the role and label it `approx (year-only)`. Use `headline` and `jobTitle` as a cross-check. Summarize the role in your own words from `experience[]`, `headline`, and the 3 most recent `activities.posts[]` (`title`, `publishedDate`). **Never quote the person `about` text verbatim.**
6. **Dedupe employers:** collect `experience[].company.url` from current roles; normalize trailing slashes and `www.`, then deduplicate across all people.
7. **Enrich employers** (if `include_employers`): `get_company_profile(url="<company url>", funding="include", extra="include")`. Read `funding.summary.totalFundingAmountUsd` first; individual `funding.rounds[].moneyRaisedUsd` can be missing. Take the last round from `funding.summary.lastRoundType` and `lastRoundDate`. If a current role has only `company.name`, call `search_companies(q="<name>")` (free); continue only when one result clearly matches (by `domain.resolved` against `company.websiteUrl`, location, or size), flag it as a name match, and use its `linkedinUrl`. If several match or none does, report `employer not matched` and do not pick one.
8. **Pictures** (optional): use `profileImageUrl.linkedin` from the person and company answers already fetched. Image URLs can expire — download or mirror them rather than hotlinking permanently.
9. Report missing fields as `not on file`, never `0`. Stamp every row with `meta.updatedAt` from its answer.

## Output Format

**Resolved B2B Profiles**

| Handle | Name | Current Role | Company | Location | Recent Posts (title → url, date) |
|---|---|---|---|---|---|

**Employer Firmographics** (deduplicated)

| Company | Industry | Size | HQ | Total Funding (USD) | Last Round | People Linked |
|---|---|---|---|---|---|---|

**Unresolved / Pseudonymous Handles**

| Handle | Reason (404 / no experience / thin profile) |
|---|---|

JSON:

```json
{"resolved": [{"handle": "https://x.com/example", "profile_url": "", "fullName": "", "role_summary": "", "jobTitle": "", "company": {"name": "", "url": ""}, "experience": [{"title": "", "company": "", "startDate": "YYYY-MM", "endDate": null}], "recent_posts": [{"title": "", "url": "", "publishedDate": ""}], "updatedAt": ""}], "employers": [{"url": "", "name": "", "industry": "", "companySize": [0, 0], "hq": "", "totalFundingAmountUsd": null, "lastRoundType": "", "lastRoundDate": "", "name_match": false, "people": ["https://x.com/example"], "updatedAt": ""}], "unresolved": [{"handle": "", "reason": "404"}], "credits_estimated": 0, "credits_worst_case": 0, "credits_actual": 0, "as_of": "YYYY-MM-DD"}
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
| `search_companies` has no clear match | Report `employer not matched`; do not guess a company. |
| More than 25 handles | Process the first 25 and list the rest as deferred. |
| Request for coworkers or other people at an employer | Employee lists and person search are not available on v3 yet: say so, and offer to enrich profile URLs the user supplies instead. |
