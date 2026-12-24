# Onboarding Autofill

Shrink your signup form: collect only an email, then pre-fill name, title, company, size, industry, and logo with Enrich Layer data. Free and disposable addresses are filtered first at 0 credits.

> **Guardrail:** only run the person (PII) autofill after the user verified their mailbox (OTP, magic link, or OAuth); before that, pre-fill company fields only. Rate-limit by IP/session and cache per email.

## Example prompts

- "Pre-fill the onboarding form for ana@acme.example."
- "Here are yesterday's 15 signups — autofill what you can and skip gmail/outlook addresses."
- "Show me how to wire signup autofill into our Next.js backend."

## Credit estimate

- Company fields only (before mailbox verification): 1 credit (domain resolution and logo search are free)
- Corporate email after mailbox verification: 2 credits (1 company profile + 1 person profile by email; a person miss is free)
- Free or disposable email: 0 credits; +1 for `enrichlayer_contact_validate` only when a domain is on no local list and matches no company
- 15 signups with 10 corporate on distinct domains, all verified → ~20 credits (up to 200 if every profile must be fetched live, +9 each); confirmation is asked before more than five paid calls or above 20 credits
- The actual total is reported from the summed `creditCost`.

## Output preview

| Email | Status | Name | Title | Company | Size | Industry | Confidence |
|---|---|---|---|---|---|---|---|
| ana@acme.example | enriched | Ana Ruiz | VP Operations | Acme Labs | 51-200 | Software Development | high |

Notes:

- Common free/disposable domains are classified locally and cached per domain; `enrichlayer_company_logo_search` (free) confirms corporate domains, so the paid `enrichlayer_contact_validate` check is rarely needed. A 429 there fails open.
- Logos come from the company profile, else from `enrichlayer_company_logo_search`; mirror them to your own storage/CDN.
- Industry is always the primary entry of `industries[]` from `enrichlayer_company_enrich`, so labels stay consistent across runs.

**On v3:** everything works: domain resolution, company fields, person fields by email, and logos. `enrichlayer_credits_check` reads the remaining balance for free, so the skill quotes an estimate and waits for confirmation instead of checking the balance.

`snippets/autofill.ts` implements the same workflow on the v3 REST API (`GET /v3/company/logo`, `/v3/email/validate`, `/v3/company`, `/v3/person?email=`) for a backend signup handler, and reports the actual credits charged in `creditsSpent`.
