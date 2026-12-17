---
name: contact-job-changes
description: Check whether CRM contacts are still at their recorded company, promoted, or moved, from their profile URL or email on file, and profile the new employers of movers. Use for "which of my contacts changed jobs", "find stale CRM records", or "track champions who moved". Name-only contacts need a profile URL, an email, or a company domain; there is no person search on v3 yet.
---

# Contact Job Changes

Classify each CRM contact as `STILL_THERE`, `PROMOTED`, `MOVED`, or `UNVERIFIED`, compute the stale rate, and profile movers' new employers.

v3 has no person search yet, so the skill cannot hunt for a contact by name and past company. Each row needs a profile URL, an email on file, or a name plus a confirmed company domain; rows with none of these are reported `UNVERIFIED (needs profile URL)`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `contacts` | Yes | — | Rows with `profile_url`, or `email`, or `{first_name, last_name, company, company_domain}`. A CSV or CRM export works. |
| `recorded_title` | No | — | Title on file; needed to detect promotions. |
| `recorded_company_url` | No | — | Company profile URL on file. Otherwise resolved free from `company_domain` or `company`. |
| `profile_new_employer` | No | `true` | `get_company_profile` for movers' new companies. |
| `include_funding` | No | `false` | Adds `funding="include"` on new employers (+1 when the section returns data). |
| `find_work_email` | No | `false` | Opt-in `find_work_emails` for movers at their new employer's domain. |
| `max_age_seconds` | No | `2592000` | Oldest stored copy accepted. `604800` for a weekly check (live fetch risk, +9 each). |
| `max_contacts` | No | `50` | Hard cap per run. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Recorded `company_domain` → company profile URL (`linkedinUrl`). |
| `search_companies` | 0 | Recorded company name → profile URL and domain when no domain is on file. |
| `get_person_profile` | 1 base, no sections (+9 if fetched live; 404 free) | Rows with `profile_url` or `email`. |
| `find_work_emails` | 1 (0 when not found) | Rows with name + domain only: find a `valid` address to look the person up by email. Opt-in for movers' new addresses. |
| `get_company_profile` | 1 base (+1 `funding` when it returns data; +9 if live) | New employer context. |

Budget example: 40 contacts with URLs (40) + 8 distinct new employers (8) = **48 credits** from stored copies. Add 2 per name-only row resolved via work email (1 if the email search finds nothing), +1 per new employer with funding on file, +1 per opt-in mover email found. Worst case if every profile must be fetched live: +9 per profile call (48 calls → up to 480).

Guardrails:
- There is no credit-balance tool. Quote the estimate (stored-copy total and live-fetch worst case) and wait for confirmation before more than five paid calls or above 20 credits.
- Sum `creditCost` from every answer and report the actual total next to the estimate.
- Ask for no person sections: `experience[]`, `jobTitle` and `currentCompanies[]` come with the base profile.
- Person search is not available on v3: do not guess profile URLs, try name variants, or page through `relatedProfiles[]`/`similarNames[]` to find a contact. Those rows stay `UNVERIFIED (needs profile URL)`.
- Look up a person by email only with an address whose `validity` is `valid`; never with a `catchall` or unverified candidate. Label those rows "resolved via work email".
- Stamp each row with `meta.updatedAt`.

## Workflow

1. **Estimate.** Count rows by input type and distinct companies; quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
2. **Resolve recorded companies (free).** For each distinct recorded company without `recorded_company_url`: `search_company_logos(q=<company_domain>)` and keep the match whose `domain.resolved` equals the domain; else `search_companies(q=<company>)` and pick by domain, location and size. If several match, say so and compare by name only, flagged `name match`.
3. **Fetch current state.**
   - With URL: `get_person_profile(profile=<profile_url>, maxAgeSeconds=2592000)`.
   - With email on file: `get_person_profile(email=<email>, maxAgeSeconds=2592000)`.
   - Name + confirmed domain only: `find_work_emails(full_name=<name>, domain=<company_domain>, limit=3)`; if a candidate has `validity: "valid"`, `get_person_profile(email=<that address>, maxAgeSeconds=2592000)`. A person who left often has no valid address at the old domain: mark `UNVERIFIED (needs profile URL)` and ask the user for the URL.
   - Name only, no domain: not available on v3 (needs person search) → `UNVERIFIED (needs profile URL)`. No paid call.
