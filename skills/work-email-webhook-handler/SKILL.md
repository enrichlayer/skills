---
name: work-email-webhook-handler
description: Integrates Enrich Layer's async work-email lookup into a backend with a zero-dependency TypeScript reference handler — deduped requests, signed callback URLs, idempotent webhook finalization, and stale-job expiry. Use when asked to "set up the work email webhook", "handle callback_url results", "integrate enrich_work_email in our app", or "why is my work email lookup pending".
---

# Work Email Webhook Handler

Ship a correct integration for the async work-email lookup. Uncached lookups always answer HTTP 202 (queued), hold 3 credits up front, and deliver the result later to your `callback_url` (or the dashboard's Work Email Lookup Logs); not-found lookups are refunded. The reference handler in `snippets/work-email-webhook.ts` makes that flow safe to retry and safe to expose.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `runtime` | No | Node 22.18+ | Any Fetch-API runtime with `node:crypto` (Node, Bun, Deno with node compat). |
| `callback_base_url` | Yes | — | Public HTTPS endpoint that will receive results, e.g. `https://hooks.acme.example/work-email`. |
| `store` | No | in-memory | Persistence for jobs (Redis/DB in multi-instance deployments). |
| `webhook_secret` | No | `ENRICHLAYER_WEBHOOK_SECRET` | Enables HMAC-SHA256 signing of callback URLs. |
| `profile_urls` | No | — | Person profile URLs to test the flow with (MCP mode). |

## Tools & Credit Budget

The skill authors code and, when asked, exercises the flow through `https://mcp.enrichlayer.com/v2/mcp`.

| Tool / endpoint | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight before test lookups (lags 5–30s behind charges). |
| `enrich_work_email` (`GET /api/v2/profile/email`) | 3 held up front; refunded if not found | One lookup per unique profile URL; params `profile_url`, `callback_url`. |

**Typical budget:** 3 credits per unique profile URL; repeat requests for a pending or found profile cost **0** because the handler dedupes them. A 20-profile test batch holds at most 60 credits.

## Workflow

1. **Pre-flight.** If running live test lookups, call `enrich_credit_balance()` and quote `3 × unique profiles`; confirm before spending.
2. **Install the snippet.** Copy `snippets/work-email-webhook.ts` into the backend. It uses only Fetch `Request`/`Response` and `node:crypto` / `node:url`, and runs on Node 22.18+ (runs .ts directly; Node 26 also accepts --strip-types) and under `tsc --strict`.
3. **Configure secrets.** Set `ENRICHLAYER_API_KEY` (fallback `ENRICH_LAYER_API_KEY`) and `ENRICHLAYER_WEBHOOK_SECRET`. **Always configure `ENRICHLAYER_WEBHOOK_SECRET` in production**: without it callbacks are unsigned and only an exact `correlation_id` match is accepted. A missing API key throws `ConfigurationError` — never swallow it.
4. **Request lookups.** Call `requestWorkEmail({ profileUrl, callbackUrl, store })`:
   - The profile URL is canonicalized before in-flight dedup and store lookup: `https://www.linkedin.com/in/<lowercase slug>` (any scheme, `www.`/country subdomains such as `uk.linkedin.com`, query, hash, and trailing slash collapse to one key), so URL variants share one 3-credit hold.
   - If the store already has a `pending` job, or a `found` job with a non-null email, for it, the existing job is returned with `deduplicated: true` and no credits are spent. Concurrent calls for the same profile share one in-flight HTTP request (3 credits, never 6).
   - Otherwise the handler generates a `correlation_id`, signs the callback URL (`sig` = HMAC-SHA256 of the correlation ID when a secret is set), and calls `GET /api/v2/profile/email?profile_url=...&callback_url=...`.
   - HTTP 202 (`{ "email_queue_count": 1 }`) → job `pending` (`creditsHeld: 3`, `creditsFinal: null`). HTTP 200 is finalized immediately with the same `status` rules as step 6. HTTP 401/403 → thrown. HTTP 400/404 → thrown, nothing stored. HTTP 429/5xx → bounded retry, then thrown.
   - In MCP mode, the equivalent call is `enrich_work_email(profile_url=<url>, callback_url=<signed callback url>)`; report the result as `pending (async)`.
5. **Mount the webhook.** Route `POST <callback path>` to `handleWorkEmailWebhook(req, { store })`. It returns `405` for non-POST, `401` for a missing/invalid `sig` when a secret is set (checked on the URL **before** the raw body is read or parsed), `400` for invalid JSON, `404` for an unknown `correlation_id`, and `409` when a body `profile_url` does not match the job's canonical URL. Jobs are matched **only** by the callback URL's `correlation_id`; the body `profile_url` is never used for lookup, so a stale valid signature plus a forged `profile_url` cannot overwrite another user's job. Email is read from `email` (fallback `work_email` when `email` is missing or empty).
6. **Finalize idempotently.** The callback payload is `{ "email": string, "status": "email_found" | "email_not_found", "profile_url": string }` (all optional). `status` wins: `email_not_found` → `not_found` (`email: null`, `creditsFinal: 0`, the 3 held credits are refunded) even if another field is non-empty; `email_found` → `found` (`creditsFinal: 3`, `email` may be `null` if omitted). Only when `status` is missing or unrecognized, infer from `email ?? work_email`: non-empty → `found`, empty/null → `not_found`. A late webhook for an expired job finalizes that job but never replaces a newer job for the same profile. Duplicate deliveries for a finalized job return `200 { ok: true, idempotent: true }` without mutating it. The acknowledgment is always `{ ok, idempotent, status, correlationId }` — it never echoes the email (read it from your store).
7. **Expire stale jobs.** Run `expireStaleJobs(maxAgeMs)` on a schedule (e.g. every hour with a 24h max age). Expired jobs tell callers to stop waiting and check the dashboard's Work Email Lookup Logs; a late webhook can still finalize them.
8. **Verify.** Run `node --test scripts/test-snippets.mjs` from the repository root.

## Output Format

Deliver the integration as:

```markdown
## Work Email Webhook Integration — <service>
- Files: `src/enrichlayer/work-email-webhook.ts` (from snippet), route `POST /webhooks/work-email`
- Env: ENRICHLAYER_API_KEY, ENRICHLAYER_WEBHOOK_SECRET
- Store: <in-memory | Redis | Postgres table work_email_jobs>
- Expiry: expireStaleJobs(24h) hourly

| Profile | Status | Email | Credits held | Credits final |
|---|---|---|---|---|
| https://www.linkedin.com/in/example-founder | pending (async) | — | 3 | — |
```

Job record shape:

```json
{"correlationId": "uuid", "profileUrl": "https://www.linkedin.com/in/example-founder", "status": "pending|found|not_found|expired", "email": null, "creditsHeld": 3, "creditsFinal": null, "createdAt": 0, "updatedAt": 0}
```

## Error Handling

| Case | Action |
|---|---|
| Missing API key | `ConfigurationError` is thrown on every outbound request — fix the deployment; never fail open. |
| 401 / 403 | Thrown as `WorkEmailRequestError`; stop the batch and check the key, plan, and credits. |
| 400 / 404 | Thrown; nothing is stored, so no phantom pending hold is tracked. |
| 429 / 5xx | Retried up to 3 attempts with exponential backoff, then thrown. Each request aborts after 30 s. |
| HTTP 202 | Normal: record `pending (async)` — never report it as a miss. |
| Webhook with bad or missing `sig` | Respond `401`; do not touch the store. |
| Unknown `correlation_id` | Respond `404` (lets you spot misrouted or forged deliveries). |
| Body `profile_url` ≠ job's profile | Respond `409`; do not touch the store. |
| Duplicate webhook delivery | Respond `200` with `idempotent: true`; do not change credits or timestamps. |
| No webhook after `maxAgeMs` | Job becomes `expired`; check Work Email Lookup Logs in the dashboard. |
