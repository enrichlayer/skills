---
name: role-holder-finder
description: Verify who currently holds a named role (CFO, Head of Security, ...) at 1–20 companies by searching people by title and company, or from candidate profile URLs, names, or a CRM/CSV export you supply, with company-URL-verified current titles, tenure, and optional work email. Use when asked "is this person still the CFO at", "which of these contacts is the head of marketing at", "verify the decision maker by title", or "who is the CFO at".
---

# Role Holder Finder

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

The skill finds candidates by title and company with `enrichlayer_people_search` (see [Finding people](#finding-people)) or verifies candidates you supply (profile URLs, names, or a CRM/CSV export). For each company it confirms which candidate currently holds the role, from a company-URL-matched `experience[]` entry, and adds tenure and an optional work email. When a search finds nobody, the row is `needs_candidates`; the skill never guesses a name.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role` | Yes | — | Plain title, e.g. `CFO`, `Head of Security`. |
| `companies` | Yes | — | 1–20 company profile URLs, domains (e.g. `acme.example`), or names. Domains and names are resolved to URLs first (free). |
| `candidates` | Yes, per company | — | Candidate profile URLs (e.g. `linkedin.com/in/example-cfo`), or full names, per company. A CSV/CRM export with `company`, `name`, `profile_url` columns works. |
| `role_synonyms` | No | auto | Extra titles accepted when matching, e.g. `Chief Financial Officer`, `VP Finance`. |
| `seed_profile` | No | — | Opt-in: one profile URL of someone at the company; its `relatedProfiles[]` can suggest more candidates. |
| `want_work_email` | No | `false` | Opt-in; adds the `workEmail` section and, if empty, `enrichlayer_work_contact_find`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| Resolve company URL (domain) | `enrichlayer_company_logo_search(q=<domain>)` | 0 |
| Resolve company URL (name) | `enrichlayer_company_search(q=<name>)` | 0 |
| Verify a candidate by URL | `enrichlayer_people_profile_enrich(profile=<url>)` | 1 (+9 if fetched live) |
| Verify a candidate by name | `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)`, then `enrichlayer_people_profile_enrich(email=<valid candidate>)` | 1 + 1 (0 when the person is not found) |
| Opt-in: seed suggestions | `enrichlayer_people_profile_enrich(profile=<seed_profile>)`, then verify up to 3 `relatedProfiles[]` with a profile call each | 1 + ≤ 3 |
| Opt-in email | `workEmail="include"` on the verifying profile call; if none comes back, `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | +1 per work email returned; fallback 1 (0 when not found) |

- **Estimate (stored copies):** 1 per URL candidate, 2 per name-only candidate, plus up to 4 per company with `seed_profile`, plus about 1 per holder for work email. 5 companies with 2 URL candidates each = **10 credits**; with work email ≈ **15**.
- **Worst case:** +9 per profile that must be fetched live (not looked up in the last 30 days). The 5-company example tops out at 10 + 10 × 9 = **100 credits**.
- **Confirm:** quote the estimate and the worst case, and wait for confirmation before more than five paid calls or above 20 credits. `enrichlayer_credits_check` reads the remaining balance for free; report the actual total as the sum of `creditCost`.
- The skill does not guess names, email patterns, or profile URLs, and does not call profiles of people the user did not supply or pick (except the opt-in, capped `relatedProfiles[]` check).
- **Name collisions:** keep only `experience[]` entries whose `company.url` equals the target URL after normalizing (lowercase, no `www.`, trailing slash, or query). A same-name company is a different company.

## Workflow

1. **Validate:** 1–20 companies; dedupe; trim role; build the synonym list (prefer explicit titles such as `Chief Revenue Officer` over bare acronyms like `CRO`).
2. **Check candidates:** for each company without candidates, search by title (see [Finding people](#finding-people)) after step 4. When nobody is found or picked, mark `needs_candidates` and call no paid tool for that company.
3. **Budget:** count paid calls; quote stored-copy estimate and live-fetch worst case; confirm if more than five paid calls or above 20 credits.
4. **Resolve URLs (free):** use given URLs; for domains `enrichlayer_company_logo_search(q=<domain>)` and keep the match whose `domain.resolved` equals the domain; for names `enrichlayer_company_search(q=<name>)`, pick by domain, location and size, and ask when several match. Keep `domain.resolved` for email steps.
5. **Verify candidates:**
   - By URL: `enrichlayer_people_profile_enrich(profile=<url>)` (add `workEmail="include"` if `want_work_email`).
   - By name: `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)`; only if a candidate has `validity` `valid`, `enrichlayer_people_profile_enrich(email=<that address>)` and label the match "resolved via work email". Never look up `catchall` or unverified addresses as the person's own.
   - A candidate holds the role when an `experience[]` entry has no `endDate`, its `company.url` matches the target, and its `title` contains the role or a synonym. `seniority`, `jobFunction`, and `isDecisionMaker` support but never replace the title match.
6. **Opt-in seed suggestions:** `enrichlayer_people_profile_enrich(profile=<seed_profile>)`; from `relatedProfiles[]`, take at most 3 whose `headline` names the role and the company, and verify each with `enrichlayer_people_profile_enrich(profile=<url>)` as in step 5. Suggestions that are not verified are not reported as holders.
7. **Pick:** most senior matching title (Chief/C-level > President > SVP/EVP > VP > Head > Director > Manager); ties → `ambiguous`, list all. A candidate whose matching entry has an `endDate` is `moved` (show the end date and their current `jobTitle` / `currentCompanies`).
8. **Work email (opt-in):** use addresses with `type: "work"` in `contactInformation.emails[]`; if none, `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain>, limit=3)`. Only `valid` is confirmed; label `catchall` as unconfirmed.
9. **Tenure:** `months_in_role` = months from the entry's `startDate` to the run date (UTC, stamped). A year-only `startDate` gives an approximate value, labeled `approx`; null if missing.
10. **Emit:** stamp each row with the profile's `meta.updatedAt`; report the summed `creditCost` next to the estimate. Never fabricate people or fields.

### Finding people

Use this for every company without supplied candidates. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(cfo OR (chief financial officer))", "company": {"name": "<company name>"}}}, pageSize=3)`: title words from the synonym list in step 1.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per company. The user can approve "the best title match at each company" once for the whole batch instead of picking row by row. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Company | Role | Name | Title (verified) | Profile | Months in role | Method | Work email | As of |
|---|---|---|---|---|---|---|---|---|
| Helio Grid | CFO | Marco Vidal | Chief Financial Officer | linkedin.com/in/example-cfo | 19 | supplied_url | m.vidal@heliogrid.example (valid) | 2026-12-09 |
| Pinecrest Analytics | CFO | Ruth Okafor | VP Finance | linkedin.com/in/... | 7 | resolved via work email | r.okafor@pinecrest.example (valid) | 2026-12-15 |
| Acme | CFO | — | — | — | — | — | — | needs_candidates |

