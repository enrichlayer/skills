# Inbound Lead Router

Send every inbound signup to the right team. Free and disposable emails are filtered locally at 0 credits; corporate domains are resolved to a company for free, profiled with Enrich Layer, and scored against a declarative `rules.json`. An optional qualification mode identifies the person behind each business email and tiers leads `HOT` / `WARM` / `NURTURE`.

## Example prompts

- "Route these 30 trial signups into Enterprise, Mid-Market, or Self-Serve."
- "Using our rules file, assign today's demo requests to reps round-robin."
- "Qualify these 60 signups and tell me which are HOT for sales."

## Credit estimate

- 0 for free, disposable and malformed emails, and for domain → company resolution (`enrichlayer_company_logo_search`)
- 1 per unique company (`enrichlayer_company_enrich`)
- up to +3 per company only when funding is actually needed to decide its segment (`funding="include"`, `extra="include"`; each section charges 1 only when it returns data). A company already matched by a headcount rule never triggers it
- 1 per unmatched domain checked with `enrichlayer_contact_validate` (optional, run first); undeliverable or disposable addresses are finished there
- 0 for the `enrichlayer_company_search` name fallback on unresolved or hosting domains (e.g. notion.so); +1 only to confirm a candidate whose search-result domain matches the email domain or is absent (mismatches are flagged as `possible_company`, not paid for)
- 1 per identified person in qualification mode (`enrichlayer_people_profile_enrich(email=...)`, 0 on 404)
- 30 signups, 22 corporate domains (20 resolve to a company, 2 don't), 4 funding checks → 20×1 + 4×3 + 2×1 = **34 credits** from stored copies. Worst case, if all 20 companies need a live fetch: +9 each → 214 credits.

The skill quotes the estimate and waits for confirmation above 20 credits, then reports the actual total from each answer's `creditCost`.

## Output preview

| Email | Company | Headcount | Segment | Owner | Rule |
|---|---|---|---|---|---|
| li@orbitpay.example | OrbitPay | 1,240 | Enterprise | maya@yourco.example | enterprise-headcount |
| ops@tinyforge.example | TinyForge | 18 | Self-Serve | queue:self-serve | default |

Behaviors handled by the router:

- Known free/disposable domains are classified locally and cached per domain; unknown domains that don't resolve to a company can be checked with `enrichlayer_contact_validate`, which fails open on HTTP 429.
- Total funding uses `funding.summary.totalFundingAmountUsd` first, falling back to summing non-null `funding.rounds[].moneyRaisedUsd`.
- Malformed emails are rejected before any API call; rules are validated on load.
- On HTTP 403 (out of credits) the batch returns the rows already paid for and marks the rest `enrichment_error`.
- Pass a persisted round-robin cursor for fair rotation across serverless instances.

**On v3:** routing, funding checks and person identification by email all work. Finding other people at a lead's company (person search, role lookup) is not available yet; supply their profile URLs instead. There is no credit-balance check, so the skill quotes an estimate instead.

Rules: `snippets/rules.json` (editable).