4. **Classify** from `experience[]`. An entry with no `endDate` is current. Match the recorded company by `company.url` (normalize trailing slashes and `www.`); a same-name company with another URL is a different company. A year-only `endDate` in the future (e.g. `"2027"`) is a placeholder, not a confirmed departure: treat the role as current and label the date `"approx (year-only)"`.
   - `STILL_THERE`: current role at the recorded company and title equivalent to the recorded title (or no recorded title).
   - `PROMOTED`: current role at the recorded company, title differs and has a higher seniority token (Intern < Associate < Manager < Senior Manager < Director < VP < C-level/Founder), or a newer `startDate` at the same company.
   - `MOVED`: the recorded company role has an `endDate` and another current role exists.
   - `UNVERIFIED`: not found, ambiguous match, no current role, or work history hidden (`meta.experienceRestrictedOn` set).
5. **Stale rate.** `stale % = (MOVED + PROMOTED) / (total − UNVERIFIED) × 100`; also report `UNVERIFIED %`.
6. **New employer.** For each `MOVED`, dedupe new `company.url` values, then `get_company_profile(url=<new company url>, maxAgeSeconds=2592000)` (1 credit). Add `funding="include"` only when `include_funding` (+1 when rounds exist). Report `companySize.range`, `funding.summary.lastRoundType` and `meta.updatedAt`; a missing field is "not on file".
7. **Opt-in emails.** If `find_work_email`, for movers only: `find_work_emails(full_name=<fullName>, domain=<new employer domain.resolved>, limit=3)`. Report a `valid` candidate as confirmed, `catchall` as unconfirmed, none as `not found` (0 credits).
8. **Report.** Include the new role's `startDate` and each row's `meta.updatedAt`, the estimate and the actual summed `creditCost`. Never fabricate signals or fields.

## Output Format

```markdown
## Job change check — 40 contacts (retrieved 2026-12-15 UTC)
Stale: 22.9% (8 of 35 verified) · Unverified: 12.5% (3 need profile URL)
| Contact | Recorded | Status | Now | Since | New employer size / last round | Work email | Data as of |
|---|---|---|---|---|---|---|---|
| Jane Doe | Example Co, Sales Manager | MOVED | Sample Ltd, Director of Sales | 2026-09 | 201-500 / Series B | jane@sample.example (valid) | 2026-12-02 |
| Ali Khan | Example Co, Sales Manager | UNVERIFIED (needs profile URL) | — | — | — | — | — |
Credits: estimate 48 (worst case 480 if fetched live) · actual 51
```

```json
{
  "retrieved_at": "2026-12-15",
  "summary": {"total": 40, "still_there": 27, "promoted": 2, "moved": 6, "unverified": 5, "stale_pct": 22.9},
  "contacts": [{"input": {"name": "Jane Doe", "company": "Example Co"}, "status": "MOVED", "profile_url": "...",
    "resolved_via": "profile_url", "current_company": "Sample Ltd", "current_title": "Director of Sales",
    "role_start": "2026-09", "updated_at": "2026-12-02T08:14:00Z",
    "new_employer": {"url": "...", "size_range": [201, 500], "last_round_type": "Series B"},
    "work_email": {"email": "jane@sample.example", "validity": "valid"}}],
  "not_available_on_v3": ["person search: name-only rows need a profile URL or email"],
  "credits_estimate": 48,
  "credits_worst_case": 480,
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
| No valid email candidate | `UNVERIFIED (needs profile URL)` for lookups; `not found` for mover emails. Do not try other addresses. |
