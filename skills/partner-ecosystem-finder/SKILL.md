---
name: partner-ecosystem-finder
description: Ranks agencies, consultancies, systems integrators, and tech partners around an ecosystem keyword with Enrich Layer — expands seed partners via similarCompanies or checks a user-supplied company list, proves ecosystem focus from profile text, categories, website technologies and recent posts, adds the open-job count as a hiring signal, and optionally verifies user-supplied Partnerships/Alliances contacts. Use when the user says "find partners in the HubSpot ecosystem", "which of these SIs work with Snowflake", or "build a channel partner list from our seed partners".
---

# Partner Ecosystem Finder

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Build a ranked list of channel / SI / agency partners whose profiles and recent posts show they work in your ecosystem.

Reduced scope on v3: job search and filtered company search are not available on v3 yet. Candidates come from seed partners' `similarCompanies[]` or a company list the user supplies (names, domains or URLs); ecosystem proof comes from the keyword in profile text, categories, website technologies and recent posts; hiring is shown as `jobs.count` (all open postings, not filtered by keyword, no titles). Contacts come from profile URLs the user supplies or from `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `ecosystem_keyword` | Yes | — | Platform or category matched against profiles and posts, e.g. `Salesforce`, `Snowflake`. |
| `seed_partners` | One of these two | — | Known partner company URLs to expand via `similarCompanies[]`. |
| `candidate_companies` | One of these two | — | User-supplied list (names, domains or company URLs, or a CSV/CRM export). Replaces firmographic search, which v3 does not have yet. |
| `keyword_aliases` | No | — | Extra ecosystem terms, e.g. `Dreamforce`, `AppExchange`, `Agentforce`. Without this input, match only `ecosystem_keyword`; do not add aliases yourself. |
| `country` | No | — | ISO alpha-2; drops `similarCompanies` candidates by HQ `location.country`. User-supplied rows are labelled, not dropped (see step 2). |
| `employee_count_min` | No | `11` | Drops 2–10 person shells, using `companySize.range` or `employeeCount`. |
| `max_companies` | No | `10` | Candidates to profile. |
| `contact_profiles` | No | — | Partnerships/Alliances profile URLs per partner, supplied by the user. |
| `find_email` | No | `false` | Opt-in work emails for supplied contacts. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed unquoted, sections as `"include"`.

| Step | Tool | Credits |
|---|---|---|
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| 2 | `enrichlayer_company_search(q=...)` / `enrichlayer_company_logo_search(q=...)` to resolve user-supplied names or domains | 0 |
| 2 | `enrichlayer_company_enrich(url=..., activities="include")` per seed | 1 per seed |
| 3 | `enrichlayer_company_enrich(url=..., activities="include")` per candidate | 1 per candidate |
| 4 | `enrichlayer_company_posts(url=..., page=1, pageSize=50)` (optional deeper post scan) | 0 |
| 5 | `enrichlayer_people_profile_enrich(profile=...)` per supplied contact (opt-in) | 1 per contact |
| 5 | `workEmail="include"` on that call when `find_email=true` | +1 per work email returned |
| 5 | `enrichlayer_work_contact_find(full_name=..., domain=..., limit=3)` fallback | 1 (0 when not found) |

- `activities` is free; no paid sections are requested. 404s and errors are free.
- Example: 2 seeds + 10 candidates, no contacts = `2 + 10` = **12 credits** from stored copies (~1 per partner). Worst case if every profile is fetched live: +9 each = **120 credits**.
- User-supplied list of 10 companies = **10 credits** (worst case 100). Contacts add 1 each, up to 3 with email lookup.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate and wait for confirmation before more than five paid calls or above 20 credits.

## Workflow

1. **Pre-flight:** quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
2. **Collect candidates** (either or both):
   - Per seed: `enrichlayer_company_enrich(url="<seed_url>", activities="include")`; collect unique normalized `similarCompanies[].url` (normalize trailing slashes and `www.`). Drop the seeds themselves and duplicates. These are suggestions, not verified partners: each is profiled in step 3 before ranking.
   - User list: resolve domains with `enrichlayer_company_logo_search(q="<domain>")`, keeping matches whose `domain.resolved` equals the domain. When several pages share the domain, prefer the exact company-name match, then the highest `employeeCount`, and note `N other pages share this domain (regional/subsidiary), not profiled`. On a miss or a name-only row, try `enrichlayer_company_logo_search(q="<name>")`, then `enrichlayer_company_search(q="<name>")`; accept a match only if the name and industry or size are plausible, and say when several match. Never guess a domain or URL; if still unresolved, report `unresolved — supply company URL (1 credit)`.
   - Pre-filter on the free `employeeCount` before any paid call and report `"dropped N rows: below <employee_count_min> employees"`. The `country` HQ drop applies only to `similarCompanies` candidates (`"dropped N similar companies: HQ outside <country>"`). A user-supplied row whose HQ is elsewhere is kept and profiled within budget, labelled `HQ outside <country> (<HQ country>)`, with any same-domain in-country pages from the free search listed as alternatives (e.g. `Accenture Song, New York`). Drop such rows only if the user asks for strict exclusion.
   - Firmographic discovery (industry, specialities, size, country filters) is not available on v3 yet. If the user gives only filters and no seeds or list, say so and ask for seed partners or a company list; do not guess company names.
