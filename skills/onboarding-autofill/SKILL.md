---
name: onboarding-autofill
description: Pre-fill signup and onboarding forms (name, title, company, size, industry, logo) from a single work email using the Enrich Layer v3 tools, at about 2 credits per corporate signup and 0 for free or disposable addresses. Use when asked to "autofill onboarding", "pre-fill the signup form from an email", "reduce form fields", or "enrich a new signup".
---

# Onboarding Autofill

Turn one signup email into a verified, dated form pre-fill payload while spending zero credits on free or disposable addresses.

> **Abuse guardrail:** anyone can type someone else's work email. Run the person (PII) lookup only **after mailbox verification** (OTP, magic link, or OAuth); before that, return company fields only (`person_skipped="mailbox_unverified"`). Rate-limit autofill by IP and session, and cache results per email so repeat submits never re-pay or re-expose data.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `email` | Yes | — | The address typed at signup. One or many (batch mode). |
| `mailbox_verified` | No | `false` | `true` only after the user proved mailbox control. `false` → company fields only, no person lookup. |
| `fields` | No | `name,title,company,size,industry,logo` | Subset of form fields to return. |
| `allow_free_email` | No | `false` | If `true`, free-provider addresses still get a person lookup (no company step). Disposable addresses are always skipped. |
| `company_location` | No | — | ISO 3166-1 alpha-2 hint used to pick among `enrichlayer_company_logo_search` matches when the domain is ambiguous (compared with `location.country`; the tool takes no location parameter). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Domain resolve + logo | `enrichlayer_company_logo_search(q=<domain>)` | 0 |
| Email triage (unknown, unmatched domains only) | `enrichlayer_contact_validate(email=...)` | 1 |
| Company fields | `enrichlayer_company_enrich(url=<company URL>, maxAgeSeconds=2592000)` | 1 (no sections requested) |
| Person fields (mailbox-verified only) | `enrichlayer_people_profile_enrich(email=..., maxAgeSeconds=2592000)` | 1 on match; 404 (no match) is free |

- **Corporate email, mailbox verified:** 2 credits (1 company + 1 person) with stored copies. **Before verification:** 1 credit (company only). **Free/disposable email:** 0 credits (or 1 if `allow_free_email=true`).
- **Worst case:** +9 per profile that has to be fetched live (not looked up in the last 30 days), so up to 20 credits for one verified corporate signup. Quote the stored-copy estimate and name the worst case.
- **Domains with no company match** (not on the local lists, no `enrichlayer_company_logo_search` hit): +1 for `enrichlayer_contact_validate`, cached per domain.
- **Example batch:** 12 signups, 9 on distinct company domains (all mailbox-verified), 2 gmail.com, 1 mailinator.com → 9 × 2 = **18 credits** stored copy, up to 180 if every profile is fetched live. Shared domains cost the company credit once.
- **Confirmation:** `enrichlayer_credits_check` reads the remaining balance for free. Before more than five paid calls or above 20 credits, show the estimate and wait for explicit approval. Report the actual total as the sum of `creditCost` across all answers.
- Request no profile sections: every form field comes from the base profile. Work email lookups are not part of this skill; the user already supplied the email.

## Workflow

1. **Normalize** each email: trim, lowercase, validate `local@domain.tld`. Reject malformed input with `status="invalid_email"` (0 credits).
2. **Triage locally:** classify well-known free webmail (gmail.com, outlook.com, …) and common disposable providers (mailinator.com, yopmail.com, …) from local lists and a per-domain verdict cache (0 credits).
   - Disposable → `status="skipped_disposable"`, stop.
   - Free and `allow_free_email=false` → `status="skipped_free"`, stop.
3. **Resolve the company domain (free):** `enrichlayer_company_logo_search(q=<domain>)` once per unique domain. Keep the matches whose `domain.resolved` equals the domain (never select on `domain.original`; brand or regional pages can carry the bare domain there while the parent does not). With several:
   1. If `company_location` is given, keep those whose `location.country` matches it (skip this filter if none match).
   2. Pick the remaining match with the highest `employeeCount` and record `company_match="ambiguous_resolved_by_headcount"` with `company_candidates=<count>`.
   - Suggest passing `company_location` only when the candidates actually differ in `location.country`; otherwise it cannot help. A match means the domain is corporate.
   - No match and the domain is not on the local lists → `enrichlayer_contact_validate(email=...)` (1 credit) once per domain: `isDisposable=true` → `skipped_disposable`; `isConsumer=true` → free-email rule above; otherwise continue with person fields only and `company=null`. On 429, **fail open** (treat as corporate, `check_skipped=true`) so valid signups still autofill.
