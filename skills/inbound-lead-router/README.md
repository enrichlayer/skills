# Inbound Lead Router

Send every inbound signup to the right team. Free/disposable emails are filtered at 0 credits; corporate domains are resolved with Enrich Layer and scored against a declarative `rules.json`.

## Example prompts

- "Route these 30 trial signups into Enterprise, Mid-Market, or Self-Serve."
- "Using our rules file, assign today's demo requests to reps round-robin."
- "Give me a TypeScript router I can run in our signup webhook."

## Credit estimate

- 3 credits per unique corporate domain (enriched company lookup)
- +2 per company when funding is needed to decide a segment (`use_cache="if-present"`), or +3 under the `if-recent` default
- 30 signups, 22 unique corporate domains, 4 funding checks → ~74–78 credits

## Output preview

| Email | Company | Headcount | Segment | Owner | Rule |
|---|---|---|---|---|---|
| li@orbitpay.com | OrbitPay | 1,240 | Enterprise | maya@yourco.com | enterprise-headcount |
| ops@tinyforge.io | TinyForge | 18 | Self-Serve | queue:self-serve | default |

Snippets: `snippets/router.ts` (implementation) and `snippets/rules.json` (editable rules).