3. **Profile candidates:** `enrichlayer_company_enrich(url="<company_url>", activities="include")` for up to `max_companies`. Drop rows whose `companySize.range` max is below `employee_count_min`, and `similarCompanies` candidates whose HQ `location.country` (entry with `type: "hq"`) differs from `country`; label (do not drop) user-supplied rows as in step 2. Report counts.
4. **Ecosystem proof** (case-insensitive match on `ecosystem_keyword`; `keyword_aliases` hits are labelled `alias match`):
   - Profile text: `description`, `tagline`; tags: `specialties[]`, `categories[].name`, `industries[].value`.
   - Website: `technologies.items[].name` (shows the company's own site runs the platform; weaker than a services claim).
   - Posts: `activities.posts[].title` with `publishedDate` in the last 90 days. For finalists with no hit in the 10 newest posts, optionally `enrichlayer_company_posts(url="<company_url>", page=1, pageSize=50)` (free). Titles are truncated excerpts, so report a miss as `no keyword in post excerpts (N scanned, <oldest>–<newest date>)`, never as "no posts mention it".
   - Hiring: `jobs.count` is all open postings on the profile. It is not filtered by keyword and carries no titles; show it as `N open jobs (all roles)`. 0 means none listed there; the company may recruit elsewhere. Keyword-filtered job search is not available on v3 yet.
   - Rank by tier, using the highest tier a company reaches:

     | Tier | Evidence | `Evidence tier` label |
     |---|---|---|
     | 1 | Keyword in `tagline` or `description` plus keyword posts in the last 90 days | Strong |
     | 2 | Keyword in `tagline` or `description` only | Strong |
     | 3 | Keyword posts in the last 90 days only | Moderate |
     | 4 | Keyword only in `specialties[]`, `categories` or `industries` tags | Weak |
     | 5 | `technologies` only | Weak |
     | 6 | None — `no ecosystem evidence on file` | None |

     An alias-only hit counts one tier lower than the same exact-keyword hit. Within a tier, order by latest matching post date, then `jobs.count`.
5. **Opt-in contacts:** use `contact_profiles`, or search for Partnerships/Alliances people (see [Finding people](#finding-people)). Confirm cost, then `enrichlayer_people_profile_enrich(profile="<url>")` (add `workEmail="include"` when `find_email=true`). Keep only people with an `experience[]` entry with no `endDate` whose normalized `company.url` equals the partner URL. Never quote `about`. If no work email comes back, `enrichlayer_work_contact_find(full_name="<fullName>", domain="<partner domain>", limit=3)`; only `valid` is confirmed, `catchall` is labelled as such. When none are found or picked, report `contacts: none`.
6. Stamp every fact with `meta.updatedAt` or the post's `publishedDate`; never fabricate. Report the actual total from the summed `creditCost`.

### Finding people

Use this for the opt-in contact step when no `contact_profiles` were supplied. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(partnerships OR alliances OR (channel manager))", "company": {"name": "<company name>"}}}, pageSize=3)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Top-ranked partners only, one search each. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Always show the table. Each keyword post is a linked title with its date, e.g. `[Proud Salesforce Summit partner…](<url>) (2026-12-07)`. Include the Contact column only when `contact_profiles` were supplied; otherwise replace it with one line: `Contacts: not requested (supply profile URLs to verify)`. List unresolved rows and same-domain notes below the table.

| Rank | Partner | Size | Country | Source (list / similar to seed) | Evidence tier | Ecosystem evidence | Latest keyword post | Open jobs (all roles) | Contact |
|---|---|---|---|---|---|---|---|---|---|

Emit the JSON only when the user asks for an export or the input was a CSV/CRM file:

```json
{"ecosystem_keyword": "", "partners": [{"name": "", "url": "", "websiteUrl": "", "companySize": {"range": [0, 0]}, "country": "", "source": "list|similar:<seed>", "hq_note": "", "evidence_tier": "Strong|Moderate|Weak|None", "evidence": {"profile_text": [], "technologies": [], "keyword_posts": [{"title": "", "url": "", "publishedDate": "YYYY-MM-DD"}]}, "jobs_count": "N|not on file", "contacts": [{"fullName": "", "jobTitle": "", "profile_url": "", "work_email": {"status": "not_requested|valid|catchall|not_found", "value": null}}], "as_of": "<meta.updatedAt>"}], "not_available_on_v3": ["keyword job search", "filtered company search"], "credits_estimated": 0, "credits_used": 0}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (URL format, `pageSize` ≤ 50); not charged. |
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits or no access — stop and return ranked partners so far with credits used. |
| 404 | Company or person not found (free) — drop and note. |
| 409 | Fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`; label data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark the row `unknown (5xx)`. |
| Only filters given, no seeds or list | Say filtered company search is not available on v3 yet; ask for seeds or a company list. |
| All rows dropped by HQ or size filter | Report the counts; suggest other seeds or a wider list. |
| `jobs.count` 0 or missing | `0 open jobs listed (may recruit elsewhere)` or `not on file`; rank lower, do not drop. |
| No contact passes the current-role check | Report `no current partnerships contact among the people checked`. |
| Email candidate `catchall` / not found | Label `catchall (unconfirmed)` / `not_found`; never guess addresses. |
