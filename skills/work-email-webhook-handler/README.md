# Work Email Webhook Handler

Enrich Layer's work-email lookup is asynchronous: it answers "queued" right away, holds 3 credits, and sends the result to your webhook later (refunding the credits when no email is found). This skill gives you a ready-to-use TypeScript handler that makes the flow safe:

- **No double charges** — repeat requests for the same person reuse the pending or found job.
- **Signed callbacks** — each callback URL carries a correlation ID and an optional HMAC signature.
- **Idempotent webhooks** — duplicate deliveries never change a finished result.
- **Canonical status** — the callback `{ email, status: "email_found" | "email_not_found", profile_url }` is finalized by `status`; `email_not_found` refunds the 3 credits.
- **Expiry** — jobs that never get a result are marked expired so you know when to stop waiting.

The handler lives in [`snippets/work-email-webhook.ts`](./snippets/work-email-webhook.ts). It has no dependencies and runs on Node 22.18+ (runs .ts directly; Node 26 also accepts --strip-types).

## Example prompts

- "Add Enrich Layer work-email lookups with a webhook to our Node backend."
- "Our work email lookups always say pending — how do we receive the results?"
- "Make our work-email webhook idempotent and verify its signature."

## Credit estimate

**3 credits per unique person**, held up front and refunded if no email is found. Repeat requests for a person who is already pending or found cost **0**. Testing with 20 profiles holds at most 60 credits.

## Quick start

```ts
import { requestWorkEmail, handleWorkEmailWebhook, expireStaleJobs } from "./work-email-webhook.ts";

await requestWorkEmail({
  profileUrl: "https://www.linkedin.com/in/example-founder",
  callbackUrl: "https://hooks.acme.example/work-email",
});
// POST /work-email  -> return handleWorkEmailWebhook(request)
// hourly            -> expireStaleJobs(24 * 3600 * 1000)
```
