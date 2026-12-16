// Reference handler for Enrich Layer's async work-email lookup (GET /api/v2/profile/email).
//
// Uncached lookups answer HTTP 202 (queued) and hold 3 credits up front, even without a
// callback_url. The result arrives later as a POST to your callback_url (or in the dashboard's
// Work Email Lookup Logs); not-found lookups are refunded. This module:
//   - dedupes requests per canonical profile URL (scheme/host/country subdomain, case, query,
//     hash, and trailing slash variants all collapse; including concurrent in-flight calls) so a
//     retry never spends another 3 credits,
//   - signs each callback URL with a correlation_id (+ optional HMAC-SHA256 `sig`),
//   - verifies the signature before parsing the body, matches deliveries only by correlation_id,
//   - finalizes webhook deliveries idempotently (the HTTP ack never echoes the email), and
//   - expires stale pending jobs so callers know when to stop waiting.
//
// Zero dependencies. Runs on Node 22.18+ (runs .ts directly; Node 26 also accepts --strip-types); importing it has no side effects.
// Requires ENRICHLAYER_API_KEY (or ENRICH_LAYER_API_KEY). Optional ENRICHLAYER_WEBHOOK_SECRET.
// Swap InMemoryWorkEmailStore for Redis or your DB in multi-instance deployments.

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";
const CREDITS_PER_LOOKUP = 3;
const MAX_ATTEMPTS = 3;

export type WorkEmailStatus = "pending" | "found" | "not_found" | "expired";

export interface WorkEmailJob {
  correlationId: string;
  profileUrl: string;
  status: WorkEmailStatus;
  email: string | null;
  creditsHeld: number;
  creditsFinal: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkEmailJobStore {
  get(profileUrl: string): WorkEmailJob | undefined;
  getByCorrelationId(correlationId: string): WorkEmailJob | undefined;
  // Records a new job and makes it the current job for its profile URL.
  set(job: WorkEmailJob): void;
  // Updates an existing job; it stays the current job for its profile URL only if no newer
  // job (different correlationId) has replaced it.
  update(job: WorkEmailJob): void;
  list(): WorkEmailJob[];
}

export class InMemoryWorkEmailStore implements WorkEmailJobStore {
  private byProfileUrl = new Map<string, WorkEmailJob>();
  private byCorrelationId = new Map<string, WorkEmailJob>();

  get(profileUrl: string): WorkEmailJob | undefined {
    return this.byProfileUrl.get(profileUrl);
  }

  getByCorrelationId(correlationId: string): WorkEmailJob | undefined {
    return this.byCorrelationId.get(correlationId);
  }

  set(job: WorkEmailJob): void {
    this.byProfileUrl.set(job.profileUrl, job);
    this.byCorrelationId.set(job.correlationId, job);
  }

  update(job: WorkEmailJob): void {
    const existingForProfile = this.byProfileUrl.get(job.profileUrl);
    if (!existingForProfile || existingForProfile.correlationId === job.correlationId) {
      this.byProfileUrl.set(job.profileUrl, job);
    }
    this.byCorrelationId.set(job.correlationId, job);
  }

  list(): WorkEmailJob[] {
    return [...this.byProfileUrl.values()];
  }
}

export const defaultWorkEmailStore = new InMemoryWorkEmailStore();

// Missing credentials are a deployment bug: always thrown, never downgraded to a soft failure.
export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

export class WorkEmailRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "WorkEmailRequestError";
    this.status = status;
  }
}

// Canonical LinkedIn profile URL: "http://uk.LinkedIn.com/in/Example-Founder/?trk=x#a" ->
// "https://www.linkedin.com/in/example-founder". Non-/in/ URLs keep their path, minus query/hash.
export function normalizeProfileUrl(profileUrl: string): string {
  const raw = profileUrl.trim();
  const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, "");
  const slug = path.match(/^\/in\/([^/]+)$/i)?.[1];
  if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && slug) {
    return `https://www.linkedin.com/in/${decodeURIComponent(slug).toLowerCase()}`;
  }
  url.hostname = host;
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

function signatureFor(correlationId: string, secret: string): string {
  return createHmac("sha256", secret).update(correlationId).digest("hex");
}

export function signCallbackUrl(callbackUrl: string, correlationId: string, secret?: string): string {
  const url = new URL(callbackUrl);
  url.searchParams.set("correlation_id", correlationId);
  if (secret) url.searchParams.set("sig", signatureFor(correlationId, secret));
  else url.searchParams.delete("sig");
  return url.toString();
}

