# Work Email Webhook Handler

Adds Enrich Layer work-email lookups to your backend. On the v3 tools the lookup is synchronous: `enrichlayer_people_profile_enrich` with `workEmail="include"` returns validated work addresses in the same answer, and `enrichlayer_work_contact_find` (name + company domain) is the fallback. There is no queued state and no callback, so no webhook is needed. The skill keeps what made the old handler safe:

- **No double charges** — profile URLs are canonicalized and a person already `found` in your store is never looked up again.
- **Honest verdicts** — only a single `valid` address (or a non-catchall profile address at the employer's domain) is stored as found; `catchall` and ambiguous results (several valid or several work addresses) are kept as `unconfirmed` with every candidate listed.
- **Idempotent store** — one record per canonical profile URL, with source, validity, dates and the credits it cost.
- **Cost reporting** — the estimate up front, the summed `creditCost` at the end.

[`snippets/work-email-webhook.ts`](./snippets/work-email-webhook.ts) is a zero-dependency Node service for this flow on the v3 REST API: `requestWorkEmail({ profileUrl, companyDomain? })` canonicalizes the URL, shares one lookup between concurrent calls, stores one record per person, retries 429/503, and records the credits charged. It has no callback route, because v3 sends no callbacks.

## Example prompts

- "Add Enrich Layer work-email lookups to our Node backend."
- "Our work email lookups always say pending — how do we get the results now?"
- "Look up work emails for these 20 profile URLs from our CRM export and store them without double charges."

## Credit estimate

About **2–3 credits per unique person** from a stored copy: 1 for the profile plus 1 per work email returned (usually one, sometimes more), or 1 for the profile plus 1 for `enrichlayer_work_contact_find` when the profile has none. 20 profiles ≈ 40–60 credits. Worst case, a profile not looked up in the last 30 days is fetched live for +9, so up to 220 credits for 20. Repeat lookups for someone already found cost 0; not-found profiles (404) are free.

**On v3:** synchronous work-email lookup, fallback by name + domain, dedup and cost reporting all work. Async lookup with a `callback_url` (the webhook part) is not available. Supply profile URLs, ideally with company domains from your CRM, or let the skill find people with people search in MCP mode.
