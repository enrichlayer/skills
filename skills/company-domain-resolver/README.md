# Company Domain Resolver

Turn a free-text company field into a verified company with domain, profile URL, and logo — resolved on blur or submit through a cached server proxy.

> ⚠️ Never wire this to raw keystrokes. The name and logo searches are free but rate-limited. Resolve on blur/submit, require 3+ characters, and cache results.

## Example prompts

- "Resolve 'Acme Robotics' in Germany to a domain and logo."
- "Clean up the company column of this 200-row CRM import."
- "Give me a cached Express/Next.js endpoint that resolves company names on form submit."

## Credit estimate

- Resolve (name or domain search, logo included): 0 credits
- Optional verify with `enrichlayer_company_enrich`: 1 credit per company from the stored copy, up to 10 if fetched live
- 200-row CRM import: 0 to resolve; ~150 credits to verify ~150 resolved rows (worst case 1,500 live)
- Cached repeats: 0

## Output preview

| Query | Status | Company | Domain | Score |
|---|---|---|---|---|
| acme robotics | resolved | Acme Robotics | acme.example | 100 |
| acme | needs_confirmation | Acme | acme.example | 50 |

Scoring: exact domain +80, email-domain match +50, exact name +40, HQ country +10, profile URL present +10. A `no_match` result never carries a `match`; unmatched name queries fall through to up to 5 candidates.

**On v3:** name, domain and logo resolution all work and are free. Name search takes no country filter and returns at most 10 matches, so `country` is applied locally as a tie-breaker; for an ambiguous name, supply the domain or email domain.

See `snippets/resolve-company.ts` for the cached server proxy.
