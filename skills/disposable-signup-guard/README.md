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

Live rate limit: the disposable check allows ~2 calls / 30s. The guard classifies common free and disposable domains locally, caches each domain verdict for 24h, and **fails open** on HTTP 429 (`decision: "allow"`, `reason: "rate_limited_fail_open"`) so valid corporate signups are never rejected.

See `snippets/signup-guard.ts` for drop-in signup middleware (runs directly on Node 26 `node --strip-types`; importing it has no side effects).
