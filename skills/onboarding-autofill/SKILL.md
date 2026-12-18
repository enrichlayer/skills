---
name: onboarding-autofill
description: Pre-fill signup and onboarding forms (name, title, company, size, industry, logo) from a single work email using Enrich Layer. Use when asked to "autofill onboarding", "pre-fill the signup form from an email", "reduce form fields", or "enrich a new signup".
---

# Onboarding Autofill

Turn one signup email into a verified, dated form pre-fill payload while spending zero credits on free or disposable addresses.

> **Abuse guardrail:** anyone can type someone else's work email. Run the person (PII) lookup only **after mailbox verification** (OTP, magic link, or OAuth); before that, return company fields only (`person_skipped="mailbox_unverified"`). Rate-limit autofill by IP and session, and cache results per email so repeat submits never re-pay or re-expose data.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `email` | Yes | — | The address typed at signup. One or many (batch mode). |
| `mailbox_verified` | No | `false` | `true` only after the user proved mailbox control. `false` → company fields only, no person lookup (snippet: `mailboxVerified`). |
| `fields` | No | `name,title,company,size,industry,logo` | Subset of form fields to return. |
| `allow_free_email` | No | `false` | If `true`, free-provider addresses still get a person lookup (no company step). Disposable addresses are always skipped. |
| `company_location` | No | — | ISO 3166-1 alpha-2 hint passed to `enrich_company_lookup` when the domain is ambiguous. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Email triage | `enrich_disposable_email` | 0 |
| Person resolve | `enrich_reverse_email` with `lookup_depth="superficial"`, `enrich_profile="enrich"` | 3 + 1 enrich = 4 on match; `superficial` avoids the null-match charge |
| Company resolve | `enrich_company_lookup` with `company_domain`, `enrich_profile="enrich"` | 2 + 1 enrich = 3 (charged on 200 even when no match) |
| Logo fallback | `enrich_company_picture` | 0 |
| Balance check | `enrich_credit_balance` | 0 |

- **Per corporate email:** up to 7 credits (4 + 3). **Free/disposable email:** 0 credits (or 4 if `allow_free_email=true`).
- **Pre-flight:** for any batch of 2+ emails, call `enrich_credit_balance` first and compare against `corporate_count × 7`.
- **Confirmation:** if the estimate exceeds 20 credits, show the estimate and wait for explicit user approval.
- **Charge-on-null guard:** never use `lookup_depth="deep"` in this skill. `enrich_company_lookup` charges on null, so only call it after triage confirms a corporate domain, and dedupe domains across the batch.
- Work email lookups are not part of this skill; the user already supplied the email.

## Workflow

1. **Normalize** each email: trim, lowercase, validate `local@domain.tld`. Reject malformed input with `status="invalid_email"` (0 credits).
2. **Triage:** classify well-known free webmail (gmail.com, outlook.com, …) and common disposable providers (mailinator.com, yopmail.com, …) locally and reuse a per-domain verdict cache; call `enrich_disposable_email(email=...)` only for unknown domains — the live endpoint allows only ~2 calls / 30s. On HTTP 429, **fail open** (treat as corporate, `check_skipped=true`) so valid corporate signups still autofill.
   - `is_disposable_email=true` → `status="skipped_disposable"`, stop.
   - `is_free_email=true` and `allow_free_email=false` → `status="skipped_free"`, stop.
3. **Estimate & confirm** (batch): `enrich_credit_balance`, compute cost, confirm if > 20 credits.
4. **Person (mailbox-verified only):** `enrich_reverse_email(email=..., lookup_depth="superficial", enrich_profile="enrich")`.
   - `name` ← `profile.full_name`; `title` ← the current entry (`ends_at == null`) whose normalized `company_linkedin_profile_url` matches the resolved company `url` (so a side "Advisor" role never wins), else the first current entry, else `profile.occupation`.
   - Run person and company in parallel with `Promise.allSettled`: a failure on one side never discards an already-paid hit on the other (`status="partial"` with `error`).
5. **Company:** extract the domain and call `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` once per unique domain (add `company_location` if supplied).
   - `company` ← `profile.name`; `industry` ← `profile.industry` from this lookup only. Industry taxonomies differ by endpoint (`enrich_company_lookup` may return e.g. "Technology, Information and Internet" while `enrich_company_profile` returns "Software Development"), so always label industry from ONE endpoint to keep repeated signups consistent; `size` ← `profile.company_size` rendered as `"min-max"` (or `"min+"` when max is null); `logo` ← `profile.profile_pic_url`.
6. **Logo fallback:** if `logo` is null and a company `url` was returned, call `enrich_company_picture(company_profile_url=<url>)` and use `tmp_profile_pic_url`. Mark it `logo_is_temporary=true` — the `assets.enrichlayer.com` link expires, so the integrator must download and mirror the image to their own storage/CDN before saving it on the account.
7. **Confidence:** `high` = person and company resolved and the person's current employer matches the company name; `medium` = only one side resolved; `low` = nothing resolved (return empty fields, never guesses).
8. **Stamp & emit:** never fabricate signals or fields; stamp every claim with its API date (`last_updated` from the response, else the call date in `YYYY-MM-DD`). Leave fields `null` when the API did not return them.

## Output Format

Markdown preview for humans:

| Email | Status | Name | Title | Company | Size | Industry | Logo | Confidence | As of |
|---|---|---|---|---|---|---|---|---|---|
| ana@northwind.io | enriched | Ana Ruiz | VP Operations | Northwind Labs | 51-200 | Software Development | ✓ | high | 2026-12-15 |
| bob@gmail.com | skipped_free | — | — | — | — | — | — | — | — |

JSON payload per email:

```json
{
  "email": "ana@northwind.io",
  "status": "enriched",
  "prefill": {
    "name": "Ana Ruiz",
    "title": "VP Operations",
    "company": "Northwind Labs",
    "size": "51-200",
    "industry": "Software Development",
    "logo": "https://...",
    "logo_is_temporary": false
  },
  "confidence": "high",
  "sources": { "person_last_updated": "2026-12-01", "company_last_updated": "2026-11-20" },
  "credits_spent": 7
}
```

`status` is one of `enriched`, `partial`, `no_match`, `skipped_free`, `skipped_disposable`, `invalid_email`, `error`.

## Error Handling

| Condition | Action |
|---|---|
| Missing key | `ConfigurationError` thrown before any call — never downgraded to `status="error"`. |
| 401 | API key invalid. Stop the batch (thrown); ask the user to check their Enrich Layer key. |
| 403 | Out of credits or plan restriction. Stop, report `enrich_credit_balance`, return results gathered so far. |
| 404 | Treat as `no_match` for that email; continue. |
| 429 | `enrich_disposable_email` (~2 calls / 30s): fail open immediately and continue with enrichment. Other tools: back off (1s, 2s, 4s, max 3 retries), then mark `error` and continue. |
| 503 | Upstream fetch failed; retry once after 5s, then mark `error`. Never fill fields from memory. |
| Empty/null match | Return the email with `null` fields and `status="no_match"` or `partial`; the form simply stays blank. |
| Pending `enrich_work_email` | Not used here. If the user asks for a work email, point them to a skill that offers it and note it is async-only: HTTP 202 deducts 3 credits upfront (refunded if not found) and the row stays `pending (async)` until delivered via `callback_url` or dashboard logs. |

`snippets/autofill.ts` runs directly on Node 26 `node --strip-types` (explicit class fields, guarded CLI block, no import-time side effects). It reads the API key per call, caches disposable verdicts per domain for 24h, aborts each request after 30 s, and returns `confidence`, `sources`, and `creditsSpent` alongside `prefill`.
