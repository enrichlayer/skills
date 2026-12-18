---
name: contact-resolver
description: Resolve contacts in both directions with Enrich Layer — email or phone to person profile, or person to work email and (opt-in) personal email and phone. Use for "who owns this email", "who is this phone number", "find Jane Doe's work email at example.com". Work-email lookups are async (HTTP 202, delivered later via callback or dashboard logs), not instant.
---

# Contact Resolver

Bidirectional contact resolution: identify the person behind an email/phone, or find contact channels for a known person, with charge-on-null guards.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | No | auto | `reverse` (email/phone → person) or `forward` (person → contacts). Auto-detected from input. |
| `email` | Reverse | — | Any email address. |
| `phone_number` | Reverse | — | Must be E.164, e.g. `+12020000123`. Fictional/test NANP `555` numbers are rejected before any call. |
| `profile_url` | Forward | — | Person profile URL; skips lookup. |
| `first_name`, `last_name`, `company_domain` | Forward | — | Used when no `profile_url`. `first_name` and `company_domain` required. |
| `title`, `location` | No | — | Help disambiguate person lookup. |
| `include_personal` | No | `false` | Opt-in to `enrich_personal_email` / `enrich_personal_contact`. |
| `page_size` | No | `1` | Max personal emails/numbers to return (1 credit each). |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight for any multi-row batch. |
| `enrich_disposable_email` | 0 | Returns `is_disposable_email`, `is_free_email`; screen before paid calls. |
| `enrich_reverse_email` | 3 + 1 with `enrich_profile="enrich"` = 4 | With `lookup_depth="superficial"` there is no charge on a null match. |
| `enrich_reverse_phone` | 3 (0 when no profiles found) | E.164 input only. **False-positive risk:** live tests returned a profile for a fictional `555` number — always corroborate. |
| `enrich_person_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 | With `similarity_checks="skip"` there is no charge on a null match. `enrich_profile="enrich"` returns the profile. |
| `enrich_person_profile` | 1 with `use_cache="if-present"` | Mandatory corroboration after every `enrich_reverse_phone` hit (+1); otherwise only if profile data is needed and not already returned. |
| `enrich_work_email` | 3 deducted upfront on HTTP 202 (refunded if not found) | **Async-only**: delivered via `callback_url` or dashboard logs; mark rows `pending (async)`. |
| `enrich_personal_email` | 1 per email returned (0 credits when nothing is found); `email_validation="precise"` +1 per email (`fast` 0 extra) | Opt-in only. Supports `email_validation`. |
| `enrich_personal_contact` | 1 per number returned | Opt-in only. |

Per-row worst case: reverse email = 4 (enriched), reverse phone = 3 + 1 corroborating profile = 4; forward = 3 (enriched lookup) + 3 (work email) + `page_size` × 3 (personal, opt-in: 2 per precise-validated email + 1 per number).

Guardrails:
- For batches, call `enrich_credit_balance` and quote the estimate; confirm if > 20 credits.
- Always pass `lookup_depth="superficial"` and `similarity_checks="skip"` to avoid charge-on-null. Only use `lookup_depth="deep"` if the user explicitly accepts paying on misses.
- `enrich_work_email` is async-only: it returns HTTP 202 and deducts 3 credits upfront (refunded if not found). Offer a `callback_url` if the user has one; otherwise report `pending (async)` and point to the dashboard logs for delivery.
- **Reverse-phone false-positive guard:** never call `enrich_reverse_phone` for fictional/test NANP numbers (`+1` + 3-digit area code + `555` exchange, i.e. `+1xxx555xxxx`) — return `INVALID_TEST_NUMBER` at 0 credits. Every hit must be corroborated before it is labeled `HIGH confidence`.
- **Caller identification etiquette:** when identifying an inbound caller, treat any match as a lead to verify, not an identity; never reference the person by name to the caller until corroborated.
- Personal contact data is only requested when `include_personal=true`; remind the user to have a lawful basis for using it.

## Workflow

**Mode A — Reverse (email/phone → person)**
1. Email: call `enrich_disposable_email(email=...)`. If `is_disposable_email=true`, stop and return `DISPOSABLE` (0 credits). Record `is_free_email`.
2. Call `enrich_reverse_email(email=..., lookup_depth="superficial", enrich_profile="enrich")`. Null → `NO_MATCH`.
3. Phone: validate E.164 (`^\+[1-9]\d{6,14}$`); reformat or ask if invalid. Reject fictional/test NANP numbers matching `^\+1\d{3}555\d{4}$` as `INVALID_TEST_NUMBER` (no call). Otherwise call `enrich_reverse_phone(phone_number=...)`. Null → `NO_MATCH` (0 credits).
4. **Corroborate every phone hit:** `enrich_person_profile(profile_url=<returned url>, use_cache="if-present")` (+1 credit). Label `HIGH confidence` only when at least one independent signal agrees — the caller/contact name, company, location, or CRM context supplied by the user. Otherwise label `UNVERIFIED / LOW CONFIDENCE — confirm identity before referencing`.
5. Return profile URL, name, headline, current company/title as returned, plus the confidence label for phone matches.

**Mode B — Forward (person → contacts)**
1. If no `profile_url`: `enrich_person_lookup(first_name=..., last_name=..., company_domain=..., title=..., location=..., similarity_checks="skip", enrich_profile="enrich")`. Null → `NO_MATCH`, stop.
2. Confirm identity: current company in the profile matches `company_domain` (or the user confirms). Otherwise flag `LOW_CONFIDENCE` and ask before paying for emails.
3. `enrich_work_email(profile_url=..., callback_url=<optional>)`. Classify `FOUND`, `NOT_FOUND` (refunded), or `pending (async)` (3 credits deducted upfront on HTTP 202).
4. If `include_personal=true`: `enrich_personal_email(profile_url=..., email_validation="precise", page_size=...)` (2 credits per email returned, 0 if none found; use `email_validation="fast"` for 1) and/or `enrich_personal_contact(profile_url=..., page_size=...)`.
5. Run any returned personal email through `enrich_disposable_email` (0 credits) and label it.

Never fabricate signals or fields; stamp every result with the API retrieval date.

## Output Format

```markdown
## Contact resolution (retrieved 2026-12-15 UTC)
| Input | Mode | Status | Person | Company / Title | Work email | Personal |
|---|---|---|---|---|---|---|
| jane@example.com | reverse | MATCH | linkedin.com/in/janedoe | Example Co / VP Sales | — | — |
| Jane Doe @ example.com | forward | MATCH | linkedin.com/in/janedoe | Example Co / VP Sales | pending (async) | not requested |
```

```json
{
  "retrieved_at": "2026-12-15",
  "results": [
    {"input": "jane@example.com", "mode": "reverse", "status": "MATCH", "is_free_email": false, "is_disposable_email": false,
     "profile_url": "https://www.linkedin.com/in/janedoe", "name": "Jane Doe", "company": "Example Co", "title": "VP Sales",
     "work_email": null, "work_email_status": null, "personal_emails": [], "personal_numbers": []}
  ],
  "credits_used_estimate": 4
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — reconnect. |
| 403 | Insufficient credits — stop and show balance. |
| 404 | Profile not found — `NO_MATCH`. |
| 429 | Back off (2s/4s/8s) and retry up to 3 times. |
| 503 | Retry once, then mark `retry_later`. |
| Reverse-phone hit without corroboration | Report `UNVERIFIED / LOW CONFIDENCE — confirm identity before referencing`; never present it as the caller's identity. |
| Empty/null | `NO_MATCH`; with the superficial/skip guards no credits are charged. |
| Pending `enrich_work_email` | Return `pending (async)` (3 credits deducted upfront, refunded if not found), include `callback_url` if used, and never guess an address pattern. |
