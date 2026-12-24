---
name: contact-resolver
description: Resolve contacts in both directions with Enrich Layer — email to person profile, or a known person (profile URL, or name plus company domain) to work email and, opt-in, personal email and phone. Use for "who owns this email", "find Jane Doe's work email at example.com". Reverse phone lookup is not available on v3 yet; a phone number can only be checked against a profile the user supplies.
---

# Contact Resolver

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Bidirectional contact resolution: identify the person behind an email, or find contact channels for a known person. Misses are free (404s are not charged). Reverse phone lookup is not available on v3 yet, so phone input needs a suspected profile URL from the user. A name without a profile URL is found with a people search (see [Finding people](#finding-people)), or through a validated work email.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | No | auto | `reverse` (email → person) or `forward` (person → contacts). Auto-detected from input. |
| `email` | Reverse | — | Any email address. |
| `phone_number` | No | — | E.164, e.g. `+12020000123`. Reverse phone lookup is not available on v3; only compared against a profile the user supplies (see Mode A step 4). |
| `profile_url` | Forward | — | Person profile URL; the most reliable forward input. |
| `first_name`, `last_name`, `company_domain` | Forward | — | Used when no `profile_url`. Full name and `company_domain` required. |
| `title`, `location` | No | — | Used to check the resolved profile and, when given, as search filters (see [Finding people](#finding-people)). |
| `include_personal` | No | `false` | Opt-in to `personalEmail` / `phoneNumber` sections. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds a person by name and company when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 base; +1 per work email, +1 per personal email, +1 per phone number returned; 404 free; +9 if fetched live | Reverse email (`email=`), forward profile (`profile=`) with contact sections. |
| `enrichlayer_work_contact_find` | 1 (0 when the person is not found) | Work email candidates with a `validity` verdict; also the forward path when no profile URL is given. |
| `enrichlayer_company_logo_search` | 0 | Confirm `company_domain` and get the company profile URL (`linkedinUrl`). |
| `enrichlayer_contact_validate` | 1 | Only when the user asks for a deliverability verdict on an address not already validated. |

Not available on v3 yet: reverse phone lookup. `enrichlayer_credits_check` reads the credit balance for free.

Per-row estimate (stored copy):
- Reverse email: 1 on match, 0 on miss.
- Forward with `profile_url`: 1 base + 1 per work email returned = 2 typical. If no work email comes back, `enrichlayer_work_contact_find` adds 1 → 2–3.
- Forward without `profile_url`: `enrichlayer_company_logo_search` 0 + `enrichlayer_work_contact_find` 1 + `enrichlayer_people_profile_enrich(email=...)` 1 = 2.
- Opt-in personal: +1 per personal email and +1 per phone number returned (in the forward-without-URL path, +1 base for the second profile call).
- Worst case: +9 per profile that has to be fetched live (not looked up in the last 30 days). Example: forward with URL plus one work email, one personal email and one phone = 4 stored, 13 worst case.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. For batches, quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.
- Ask only for the sections the output uses. Do not pass `maxAgeSeconds` unless the user asks for fresh data (a live fetch costs +9 and can take minutes).
- **Reverse phone:** say plainly that v3 cannot look up a person by phone number yet. Never guess a profile from a number and never present one as the caller.
- **Caller identification etiquette:** treat any match as a lead to verify, not an identity; never reference the person by name to the caller until corroborated.
- Personal contact data is only requested when `include_personal=true`; remind the user to have a lawful basis for using it.

## Workflow

**Mode A — Reverse (email → person)**
1. Screen the email locally at 0 credits: a well-known disposable domain (e.g. mailinator.com) → stop and return `DISPOSABLE`. Record whether the domain is a well-known consumer provider (gmail.com, outlook.com) as `is_consumer`. Call `enrichlayer_contact_validate(email=...)` (1 credit) only if the user wants a deliverability verdict.
2. `enrichlayer_people_profile_enrich(email="ops.lead@acme.example")`. 404 → `NO_MATCH` (0 credits).
3. Return profile URL (`contactInformation.socialLinks.linkedinUrl`), `fullName`, `headline`, `jobTitle`, current company (the `experience[]` entry with no `endDate`, else `currentCompanies[]`), stamped with `meta.updatedAt`.
4. Phone input: reverse phone lookup is not available on v3 yet. Return `NOT_AVAILABLE_ON_V3` at 0 credits and ask for what the user knows (caller's name and company, or a suspected profile URL). If the user supplies a profile URL, `enrichlayer_people_profile_enrich(profile=..., phoneNumber="include")` (1 + 1 per number returned) and compare `contactInformation.phoneNumbers` with the input (normalized to E.164). A matching number → `HIGH confidence`; no number or a different one proves nothing → `UNVERIFIED / LOW CONFIDENCE — confirm identity before referencing`. Do not resolve a name from a phone number by any other route.

**Mode B — Forward (person → contacts)**
1. With `profile_url`: `enrichlayer_people_profile_enrich(profile="https://www.linkedin.com/in/example-cfo", workEmail="include")`; add `personalEmail="include", phoneNumber="include"` only if `include_personal=true`. 404 → `NO_MATCH`, stop.
2. Work email: addresses with `type: "work"` in `contactInformation.emails[]` → `FOUND`; flag `isDomainCatchall: true` as `catchall (unconfirmed)`. None returned → `enrichlayer_work_contact_find(full_name="Jane Doe", domain="acme.example", limit=3)` using `fullName` and the current employer's `company.websiteUrl` domain. Only `validity: "valid"` is `FOUND`; `catchall` is reported as unconfirmed; nothing → `NOT_FOUND` (0 credits).
3. Without `profile_url`: search by name and company first (see [Finding people](#finding-people)). If that finds nobody:
   - `enrichlayer_company_logo_search(q="acme.example")` (0): keep the match whose `domain.resolved` equals the domain; take its `linkedinUrl`. No match → ask the user to confirm the domain.
   - `enrichlayer_work_contact_find(full_name="Jane Doe", domain="acme.example", limit=3)`. Not found → `NO_MATCH` (0 credits); ask for a profile URL.
   - Take a candidate with `validity: "valid"` and call `enrichlayer_people_profile_enrich(email=<that candidate>)`. Never look up `catchall` or unverified candidates as if they were the person's address; report them with their verdict and ask for a profile URL.
   - Confirm identity: an `experience[]` entry with no `endDate` whose `company.url` matches the `linkedinUrl` (normalize trailing slashes and `www.`), and `fullName` matches; check `title` / `location` if given. Otherwise flag `LOW_CONFIDENCE` and ask before paying for anything else. Label the match `resolved via work email`.
   - If `include_personal=true` and identity is confirmed: `enrichlayer_people_profile_enrich(profile=<resolved url>, personalEmail="include", phoneNumber="include")`.
4. Personal emails come back already validated: label each with its `isConsumer` / `isDisposable` flags; no extra call.

Never fabricate signals, people or addresses; stamp every result with `meta.updatedAt` or the email's `validatedAt`.

### Finding people

Use this in the forward mode when there is a name and company but no `profile_url`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`: add `location` or `currentRole.title` when the user gave them.
   Search only with the name and company the user gave. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches: show them and let the user choose. None: the person may have left or be listed under another name, so ask for a profile URL or email. Use it before the work-email route: it costs no credits. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Contact resolution (retrieved 2026-12-15 UTC)
| Input | Mode | Status | Person | Company / Title | Work email | Personal | Data as of |
|---|---|---|---|---|---|---|---|
| ops.lead@acme.example | reverse | MATCH | linkedin.com/in/example-cfo | Acme / CFO | — | — | 2026-11-30 |
| Jane Doe @ acme.example | forward | MATCH (resolved via work email) | linkedin.com/in/janedoe | Acme / VP Sales | jane.doe@acme.example (valid) | not requested | 2026-12-02 |
| +12020000123 | reverse | NOT_AVAILABLE_ON_V3 | — | — | — | — | — |

Credits: estimate 3 (reverse 1 + forward 2; worst case 21 if both profiles are fetched live); actual 3 (summed creditCost).
```

```json
{
  "retrieved_at": "2026-12-15",
  "results": [
    {"input": "ops.lead@acme.example", "mode": "reverse", "status": "MATCH", "is_consumer": false, "is_disposable": false,
     "profile_url": "https://www.linkedin.com/in/example-cfo", "full_name": "Example CFO", "company": "Acme", "job_title": "CFO",
     "resolved_via": "email", "work_email": null, "work_email_validity": null, "personal_emails": [], "phone_numbers": [],
     "updated_at": "2026-11-30T08:12:00Z"}
  ],
  "credits_estimate": 3,
  "credits_worst_case": 21,
  "credits_actual": 3
}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad input (malformed email, missing name/domain, both `profile` and `email` passed) — fix the call; not charged. |
| 401 | Invalid API key — reconnect. |
| 403 | Out of credits or no access — stop and report the rows that finished and credits used so far. |
| 404 | Not found — `NO_MATCH`; free. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age; not charged. |
| 429 | Back off (2s/4s/8s) and retry up to 3 times. |
| 5xx | Retry once, then mark `retry_later`; not charged. |
| Phone number as input | `NOT_AVAILABLE_ON_V3` (0 credits); only compare against a user-supplied profile; never present a guessed identity. |
| Only `catchall` / invalid work-email candidates | Report candidates with their verdict; do not look up a profile by them; ask for a profile URL. |
| Field missing from `data` | Report "not on file", never empty or zero. |