```json
{
  "company": "Helio Grid",
  "company_url": "https://www.linkedin.com/company/helio-grid",
  "role": "CFO",
  "status": "found",
  "person": { "fullName": "Marco Vidal", "title": "Chief Financial Officer", "profile_url": "https://www.linkedin.com/in/example-cfo", "startDate": "2025-05", "months_in_role": 19 },
  "method": "supplied_url",
  "work_email": { "status": "valid", "address": "m.vidal@heliogrid.example" },
  "as_of": "2026-12-09",
  "credits_spent": 2
}
```

`status`: `found`, `ambiguous`, `moved`, `not_found` (no candidate holds the role), `needs_candidates`, `error`. `method`: `supplied_url`, `resolved via work email`, `related_profile`.

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or missing domain) — fix that input and skip the row; not charged. |
| 401 | Invalid key — stop the batch. |
| 403 | Out of credits or no access — stop; return completed rows and the summed `creditCost`. |
| 404 | Company or person not found (free) — `not_found` for that candidate. |
| 409 | Fresh copy unavailable; repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, or retry later; label the row with the data's age. Not charged. |
| 429 | Back off 1s/2s/4s, max 3 retries. |
| 5xx | Retry once after 5s; else `error` for that row. |
| No candidates for a company | Search by title (see [Finding people](#finding-people)); nobody found → `needs_candidates`, and ask for profile URLs, names, or an export. Never guess a name from memory. |
| No `valid` work email | Report `not found` or `catchall (unconfirmed)`; never invent an address. |