export function verifyCallbackSignature(url: string | URL, secret: string): boolean {
  const parsed = typeof url === "string" ? new URL(url) : url;
  const correlationId = parsed.searchParams.get("correlation_id");
  const sig = parsed.searchParams.get("sig");
  if (!correlationId || !sig) return false;
  const expected = Buffer.from(signatureFor(correlationId, secret), "utf8");
  const actual = Buffer.from(sig, "utf8");
  // timingSafeEqual throws RangeError on unequal lengths, so compare lengths first.
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export interface RequestWorkEmailOptions {
  profileUrl: string;
  callbackUrl: string;
  store?: WorkEmailJobStore;
  apiKey?: string;
  secret?: string;
  fetchImpl?: typeof fetch;
}

export interface RequestWorkEmailResult {
  job: WorkEmailJob;
  deduplicated: boolean;
}

// In-flight requests per store, keyed by normalized profile URL: concurrent calls for the same
// profile share one HTTP call (3 credits, not 6). WeakMap keeps independent stores isolated.
const inFlightByStore = new WeakMap<WorkEmailJobStore, Map<string, Promise<RequestWorkEmailResult>>>();

export async function requestWorkEmail(options: RequestWorkEmailOptions): Promise<RequestWorkEmailResult> {
  const apiKey = options.apiKey ?? process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!apiKey) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  const store = options.store ?? defaultWorkEmailStore;
  const secret = options.secret ?? process.env.ENRICHLAYER_WEBHOOK_SECRET;
  const fetchImpl = options.fetchImpl ?? fetch;
  const profileUrl = normalizeProfileUrl(options.profileUrl);

  // Idempotency: a pending or found job already holds (or spent) the 3 credits.
  const existing = store.get(profileUrl);
  // A "found" job without an email (status-only callback) is not cached: it can be re-requested.
  if (existing && (existing.status === "pending" || (existing.status === "found" && existing.email))) {
    return { job: existing, deduplicated: true };
  }

  let inFlight = inFlightByStore.get(store);
  if (!inFlight) {
    inFlight = new Map();
    inFlightByStore.set(store, inFlight);
  }
  const pending = inFlight.get(profileUrl);
  if (pending) return pending.then((result) => ({ job: result.job, deduplicated: true }));

  const inFlightMap = inFlight;
  const request = sendWorkEmailRequest(profileUrl, options.callbackUrl, store, apiKey, secret, fetchImpl).finally(() => {
    inFlightMap.delete(profileUrl);
  });
  inFlightMap.set(profileUrl, request);
  return request;
}

async function sendWorkEmailRequest(
  profileUrl: string,
  callbackUrl: string,
  store: WorkEmailJobStore,
  apiKey: string,
  secret: string | undefined,
  fetchImpl: typeof fetch,
): Promise<RequestWorkEmailResult> {
  const correlationId = randomUUID();
  const qs = new URLSearchParams({
    profile_url: profileUrl,
    callback_url: signCallbackUrl(callbackUrl, correlationId, secret),
  });
  const url = `${API_BASE}/profile/email?${qs}`;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
    const now = Date.now();
    if (res.status === 202) {
      const job: WorkEmailJob = {
        correlationId, profileUrl, status: "pending", email: null,
        creditsHeld: CREDITS_PER_LOOKUP, creditsFinal: null, createdAt: now, updatedAt: now,
      };
      store.set(job);
      return { job, deduplicated: false };
    }
    if (res.status === 200) {
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const outcome = resolveOutcome(body);
      const job: WorkEmailJob = {
        correlationId, profileUrl, ...outcome,
        creditsHeld: CREDITS_PER_LOOKUP, createdAt: now, updatedAt: now,
      };
      store.set(job);
      return { job, deduplicated: false };
    }
    if (res.status === 401 || res.status === 403) {
      throw new WorkEmailRequestError(res.status, `/profile/email -> HTTP ${res.status} (check API key, plan, and credits)`);
    }
    if (res.status === 400 || res.status === 404) {
      throw new WorkEmailRequestError(res.status, `/profile/email -> HTTP ${res.status} for ${profileUrl}`);
    }
    if ((res.status === 429 || res.status >= 500) && attempt < MAX_ATTEMPTS) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
      continue;
    }
    throw new WorkEmailRequestError(res.status, `/profile/email -> HTTP ${res.status}`);
  }
  throw new WorkEmailRequestError(0, "/profile/email -> retries exhausted");
}

