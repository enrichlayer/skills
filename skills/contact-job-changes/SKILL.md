---
name: contact-job-changes
description: Check whether CRM contacts are still at their recorded company, promoted, retitled, or moved, from their profile URL or email on file, and profile the new employers of movers. Use for "which of my contacts changed jobs", "find stale CRM records", or "track champions who moved". Contacts with only a name and old company are found with a people search.
---

# Contact Job Changes

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Classify each CRM contact as `STILL_THERE`, `PROMOTED`, `TITLE_CHANGED`, `MOVED`, or `UNVERIFIED`, compute the stale rate, and profile movers' new employers.

Each row needs a profile URL, an email on file, or a name plus the recorded company (see [Finding people](#finding-people)); rows with none of these are reported `UNVERIFIED (needs profile URL)`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `contacts` | Yes | — | Rows with `profile_url`, or `email`, or `{first_name, last_name, company, company_domain}`. A CSV or CRM export works. |
| `recorded_title` | No | — | Title on file; needed to detect promotions. |
| `recorded_company_url` | No | — | Company profile URL on file. Otherwise resolved free from `company_domain` or `company`. |
| `profile_new_employer` | No | `true` | `enrichlayer_company_enrich` for movers' new companies. |
| `include_funding` | No | `false` | Adds `funding="include"` on new employers (+1 when the section returns data). |
| `find_work_email` | No | `false` | Opt-in `enrichlayer_work_contact_find` for movers at their new employer's domain. |
| `max_age_seconds` | No | `2592000` | Oldest stored copy accepted. `604800` for a weekly check (live fetch risk, +9 each). |
| `max_contacts` | No | `50` | Hard cap per run. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds a contact by name and old company when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Recorded `company_domain` → company profile URL (`linkedinUrl`). |
| `enrichlayer_company_search` | 0 | Recorded company name → profile URL and domain when no domain is on file. |
| `enrichlayer_people_profile_enrich` | 1 base, no sections (+9 if fetched live; 404 free) | Rows with `profile_url` or `email`. |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Rows with name + domain only: find a `valid` address to look the person up by email. Opt-in for movers' new addresses. |
| `enrichlayer_company_enrich` | 1 base (+1 `funding` when it returns data; +9 if live) | New employer context. |
| `enrichlayer_results_more` | 1 per page (as the person lookup) | Rest of a long `experience[]` left out of `data`. |

Budget example: 40 contacts with URLs (40) + 8 distinct new employers (8) = **48 credits** from stored copies. Add 2 per name-only row resolved via work email (1 if the email search finds nothing), +1 per new employer with funding on file, +1 per opt-in mover email found. Paging allowance: +2 for every row whose recorded title contains CEO, Chief, Founder, Chair, President, Partner, VP or Board; include it in the quoted estimate as "incl. N paging". Worst case = stored-copy estimate + 9 × (number of `enrichlayer_people_profile_enrich` + `enrichlayer_company_enrich` calls): 48 + 9 × 48 = **480**.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy total and live-fetch worst case) and wait for confirmation before more than five paid calls or above 20 credits.
- Sum `creditCost` from every answer and report the actual total next to the estimate.
- Ask for no person sections: `experience[]`, `jobTitle` and `currentCompanies[]` come with the base profile.
- Find name-only rows with a people search (see [Finding people](#finding-people)). Do not guess profile URLs, try name variants, or page through `relatedProfiles[]`/`similarNames[]`. Rows with no match stay `UNVERIFIED (needs profile URL)`.
- Look up a person by email only with an address whose `validity` is `valid`; never with a `catchall` or unverified candidate. Label those rows "resolved via work email".
- Stamp each row with `meta.updatedAt`.

## Workflow

1. **Estimate.** Count rows by input type and distinct companies; quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
2. **Resolve recorded companies (free).** For each distinct recorded company without `recorded_company_url`: `enrichlayer_company_logo_search(q=<company_domain>)`; among results whose `domain.resolved` equals the domain, keep the one whose `companyName` equals the recorded company name (case-insensitive); on a tie take the highest `employeeCount`. If none matches by name (or no domain is on file), `enrichlayer_company_search(q=<company>)` and pick by domain, location and size. If several still match, say so and compare by name only, flagged `name match`.
3. **Fetch current state.**
   - With URL: `enrichlayer_people_profile_enrich(profile=<profile_url>, maxAgeSeconds=2592000)`.
   - With email on file: `enrichlayer_people_profile_enrich(email=<email>, maxAgeSeconds=2592000)`.
   - Name + confirmed domain only: `enrichlayer_work_contact_find(full_name=<name>, domain=<company_domain>, limit=3)`; if a candidate has `validity: "valid"`, `enrichlayer_people_profile_enrich(email=<that address>, maxAgeSeconds=2592000)`. A person who left often has no valid address at the old domain: search by name and past company (see [Finding people](#finding-people)).
   - Name and company, no domain: people search (see [Finding people](#finding-people)). Name only, no company, or no match → `UNVERIFIED (needs profile URL)`. No paid call.
   - If `experience` is named in `more` instead of `data`, call `enrichlayer_results_more(cursor)` (1 credit per page) until the recorded-company entry and all entries without `endDate` are seen; never call the same cursor twice.
4. **Classify** from `experience[]`. An entry with no `endDate` is current. Match the recorded company by `company.url` (normalize trailing slashes and `www.`); a same-name company with another URL is a different company. A year-only `endDate` in the future (e.g. `"2027"`) is a placeholder, not a confirmed departure: treat the role as current and label the date `"approx (year-only)"`. Consider all `experience[]` entries whose `company.url` matches the recorded company: if any has no `endDate`, the contact is still there (classify `STILL_THERE`/`PROMOTED`/`TITLE_CHANGED` on that entry). If the recorded-title entry ended earlier, add the note "recorded title ended <date>".
   - `STILL_THERE`: current role at the recorded company and title equivalent to the recorded title (or no recorded title).
   - `PROMOTED`: current role at the recorded company, title differs and has a higher seniority token (Intern < Associate < Manager < Senior Manager < Director < VP < C-level/Founder), or a newer `startDate` at the same company.
   - `TITLE_CHANGED`: current role at the recorded company, title not equivalent and not higher seniority.
   - `MOVED`: every recorded-company entry has an `endDate` and another current role exists. "Left recorded co." is the latest of those `endDate`s.
   - `UNVERIFIED`: not found, ambiguous match, no current role, or work history hidden (`meta.experienceRestrictedOn` set).
   - **Primary role.** With several current roles, the primary is the `experience[]` entry whose title equals `jobTitle` (else the first of `currentCompanies[]`); it is the "Now" role for `MOVED`. Report the others as `+N other current roles`. For `STILL_THERE`/`PROMOTED`/`TITLE_CHANGED`, Now, Since and `current_company`/`current_title`/`role_start` always describe the recorded-company entry; when the primary is at another company, flag `primary role elsewhere`, append "primary: <company>, <title>" in the Now cell and add `primary_role: {company, title, start}` to the JSON.
5. **Stale rate.** `stale % = (MOVED + PROMOTED + TITLE_CHANGED) / (total − UNVERIFIED) × 100`; also report `UNVERIFIED %`.
6. **New employer.** For each `MOVED`, take only the primary role's `company.url`, dedupe, then `enrichlayer_company_enrich(url=<new company url>, maxAgeSeconds=2592000)` (1 credit); never profile the other current employers. Add `funding="include"` only when `include_funding` (+1 when rounds exist). Report `companySize.range` and `companySize.employeeCount`; if the count falls outside the range, show `2-10 (30 listed)` with no further commentary. Also keep the primary `industries[]` value, `location` (city, state, country), `foundedYear`, `domain.resolved`, a summary of `description` in 20 words or fewer, and `meta.updatedAt`; omit any field not on file. Funding: with `include_funding` false the size column is headed "New employer size" and shows no funding text; with it true, show `funding.summary.lastRoundType` or "not on file".
7. **Opt-in emails.** If `find_work_email`, for movers only: `enrichlayer_work_contact_find(full_name=<fullName>, domain=<new employer domain.resolved>, limit=3)`. Report a `valid` candidate as confirmed, `catchall` as unconfirmed, none as `not found` (0 credits).
8. **Report.** Sort movers by most recent departure. Include the departure date, the new role's `startDate` (append "(role predates departure)" when it is earlier than the departure date) and each row's `meta.updatedAt`, the estimate and the actual summed `creditCost`. Optional CRM action column, from status only: `MOVED` → update company/title, re-engage at new employer; `PROMOTED`/`TITLE_CHANGED` → update title; `STILL_THERE` → none. Never fabricate signals or fields.

### Finding people

Use this for rows with a name and a recorded company but no profile URL or email. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Moved on: `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "pastRole": {"company": {"name": "<recorded company>"}}}, pageSize=3)`
   - Still there: `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`
   Run the second search only when the first finds nobody. Use the name exactly as recorded; no name variants. Several matches: let the user choose. None: the row stays `UNVERIFIED (needs profile URL)`. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Always emit the markdown table, the New employers block (one line per distinct profiled employer), then the JSON block. Omit the Work email column (and `work_email`) when `find_work_email` is false. With `include_funding` false, the column is "New employer size" and the JSON omits `last_round_type`.

```markdown
## Job change check — 40 contacts (retrieved 2026-12-15 UTC)
Stale: 22.9% (8 of 35 verified) · Unverified: 12.5% (3 need profile URL)
| Contact | Recorded | Status | Left recorded co. | Now | Since | New employer size / last round | Work email | CRM action | Data as of |
|---|---|---|---|---|---|---|---|---|---|
| Jane Doe | Example Co, Sales Manager | MOVED | 2026-08 | Sample Ltd, Director of Sales (+2 other current roles) | 2026-09 | 201-500 / Series B | jane@sample.example (valid) | Update company/title; re-engage at Sample Ltd | 2026-12-02 |
| Ali Khan | Example Co, Sales Manager | UNVERIFIED (needs profile URL) | — | — | — | — | — | — | — |

New employers:
- Sample Ltd — Software Development · Austin, TX, US · founded 2015 · sample.example · 201-500 · "Sales analytics for mid-market teams" · data as of 2026-11-20

Credits: estimate 50 incl. 2 paging (worst case 482 if fetched live) · actual 51
```

```json
{
  "retrieved_at": "2026-12-15",
  "summary": {"total": 40, "still_there": 27, "promoted": 2, "title_changed": 1, "moved": 5, "unverified": 5, "stale_pct": 22.9},
  "contacts": [{"input": {"name": "Jane Doe", "company": "Example Co"}, "status": "MOVED", "flags": [], "profile_url": "...",
    "resolved_via": "profile_url", "left_recorded_on": "2026-08", "current_company": "Sample Ltd", "current_title": "Director of Sales",
    "other_current_roles": 2, "role_start": "2026-09", "updated_at": "2026-12-02T08:14:00Z",
    "new_employer": {"url": "...", "industry": "Software Development", "hq": "Austin, TX, US", "founded_year": 2015,
      "domain": "sample.example", "tagline": "Sales analytics for mid-market teams", "size_range": [201, 500], "employee_count": 230,
      "last_round_type": "Series B", "updated_at": "2026-11-20T10:02:00Z"},
    "crm_action": "update company/title; re-engage at new employer",
    "work_email": {"email": "jane@sample.example", "validity": "valid"}}],
  "not_available_on_v3": [],
  "credits_estimate": 50,
  "credits_worst_case": 482,
  "credits_used": 51
}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or email): fix the row or mark `UNVERIFIED (bad input)`; not charged. |
| 401 | Invalid API key — stop. |
| 403 | Out of credits or no access — stop, return partial results and credits used so far. |
| 404 | Profile or company not found (free) → `UNVERIFIED`. |
| 409 | Fresh copy unavailable; retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the row with its data age. Not charged. |
| 429 | Back off and retry up to 3 times. |
| 5xx | Retry once; else `UNVERIFIED (retry_later)`. |
| Empty `experience[]` | `UNVERIFIED`; never assume a move without a dated experience entry. |
| No search match and no valid email candidate | `UNVERIFIED (needs profile URL)` for lookups; `not found` for mover emails. Do not try other addresses. |
