---
name: crm-hygiene-enrichment
description: Fill gaps in CRM or CSV rows (domain, company name, profile URL) with Enrich Layer company and person data, collapse duplicate account rows onto one canonical company URL before any paid call, then report per-column coverage and remaining gaps. Contacts given only by name + domain are found with a people search or the opt-in work-email route. Use for "clean up my CRM export", "enrich this CSV of accounts and contacts", "dedupe my CRM accounts", or "backfill missing firmographics".
---

# CRM Hygiene Enrichment

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Deduplicate, enrich, and gap-report CRM/CSV rows with company firmographics, funding, and person profiles. Contact data only on opt-in. Domains and company names resolve to a canonical company URL for free, so duplicate account rows are collapsed before any paid lookup. Contact rows without a `profile_url` are found with `enrichlayer_people_search` (see [Finding people](#finding-people)); the user can also opt into resolving them through `enrichlayer_work_contact_find` (a contact lookup, 2 credits per resolved row).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `rows` | Yes | — | CSV or list of `{domain?, company_name?, name?, profile_url?}`; at least one of `domain`, `company_name`, `profile_url` per row. Extra columns are preserved. |
| `name` format | No | `First Last` | Split into `first_name` / `last_name`. |
| `include_funding` | No | `true` | Adds `funding="include"` and `extra="include"` to `enrichlayer_company_enrich` (+1 each, only when the section returns data). |
| `include_affiliates` | No | `false` | Opt-in: list `affiliatedCompanies[]` as "declared affiliate pages (incomplete)". 0 extra credits. |
| `include_people` | No | `true` | Enrich person rows that have a `profile_url`. |
| `resolve_via_email` | No | `false` | Opt-in: resolve name + domain rows without a URL via `enrichlayer_work_contact_find`, then `enrichlayer_people_profile_enrich(email=...)`. Fills `work_email` as a side effect. |
| `include_contacts` | No | `false` | Opt-in: `workEmail="include"` on person profiles; `enrichlayer_work_contact_find` fallback. |
| `max_rows` | No | `50` | Hard cap per run. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds contacts by name and company when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company URL (`linkedinUrl`); keep the match whose `domain.resolved` equals the row domain. |
| `enrichlayer_company_search` | 0 | Company name → up to 10 matches, for rows with no domain. |
| `enrichlayer_company_enrich` | 1 base; +1 `funding`, +1 `extra` when non-empty (≤ 3) | Firmographics + funding per unique canonical company. |
| `enrichlayer_people_profile_enrich` | 1 base; +1 per work email returned with `workEmail="include"` | Rows with `profile_url`, or `email=` after `enrichlayer_work_contact_find`. |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Opt-in only: `resolve_via_email` or `include_contacts` fallback. |
| `enrichlayer_contact_validate` | 1 | Opt-in only: check an existing email column the user asks to verify. |

Every answer returns `creditCost`; 404s and errors are free. Stored-copy prices below; any profile that must be fetched live (not looked up in the last 30 days) costs +9.

Budget (stored copy): `unique_companies × 3` (× 1 with `include_funding=false`) + `rows_with_url × 1` (+1 per work email returned) + `resolve_via_email rows × 2`. Domain and name resolution are free.

Example: 40 rows, 25 unique domains collapsing to 23 companies, 10 rows with `profile_url`, 30 name + domain rows:
- Default: 23 × 3 + 10 × 1 = **~79 credits**; the 30 name-only rows are returned as `NEEDS_PROFILE_URL`.
- With `resolve_via_email=true`: + 30 × 2 = **~139 credits**.
- Worst case if every profile is fetched live: +9 per profile call (23 + 10 + 30 = 63 calls → +567).

Guardrails:
- Quote the estimate (stored-copy and live worst case) and wait for confirmation before more than five paid calls or above 20 credits. `enrichlayer_credits_check` reads the remaining balance for free; never state a balance you have not read with it.
- Normalize domains (lowercase, strip protocol, `www.`, path). Skip well-known free-mail and disposable domains (gmail.com, outlook.com, etc.) locally; do not spend `enrichlayer_contact_validate` on them.
- Resolve and collapse companies before any paid call: one `enrichlayer_company_enrich` per canonical company URL, never per row.
- **One canonical industry source.** Write `industry` only from `enrichlayer_company_enrich` `industries[]` (the entry with `primary: true`). Never overwrite it from the `industry` string in `enrichlayer_company_logo_search` / `enrichlayer_company_search` results, so repeated runs don't flip the field.
- Keep the default `maxAgeSeconds` (30 days). Lower it only if the user asks for fresh data, and re-quote the estimate with +9 per profile.

## Workflow

1. **Parse & normalize.** Load rows; normalize `domain`; split `name`; trim whitespace. Mark rows with no domain, company name, or profile URL as `UNPROCESSABLE`.
2. **Resolve companies (0 credits).** For each unique domain: `enrichlayer_company_logo_search(q="acme.example")`; keep the match whose `domain.resolved` equals the domain, else `COMPANY_NOT_FOUND`. For rows with only `company_name`: `enrichlayer_company_search(q="Acme")`; pick by domain, location and `employeeCount`; if several plausible matches remain, mark `AMBIGUOUS` and list the candidates instead of guessing.
3. **Collapse duplicate accounts (0 credits).** Normalize every resolved company URL (lowercase; strip scheme, `www.`/country subdomain, query, hash, trailing `/`; compare `linkedin.com/company/<slug>`). Rows that resolve to the same canonical URL are one account: keep the most complete row as the survivor, list the others under **Duplicate CRM Rows Collapsed** with `status=DUPLICATE_OF:<row>`, and never delete user data; merge empty cells only.
4. **Estimate & confirm.** Count unique canonical companies, rows with `profile_url`, and (if opted in) name + domain rows for the email route. Quote stored-copy total and live worst case; wait for confirmation.
5. **Companies.** Per canonical URL: `enrichlayer_company_enrich(url="https://www.linkedin.com/company/acme-example", funding="include", extra="include")` (omit both with `include_funding=false`). Map:
   - `company_name` ← `name`; `industry` ← `industries[]` with `primary: true`; `company_size` ← `companySize.range` (`[min, max]`, max null = open-ended); `employee_count` ← `companySize.employeeCount`; `hq_city` / `hq_country` ← `location.city` / `location.country` (`type: "hq"`); `founded_year` ← `foundedYear`; `website` ← `websiteUrl`.
   - `total_funding` ← `funding.summary.totalFundingAmountUsd`; if absent, sum non-null `funding.rounds[].moneyRaisedUsd` and label it partial. `last_round_type` / `last_round_date` ← `funding.summary.lastRoundType` / `lastRoundDate`. Missing funding is "not on file", not 0.
   - `data_updated_at` ← `meta.updatedAt`.
6. **Declared affiliates (opt-in, `include_affiliates=true`, 0 credits).** From the profile already fetched, list `affiliatedCompanies[]` entries, dropping `/showcase/` URLs as brand pages, as **declared affiliate pages (incomplete)** with name, `relationship` (or "declared affiliate (unverified ownership)" when missing), industry, location, and whether the CRM already has the URL. Never describe them as subsidiaries or a parent–subsidiary tree.
7. **People.**
   - Rows with `profile_url`: `enrichlayer_people_profile_enrich(profile="https://www.linkedin.com/in/example-cfo")` (add `workEmail="include"` when `include_contacts=true`). Map `fullName`, `jobTitle` → `title`, `location.city`/`location.country` → `location`. Current employer = an `experience[]` entry with no `endDate` whose `company.url` matches the row's canonical company URL; otherwise `MISMATCH` (same-name companies are different companies).
   - Rows with name + domain but no URL: search by name and company (see [Finding people](#finding-people)). Rows with no match, or that the user does not confirm, are `NEEDS_PROFILE_URL`. Only with `resolve_via_email=true`: `enrichlayer_work_contact_find(first_name="Jane", last_name="Doe", domain="acme.example", limit=3)`; if a candidate has `validity: "valid"`, call `enrichlayer_people_profile_enrich(email=<that address>)` and label the row "resolved via work email". `catchall`, `invalid` or no candidate → `PERSON_NOT_RESOLVED`; never look up an unverified address as if it were the person's. Never guess profile URLs from names.
8. **Contacts (opt-in, `include_contacts=true`).** Work emails come back synchronously as `contactInformation.emails[]` with `type: "work"`. If none, `enrichlayer_work_contact_find(full_name=..., domain=..., limit=3)`. `work_email_status` = `valid` (confirmed), `catchall` (domain accepts any address; not confirmed), or `NOT_FOUND`. Fill `work_email` only with a `valid` address unless the user asks to keep `catchall` candidates, labeled as such.
9. **Merge.** Fill only empty cells; never overwrite user data. If an API value conflicts with an existing value, add it to a `conflicts` column.
10. **Coverage.** For each output column: `coverage % = non-empty / total rows × 100` before and after. List gaps by row.
11. **Stamp.** Add `enriched_at` (UTC date) per row and keep `data_updated_at` from `meta.updatedAt`. Report the actual total from summed `creditCost` next to the estimate. Never fabricate fields: unreturned values stay blank.

Output columns: `canonical_company_url, duplicate_of, domain, company_name, company_profile_url, website, industry, company_size, employee_count, hq_city, hq_country, founded_year, total_funding, last_round_type, last_round_date, first_name, last_name, profile_url, title, location, work_email, work_email_status, status, conflicts, data_updated_at, enriched_at`.

### Finding people

Use this for contact rows with a name and a resolved company but no `profile_url`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Search only with the name and company the user gave. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches: show them and let the user choose. None: the person may have left or be listed under another name, so ask for a profile URL or email. One search per row: with a long file, say how many searches it takes and confirm first, because of the free results and the rate limit. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## CRM enrichment summary (retrieved 2026-12-15 UTC)
Credits: estimate ~79 (stored copy), actual 74 (sum of creditCost).

| Column | Before | After |
|---|---|---|
| company_name | 40% | 92% |
| title | 10% | 25% |
| work_email | 0% | 0% (not requested) |

### Duplicate CRM Rows Collapsed
| Canonical company | Company URL | CRM rows merged |
|---|---|---|
| Acme Example | https://www.linkedin.com/company/acme-example | 3, 17, 22 |

### Declared affiliate pages (incomplete; only with `include_affiliates=true`)
| Account | Affiliate page | Relationship | Industry | In CRM? |
|---|---|---|---|---|

### Gaps
| Row | Missing | Reason |
|---|---|---|
| 14 | company_* | COMPANY_NOT_FOUND |
| 21 | profile_url, title | NEEDS_PROFILE_URL (no match in people search) |
```

```csv
domain,company_name,company_profile_url,industry,company_size,employee_count,first_name,last_name,profile_url,title,work_email,work_email_status,status,conflicts,data_updated_at,enriched_at
acme.example,Acme Example,https://www.linkedin.com/company/acme-example,Software Development,201-500,312,Jane,Doe,https://www.linkedin.com/in/example-cfo,CFO,,,OK,,2026-11-30,2026-12-15
```

```json
{"coverage": {"company_name": {"before": 40.0, "after": 92.0}}, "gaps": [{"row": 14, "missing": ["company_name"], "reason": "COMPANY_NOT_FOUND"}, {"row": 21, "missing": ["profile_url", "title"], "reason": "NEEDS_PROFILE_URL"}], "credits_estimate": 79, "credits_actual": 74}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or domain): mark the row `INVALID_INPUT`, continue. Not charged. |
| 401 | Invalid API key: stop the batch. |
| 403 | Out of credits or no access: stop, output the partial CSV with `status=NOT_RUN` for remaining rows, and report credits used so far. |
| 404 | Free. Mark `COMPANY_NOT_FOUND` / `PERSON_NOT_FOUND`, continue. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds`: retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the row with the data's age. Not charged. |
| 429 | Exponential back-off, retry up to 3 times, then pause and report progress. |
| 5xx | Retry once; then mark `retry_later`. Not charged. |
| No `valid` email candidate | `work_email_status=NOT_FOUND` or `catchall`; never fill a guessed address. |
| Name + domain row, no URL, no opt-in | People search by name and company (see [Finding people](#finding-people)); no match → `NEEDS_PROFILE_URL`. |
