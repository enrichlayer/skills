---
name: work-email-webhook-handler
description: Integrates Enrich Layer work-email lookups into a backend on the v3 MCP tools — synchronous lookups via enrichlayer_people_profile_enrich(workEmail="include") with an enrichlayer_work_contact_find fallback, deduped by canonical profile URL, with per-person credit logging. v3 has no async callback, so no webhook is needed or offered. Use when asked to "set up the work email webhook", "handle callback_url results", "integrate work email lookup in our app", or "why is my work email lookup pending".
---

# Work Email Webhook Handler

Reduced scope on v3: the v3 tools have no async work-email lookup and no `callback_url`, so there is nothing for a webhook to receive. Work email comes back in the same answer from `enrichlayer_people_profile_enrich(profile=..., workEmail="include")`, with `enrichlayer_work_contact_find` as a fallback. This skill now ships a synchronous integration that keeps the useful parts of the reference handler (canonical profile URL, dedup, idempotent store, no double charges) and explains why a lookup that used to sit at "pending" no longer does.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `runtime` | No | Node 22.18+ | Any runtime that can call the MCP server and keep a job store. |
| `profile_urls` | No | — | Person profile URLs to look up, e.g. `https://www.linkedin.com/in/example-founder`. From a CRM/CSV export; when left out in MCP mode, the skill searches (see [Finding people](#finding-people)). |

**Modes.** *Code-only mode* (no `profile_urls`): deliver the integration code, no paid calls. *MCP mode* (`profile_urls` given): deliver the code **and** run the URLs live through the MCP tools.

## Deliverables

1. **Code, always.** Add or adapt `snippets/work-email-webhook.ts` into the user's service. Show the file path, a usage example of `requestWorkEmail({ profileUrl, companyDomain?, store })` with the chosen store, and state that no callback route is added. Never end with an offer to build the module instead of building it.
2. **Live results, in MCP mode.** Run steps 1–7 on the URLs and report the table below.
| `company_domains` | No | — | Current-employer domain per person (from the CRM). Used for the `enrichlayer_work_contact_find` fallback; otherwise resolved free with `enrichlayer_company_logo_search`. Snippet: `companyDomain` |
| `store` | No | in-memory | Persistence for results (Redis/DB in multi-instance deployments). Snippet: any object with `get`, `set`, `list` (`InMemoryWorkEmailStore` by default). |

## Tools & Credit Budget

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds people to look up when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich(profile=<url>, workEmail="include")` | 1 base + 1 per work email returned; +9 if fetched live; 404 free | Primary lookup. Work addresses are `contactInformation.emails[]` with `type: "work"`. |
| `enrichlayer_company_logo_search(q=<company name>)` | 0 | Resolve the current employer's domain (`domain.resolved`) when the CRM has none. |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when the person is not found) | Fallback when the profile returns no work email. Candidates carry `validity`. |
| `enrichlayer_contact_validate(email=<address>)` | 1 | Optional re-check of an address already stored in the CRM before reuse. |

**Typical budget (stored copy):** about 2 credits per unique person — 1 base + 1 for the work email, or 1 base + 1 `enrichlayer_work_contact_find` when the profile has none — +1 for each additional work email returned (typically 2–4 per person). A 20-profile batch is about 40–60 credits. **Worst case:** +9 per profile fetched live (not looked up in the last 30 days), so up to 220 credits for 20 profiles. Repeat requests for a person already `found` in the store cost **0**. `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate and wait for confirmation before more than five paid calls or above 20 credits.

## Workflow

1. **Estimate.** Count unique canonical profile URLs not already `found` in the store. Quote `~2–3 × unique` credits (stored copy; +1 per extra work email a profile returns) and the live-fetch worst case `+9 × unique`; wait for confirmation. If the actual total exceeds the estimate, say which profiles returned extra emails.
2. **Canonicalize and dedupe.** Canonicalize each URL to `https://www.linkedin.com/in/<lowercase slug>` (scheme, `www.`/country subdomains such as `uk.linkedin.com`, query, hash and trailing slash collapse to one key). Skip any person with a `found` record; share one in-flight call for concurrent requests on the same key (2 credits, never 4).
3. **Look up synchronously.** Call `enrichlayer_people_profile_enrich(profile=<canonical url>, workEmail="include")`. Keep the default `maxAgeSeconds` (30 days); lower it only when the user asks for fresh data, and warn that a live fetch costs +9 and can take minutes.
   - Take addresses with `type: "work"` from `contactInformation.emails[]`. Record `isDomainCatchall` and `validatedAt` per address in `candidates`.
   - Record `firstName`, `lastName`, `fullName` and the current role: the `experience[]` entry with no `endDate` (`company.name`, `company.url`). If `experience` is left out (named in `more`), use `jobTitle` and `currentCompanies[0]`; do not page.
   - **Profile validity.** Profile emails carry no `validity` verdict. `isDomainCatchall` false or absent → status `found`, Validity `validated <validatedAt date>`. `isDomainCatchall: true` → status `unconfirmed`, Validity `catchall`. Never print `valid` for a profile-sourced address.
   - **Several work addresses.** Set `email` to the one whose domain matches the current employer's domain (`company_domains`, else `domain.resolved` from `enrichlayer_company_logo_search(q=<company.name>)`, free). No domain match → status `unconfirmed`, reason "multiple work emails, no employer-domain match". Keep all in `candidates`.
4. **Fallback when no work email comes back.** Get the employer domain from `company_domains`, or `enrichlayer_company_logo_search(q=<company.name>)` and keep the match whose `linkedinUrl` equals the current `company.url` (say so when several match or none does). Then `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain>, limit=3)`. Exactly one `valid` candidate → `found`. More than one `valid` → store the first as `email`, keep all in `candidates`, status `unconfirmed` with reason "multiple valid candidates" and a note in the table; never silently take the first. Only `catchall` → `unconfirmed`, never presented as deliverable. No domain → record `not_found` with reason "no employer domain"; do not guess a domain.
5. **Finalize idempotently.** Write one record per canonical URL: `found`, `unconfirmed` or `not_found`, with `email`, `source` (`profile` or `enrichlayer_work_contact_find`), `creditCost` (sum of the calls for that person) and `requestId`s. A second request for a `found` record returns it unchanged with `deduplicated: true` and makes no call; `unconfirmed` and `not_found` records are reused the same way for 24 h, then looked up again (or at once with `refresh: true`).
6. **No webhook on v3.** Async lookup with `callback_url` is not available on v3, so there is no `pending` state, no hold, no refund, no callback signature and no job expiry: an answer either has the email or it does not. `snippets/work-email-webhook.ts` implements steps 2–5 on the v3 REST API (`requestWorkEmail`: `GET /v3/person?profile=<url>&workEmail=include`, then `GET /v3/company/logo` and `GET /v3/email/prospect`; credits from the `X-EnrichLayer-Credit-Cost` header, request ids from `X-Request-Id`; 429 and 5xx retried). It ships no callback route; do not build a callback flow on top of the v3 tools.
7. **Report.** Sum `creditCost` across all answers and show it next to the estimate. Stamp each row with `meta.updatedAt` (Profile updated) and the email's `validatedAt` (Email validated). Show every candidate for a person, not only the chosen `email`.
8. **Verify (mandatory when code is delivered).** Run `node --test scripts/test-snippets.mjs` from the repository root and report the result; if it cannot run, write `tests not run: <reason>`.

### Finding people

Use this in MCP mode when the user names a company and role instead of `profile_urls`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "finance", "company": {"name": "<company name>"}}}, pageSize=25)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Store the canonical profile URL from the looked-up profile as the key. The bundled snippet takes profile URLs only. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit plus 1 per work email returned per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Deliver the integration as:

```markdown
## Work Email Integration — <service>
- Code: <path to work-email-webhook.ts in the service> + usage example; no callback route added
- Lookup: enrichlayer_people_profile_enrich(workEmail="include"), fallback enrichlayer_work_contact_find
- Store: <in-memory | Redis | Postgres table work_email_jobs>, keyed by canonical profile URL
- Webhook: none on v3 (async callback not available)
- Tests: <node --test result | tests not run: <reason>>
- Credits (MCP mode): estimate ~<2n–3n> (worst case +<9 × n> if fetched live) · actual <sum of creditCost>

| Profile | Status | Email | Source | Validity | Catchall | Profile updated | Email validated | Credits | Note |
|---|---|---|---|---|---|---|---|---|---|
| https://www.linkedin.com/in/example-founder | found | jane@acme.example | profile | validated 2026-11-30 | false | 2026-11-30 | 2026-11-30 | 2 | |
| https://www.linkedin.com/in/example-cfo | unconfirmed | j.doe@acme.example | enrichlayer_work_contact_find | valid | false | 2026-12-02 | 2026-12-02 | 2 | multiple valid candidates: j.doe@, jdoe@ |
```

Job record shape:

```json
{"profileUrl": "https://www.linkedin.com/in/example-founder", "status": "found|unconfirmed|not_found", "email": "jane@acme.example", "source": "profile|enrichlayer_work_contact_find", "validity": "valid", "isDomainCatchall": false, "validatedAt": "2026-11-30T09:12:00Z", "candidates": [{"email": "jane@acme.example", "validity": "valid", "isDomainCatchall": false, "validatedAt": "2026-11-30T09:12:00Z"}], "fullName": "Jane Doe", "company": {"name": "Acme", "url": "https://www.linkedin.com/company/acme", "domain": "acme.example"}, "reason": null, "profileUpdatedAt": "2026-11-30T08:00:00Z", "creditCost": 2, "requestIds": ["..."], "createdAt": 0, "updatedAt": 0}
```

`isDomainCatchall` is required in every record and candidate (null when not on file). For `source: "profile"` the report's Validity column is `validated <validatedAt date>` or `catchall`, never `valid`, whatever the stored `validity` field holds.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed profile URL, missing domain). Fix the input; nothing is stored, nothing charged. |
| 401 | MCP server not authorized or key invalid. Stop and ask the user to reconnect. |
| 403 | Out of credits or no access. Stop the batch, report finished rows and the actual `creditCost` total so far. |
| 404 | Profile or person not found (free). Record `not_found`; do not retry with guessed URLs or names. |
| 409 | Fresh copy unavailable and stored one older than `maxAgeSeconds`. Retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the result with its age. Not charged. |
| 429 | Back off exponentially (up to 3 attempts), then report the remaining rows as not run. |
| 5xx | Retry once after a pause; then record the row as failed, not as `not_found`. |
| No work email and no domain | Record `not_found` (reason "no employer domain"); never guess a domain. |
| Only `catchall` / unverified candidates | Store as `unconfirmed`; never report as a confirmed address. |
| Several work emails or several `valid` candidates | Apply steps 3–4: employer-domain match, else `unconfirmed`; list every candidate. |
| Request for async lookup or `callback_url` | Say that async callback is not available on v3 and the lookup is synchronous; do not simulate a webhook. |
