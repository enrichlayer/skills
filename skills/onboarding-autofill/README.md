# Onboarding Autofill

Shrink your signup form: collect only an email, then pre-fill name, title, company, size, industry, and logo with Enrich Layer data. Free and disposable addresses are filtered first at 0 credits.

## Example prompts

- "Pre-fill the onboarding form for ana@northwind.io."
- "Here are yesterday's 15 signups — autofill what you can and skip gmail/outlook addresses."
- "Show me how to wire signup autofill into our Next.js backend."

## Credit estimate

- Corporate email: up to 7 credits (4 enriched reverse email + 3 enriched company lookup)
- Free or disposable email: 0 credits
- 15 signups with 10 corporate → ~70 credits (confirmation required above 20)

## Output preview

| Email | Status | Name | Title | Company | Size | Industry | Confidence |
|---|---|---|---|---|---|---|---|
| ana@northwind.io | enriched | Ana Ruiz | VP Operations | Northwind Labs | 51-200 | Software Development | high |

See `snippets/autofill.ts` for a standalone server-side implementation.