function pickEmail(payload: Record<string, unknown>): string | null {
  for (const raw of [payload.email, payload.work_email]) {
    if (typeof raw === "string" && raw.trim()) return raw.trim();
  }
  return null;
}

interface WorkEmailOutcome {
  status: "found" | "not_found";
  email: string | null;
  creditsFinal: number;
}

// The callback payload is { email?, status?: "email_found" | "email_not_found", profile_url? }.
// The canonical status wins; refunds follow status "email_not_found". Infer from the email
// field only when status is omitted or unrecognized.
function resolveOutcome(payload: Record<string, unknown>): WorkEmailOutcome {
  const email = pickEmail(payload);
  if (payload.status === "email_not_found") return { status: "not_found", email: null, creditsFinal: 0 };
  if (payload.status === "email_found") return { status: "found", email, creditsFinal: CREDITS_PER_LOOKUP };
  return email
    ? { status: "found", email, creditsFinal: CREDITS_PER_LOOKUP }
    : { status: "not_found", email: null, creditsFinal: 0 };
}

export interface WebhookOptions {
  store?: WorkEmailJobStore;
  secret?: string;
}

export async function handleWorkEmailWebhook(req: Request, options: WebhookOptions = {}): Promise<Response> {
  if (req.method !== "POST") return Response.json({ ok: false, error: "method_not_allowed" }, { status: 405 });
  const store = options.store ?? defaultWorkEmailStore;
  const secret = options.secret ?? process.env.ENRICHLAYER_WEBHOOK_SECRET;

  // Authenticate from the URL before reading or parsing the (attacker-controlled) body.
  const url = new URL(req.url);
  if (secret && !verifyCallbackSignature(url, secret)) {
    return Response.json({ ok: false, error: "invalid_signature" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await req.text());
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    payload = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  // Jobs are matched only by the correlation_id from the (signed) callback URL. profile_url in the
  // body is never used for lookup, so a stale signature plus a forged profile_url cannot touch
  // another job.
  const correlationId = url.searchParams.get("correlation_id");
  const job = correlationId ? store.getByCorrelationId(correlationId) : undefined;
  if (!job) return Response.json({ ok: false, error: "unknown_correlation_id" }, { status: 404 });
  if (typeof payload.profile_url === "string") {
    let bodyProfileUrl: string | null = null;
    try {
      bodyProfileUrl = normalizeProfileUrl(payload.profile_url);
    } catch {
      bodyProfileUrl = null;
    }
    if (bodyProfileUrl !== job.profileUrl) {
      return Response.json({ ok: false, error: "profile_url_mismatch" }, { status: 409 });
    }
  }

  // The acknowledgment never echoes the email: read it from your store, not the HTTP response.
  if (job.status === "found" || job.status === "not_found") {
    return Response.json({ ok: true, idempotent: true, status: job.status, correlationId: job.correlationId });
  }

  // not_found: the 3 held credits are refunded.
  const updated: WorkEmailJob = { ...job, ...resolveOutcome(payload), updatedAt: Date.now() };
  // A late webhook for an expired job must not clobber a newer job for the same profile.
  store.update(updated);
  return Response.json({ ok: true, idempotent: false, status: updated.status, correlationId: updated.correlationId });
}

// Marks pending jobs older than maxAgeMs as "expired": stop waiting and check the dashboard's
// Work Email Lookup Logs instead. A late webhook can still finalize an expired job.
export function expireStaleJobs(maxAgeMs: number, store: WorkEmailJobStore = defaultWorkEmailStore, now: number = Date.now()): WorkEmailJob[] {
  const expired: WorkEmailJob[] = [];
  for (const job of store.list()) {
    if (job.status === "pending" && now - job.createdAt > maxAgeMs) {
      const updated: WorkEmailJob = { ...job, status: "expired", updatedAt: now };
      store.update(updated);
      expired.push(updated);
    }
  }
  return expired;
}

// Example (Node 22.18+): node work-email-webhook.ts https://www.linkedin.com/in/example-founder https://hooks.acme.example/work-email
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [profileUrl, callbackUrl] = process.argv.slice(2);
  if (profileUrl && callbackUrl) {
    requestWorkEmail({ profileUrl, callbackUrl })
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