4. **Estimate & confirm** (batch): count paid calls per the budget above, quote stored-copy total and live-fetch worst case, wait for approval above five paid calls or 20 credits.
5. **Company:** `enrichlayer_company_enrich(url=<linkedinUrl from the match>, maxAgeSeconds=2592000)` once per unique domain.
   - `company` ← `name`; `industry` ← the `industries[]` entry with `primary: true` (`value`), from this tool only, so repeated signups get the same label; `size` ← `companySize.range` rendered as `"min-max"` (or `"min+"` when max is null); `logo` ← `profileImageUrl.linkedin`.
6. **Person (mailbox-verified only):** `enrichlayer_people_profile_enrich(email=..., maxAgeSeconds=2592000)`.
   - `name` ← `fullName`; `title` ← the `experience[]` entry with no `endDate` whose normalized `company.url` matches the company URL from step 5 (so a side "Advisor" role never wins), else the first entry with no `endDate`, else `jobTitle`.
   - Run person and company in parallel with `Promise.allSettled`: a failure on one side never discards an already-paid hit on the other.
7. **Logo fallback (free):** if `profileImageUrl.linkedin` is missing, use `logoUrl` from the step 3 match and set `logo_source="logo_search"`. Either way, the integrator should download and mirror the image to their own storage/CDN rather than hotlink it.
8. **Confidence:** `high` = person and company resolved and `currentCompanies[]` or the matched `experience[]` entry names the company; `medium` = only one side resolved; `low` = nothing resolved (return empty fields, never guesses).
9. **Status:** set `person_status` / `company_status` to `found`, `not_found` (404 or empty match, free and normal: no `error` key), `skipped` (unverified mailbox, free email, no company match) or `error` (400/429/5xx after retries; add `error` with the message). Then `status` = `enriched` when both sides are `found`, `partial` when exactly one is, `no_match` when neither is, or `error` when neither is and at least one side is `error`.
10. **Stamp & emit:** never fabricate fields; stamp each side with `meta.updatedAt` from its answer. Leave fields `null` when the answer leaves them out (a missing field means "not on file"). Sum `creditCost` per email and for the batch.

## Output Format

Markdown preview for humans:

| Email | Status | Name | Title | Company | Size | Industry | Logo | Confidence | As of |
|---|---|---|---|---|---|---|---|---|---|
| ana@acme.example | enriched | Ana Ruiz | VP Operations | Acme Labs | 51-200 | Software Development | ✓ | high | 2026-11-20 |
| lee@acme.example | partial | — | — | Acme Labs | 51-200 | Software Development | ✓ | medium | 2026-11-20 (company) |
| bob@gmail.com | skipped_free | — | — | — | — | — | — | — | — |

"As of" = the oldest `meta.updatedAt` among the resolved sides; when only one side resolved, suffix it with that side (`(company)` or `(person)`).

Batch footer: `Credits: estimated 18 (worst case 180), actual 18 (sum of creditCost).`

JSON payload per email:

```json
{
  "email": "ana@acme.example",
  "status": "enriched",
  "person_status": "found",
  "company_status": "found",
  "prefill": {
    "name": "Ana Ruiz",
    "title": "VP Operations",
    "company": "Acme Labs",
    "size": "51-200",
    "industry": "Software Development",
    "logo": "https://...",
    "logo_source": "profile"
  },
  "confidence": "high",
  "sources": { "person_updated_at": "2026-12-01", "company_updated_at": "2026-11-20" },
  "credits_spent": 2
}
```

`status` is one of `enriched`, `partial`, `no_match`, `skipped_free`, `skipped_disposable`, `invalid_email`, `error` (rules in step 9). `person_status` / `company_status` are `found`, `not_found`, `skipped` or `error`; an `error` key appears only for an `error` side. Add `company_match` and `company_candidates` when step 3 broke a tie. `logo_source` is `profile` or `logo_search`.

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed email or URL). Mark that email `error` with the message; do not retry unchanged. Not charged. |
| 401 | Authentication failed. Stop the batch; ask the user to reconnect or check their Enrich Layer key. |
| 403 | Out of credits or no access. Stop, return results gathered so far with the actual `creditCost` total; never state a balance you have not read with `enrichlayer_credits_check`. |
| 404 | No match (free, not an error). That side's fields `null` and `person_status` / `company_status="not_found"`, no `error` key; continue. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds`. Retry with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the fields with that age, or leave them `null`. Not charged. |
| 429 | `enrichlayer_contact_validate`: fail open (`check_skipped=true`) and continue. Other tools: back off (1s, 2s, 4s, max 3 retries), then mark `error` and continue. |
| 5xx | Upstream failed; retry once after 5s, then mark `error`. Never fill fields from memory. |
| Empty/null match | Same as 404: that side `not_found`, fields `null`, `status` per step 9; the form simply stays blank. |

`snippets/autofill.ts` implements this workflow on the v3 REST API for a backend signup handler (camelCase fields: `prefill.logoSource`, `sources.personLastUpdated` / `companyLastUpdated`, `creditsSpent` as the sum of the `X-EnrichLayer-Credit-Cost` headers, `personSkipped`, `checkSkipped`).
