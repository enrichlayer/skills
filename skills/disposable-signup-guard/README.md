# Disposable Signup Guard

Stop trial abuse and wasted enrichment spend. Every email is classified as disposable, free, corporate or invalid: well-known providers are recognised locally for free, and each unknown domain is checked once with Enrich Layer's `enrichlayer_contact_validate` (1 credit), then cached. Paid enrichment only ever runs on corporate addresses.

## Example prompts

- "Check these 500 trial signups for disposable emails."
- "Block disposable and free emails on our signup form — what should the logic be?"
- "Triage this list and enrich only the business emails with company data."

## Credit estimate

- Local triage (gmail.com, outlook.com, mailinator.com, …, your blocklist): **0 credits**
- Unknown domains: **1 credit per unique domain** (`enrichlayer_contact_validate`), 0 for repeat signups from a cached domain. Every address checked individually: 1 per address.
- Example: 120 signups, 55 recognised locally, 65 left across 38 unique domains → **38 credits**. Each corporate row already gets company name, industry and size from `enrichlayer_contact_validate` at no extra cost.
- Optional full company profile: 1 per unique corporate domain from a stored copy (domain resolution is free); 25 domains → 25 credits, worst case 250 if every profile has to be fetched live.
- Optional person profile by email: 1 per match, 0 when no profile is found; worst case 10 per match if fetched live.

The guard quotes the estimate and waits for your confirmation before paid batches, then reports the actual credits spent.

## Output preview

| Email | Class | Decision |
|---|---|---|
| ted@mailinator.com | disposable | block |
| raj@acme.example | corporate | allow |

On rate limiting (HTTP 429) or a failed check the guard **fails open** by default (`decision: "allow"`, `reason: "rate_limited_fail_open"`) so valid corporate signups are never rejected; you can choose fail-closed instead.

**On v3:** everything works. The disposable/free check is now 1 credit per unknown domain instead of free, so the local lists and 24h domain cache matter more. `enrichlayer_credits_check` reads the remaining balance for free; the guard relies on the up-front estimate and confirmation instead.
