---
name: phone-caller-lookup
description: Identify who is behind a phone number — person, title, and company — via Enrich Layer reverse phone lookup with strict E.164 normalization. Use for "who is calling from this number", inbound caller ID, SDR dialer screen-pops, SMS/WhatsApp lead triage, or CRM phone enrichment.
---

# Phone Caller Lookup

Resolve an E.164 phone number to a professional profile and employer, with costs only when a profile is found.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `phone_numbers` | Yes | — | One or more numbers in any format. |
| `default_country` | No | — | ISO 3166-1 alpha-2 (e.g. `US`, `GB`) used to normalize national-format numbers. Required if numbers lack a `+` prefix. |
| `depth` | No | `person` | `match_only` (URLs), `person` (+ `enrich_person_profile`), or `full` (+ `enrich_company_profile`). |
| `use_cache` | No | `if-present` | Always passed explicitly to profile tools; new accounts otherwise default to `if-recent`, which adds 1 credit per profile. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Balance pre-flight | `enrich_credit_balance` | 0 |
| Reverse lookup | `enrich_reverse_phone` (`phone_number` in E.164) | 3 on match, **0 when no profile found** |
| Person details | `enrich_person_profile` (`profile_url`, `use_cache`) | 1 (+1 with `if-recent`) |
| Company details | `enrich_company_profile` (`url`, `use_cache`) | 1 (+1 with `if-recent`) |
| Logo/avatar | `enrich_company_picture` / `enrich_person_picture` | 0 |

- **Worst case per number:** `match_only` 3, `person` 4, `full` 5 when `use_cache="if-present"` is passed explicitly. If `use_cache` is omitted or set to `if-recent` (new accounts default to `if-recent`, `+1` on both `enrich_person_profile` and `enrich_company_profile`), worst case is `person` 5 (`3 + 2`) and `full` 7 (`3 + 2 + 2`).
- **Pre-flight:** call `enrich_credit_balance` before any batch; estimate `numbers × per-number max`; confirm if > 20.
- Unmatched numbers are free, so estimates are upper bounds — say so.
- Contact tools (`enrich_personal_contact`, `enrich_personal_email`, `enrich_work_email`) are **not** run by default. If the user opts in to a work email, warn that `enrich_work_email` costs 3 (refunded if not found) and may be pending/asynchronous via `callback_url`.

## Workflow

1. **Normalize to E.164** (`+` country code + subscriber number, digits only, max 15 digits):
   - Strip spaces, dots, dashes, parentheses, and extensions (`x123`, `ext. 123`).
   - `00` international prefix → `+`.
   - Number starts with `+` → keep.
   - Otherwise require `default_country`: drop one national trunk `0` where applicable (e.g. UK `020 7946 0018` → `+442079460018`) and prepend the calling code (US/CA `+1`, GB `+44`, DE `+49`, FR `+33`, IN `+91`, AU `+61`, SG `+65`, BR `+55`).
   - Validate `^\+[1-9]\d{7,14}$`. Failures → `status="invalid_number"`, 0 credits, no API call.
   - Dedupe normalized numbers.
2. **Budget:** `enrich_credit_balance`, estimate, confirm if > 20 credits.
3. **Reverse lookup:** `enrich_reverse_phone(phone_number=<E.164>)`. Read `linkedin_profile_url`, `twitter_profile_url`, `facebook_profile_url`. All null → `status="no_match"` (0 credits).
4. **Person (`depth≥person`):** `enrich_person_profile(profile_url=<linkedin_profile_url>, use_cache=<use_cache>)`. Extract `full_name`, `headline`, `location_str`, and the current role from `experiences` (entry with no `ends_at`): `title`, `company`, `company_linkedin_profile_url`, `starts_at`.
5. **Company (`depth=full`):** `enrich_company_profile(url=<company_linkedin_profile_url>, use_cache=<use_cache>)` once per unique company. Extract `name`, `industry`, `company_size`, `hq`, `website`.
6. **Caller card:** confidence `high` when the profile and a current employer resolved, `medium` when only the profile URL resolved, `low` otherwise. Mention that phone ownership can change; show the API `last_updated`.
7. **Use-case notes:** for dialer screen-pops cache results per number (30 days); for SMS/WhatsApp triage pass the sender number in E.164 exactly as received.
8. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Input | E.164 | Status | Name | Title | Company | Industry | Size | Confidence | As of |
|---|---|---|---|---|---|---|---|---|---|
| (415) 555-0142 | +14155550142 | matched | Elena Park | Head of Procurement | Brightwell Foods | Food Production | 201-500 | high | 2026-11-28 |
| 020 7946 0018 | +442079460018 | no_match | — | — | — | — | — | — | 2026-12-15 |

```json
{
  "input": "(415) 555-0142",
  "e164": "+14155550142",
  "status": "matched",
  "profiles": { "linkedin": "https://www.linkedin.com/in/...", "twitter": null, "facebook": null },
  "person": { "full_name": "Elena Park", "title": "Head of Procurement", "location": "San Francisco, CA" },
  "company": { "name": "Brightwell Foods", "url": "https://www.linkedin.com/company/...", "industry": "Food Production", "size": "201-500" },
  "confidence": "high",
  "as_of": "2026-11-28",
  "credits_spent": 5
}
```

`status`: `matched`, `no_match`, `invalid_number`, `error`.

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid key — stop and ask the user to check the Enrich Layer key. |
| 403 | Out of credits — stop; return results so far and the current balance. |
| 404 | Profile/company not found — keep the reverse-phone URLs, mark the missing layer null. |
| 429 | Back off 1s/2s/4s, max 3 retries per number. |
| 503 | Retry once after 5s; else `status="error"` for that number. |
| Empty/null match | `no_match`, 0 credits; never guess identity from area code or carrier. |
| Pending `enrich_work_email` | Only when opted in: report `work_email_status="pending"` and deliver the caller card without it. |
