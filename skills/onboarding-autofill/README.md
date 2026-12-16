# Onboarding Autofill

Shrink your signup form: collect only an email, then pre-fill name, title, company, size, industry, and logo with Enrich Layer data. Free and disposable addresses are filtered first at 0 credits.

> **Guardrail:** only run the person (PII) autofill after the user verified their mailbox (OTP, magic link, or OAuth); before that, pre-fill company fields only. Rate-limit by IP/session and cache per email.

## Example prompts

- "Pre-fill the onboarding form for ana@northwind.io."
- "Here are yesterday's 15 signups — autofill what you can and skip gmail/outlook addresses."
- "Show me how to wire signup autofill into our Next.js backend."

## Credit estimate

- Company fields only (before mailbox verification): 3 credits
- Corporate email after mailbox verification: up to 7 credits (4 enriched reverse email + 3 enriched company lookup)
- Free or disposable email: 0 credits
- 15 signups with 10 corporate → ~70 credits (confirmation required above 20)

## Output preview

| Email | Status | Name | Title | Company | Size | Industry | Confidence |
|---|---|---|---|---|---|---|---|
| ana@northwind.io | enriched | Ana Ruiz | VP Operations | Northwind Labs | 51-200 | Software Development | high |

Notes:

- The disposable check allows ~2 calls / 30s live; common free/disposable domains are classified locally, verdicts are cached per domain, and HTTP 429 fails open so corporate signups still autofill.
- Fallback logos (`tmp_profile_pic_url` on `assets.enrichlayer.com`) are temporary — mirror them to your own storage/CDN.
- Industry is taken from one endpoint (the enriched company lookup) so labels stay consistent across runs.

See `snippets/autofill.ts` for a standalone server-side implementation (runs directly on Node 26 `node --strip-types`).
