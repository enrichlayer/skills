# Disposable Signup Guard

Stop trial abuse and wasted enrichment spend. Every email is classified as disposable, free, or corporate using Enrich Layer's **0-credit** disposable-email check, and paid enrichment only ever runs on corporate addresses.

## Example prompts

- "Check these 500 trial signups for disposable emails."
- "Block disposable and free emails on our signup form — give me middleware."
- "Triage this list and enrich only the business emails with company data."

## Credit estimate

- Triage: **0 credits** for any number of emails
- Optional company enrichment: 3 per unique corporate domain (enriched lookup)
- Optional person enrichment: 4 per corporate email matched (enriched reverse email)

## Output preview

| Email | Class | Decision |
|---|---|---|
| ted@mailinator.com | disposable | block |
| raj@copperlane.co | corporate | allow |

See `snippets/signup-guard.ts` for drop-in signup middleware.
