# Inbound Lead Router

Send every inbound signup to the right team. Free/disposable emails are filtered at 0 credits; corporate domains are resolved with Enrich Layer and scored against a declarative `rules.json`.

## Example prompts

- "Route these 30 trial signups into Enterprise, Mid-Market, or Self-Serve."
- "Using our rules file, assign today's demo requests to reps round-robin."
- "Give me a TypeScript router I can run in our signup webhook."

## Credit estimate

- 3 credits per unique corporate domain (enriched company lookup)
- +3 per company when funding is needed to decide a segment (`funding_data="include"` + `extra="include"`, `use_cache="if-present"` → 6 total per such domain), or +4 under the `if-recent` default
- 30 signups, 22 unique corporate domains, 4 funding checks → ~78–82 credits

## Output preview

| Email | Company | Headcount | Segment | Owner | Rule |
|---|---|---|---|---|---|
| li@orbitpay.com | OrbitPay | 1,240 | Enterprise | maya@yourco.com | enterprise-headcount |
| ops@tinyforge.io | TinyForge | 18 | Self-Serve | queue:self-serve | default |

Live behaviors handled by the router:

- The disposable check is rate limited (~2 calls / 30s): known free/disposable domains are classified locally and cached per domain; on HTTP 429 the check **fails open** so corporate signups still get enriched.
- Total funding uses `extra.total_funding_amount` first, falling back to summing non-null `funding_data[].money_raised`.
- Runs directly on Node 26 `node --strip-types`.

Snippets: `snippets/router.ts` (implementation) and `snippets/rules.json` (editable rules).
