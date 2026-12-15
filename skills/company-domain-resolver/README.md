# Company Domain Resolver

Turn a free-text company field into a verified company with domain, profile URL, and logo — resolved on blur or submit through a cached server proxy.

> ⚠️ Never wire this to raw keystrokes. Every lookup costs credits (3 per call with the enriched profile, charged even with no match). Resolve on blur/submit and cache results.

## Example prompts

- "Resolve 'Acme Robotics' in Germany to a domain and logo."
- "Clean up the company column of this 200-row CRM import."
- "Give me a cached Express/Next.js endpoint that resolves company names on form submit."

## Credit estimate

- Typical: 3 credits per unique query (logo is free)
- Fallback: +3 per candidate, up to 15 with `page_size="5"`
- Cached repeats: 0

## Output preview

| Query | Status | Company | Domain | Score |
|---|---|---|---|---|
| acme robotics | resolved | Acme Robotics | acmerobotics.com | 90 |

See `snippets/resolve-company.ts` for the cached server proxy.
