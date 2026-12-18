// Cached server-side company resolver for the Enrich Layer v3 REST API.
//
// IMPORTANT: Call this from your backend on form BLUR or SUBMIT only, never on unthrottled
// keystrokes. Resolution is free (GET /v3/company/search and GET /v3/company/logo cost 0 credits)
// but still counts against rate limits (429) and adds latency. The optional verify step
// (GET /v3/company: 1 credit from a stored copy, +9 when fetched live, 404 free) is meant for batch
// cleanup, not interactive forms.
//
// Runs directly on Node 26 `node --strip-types` (no build step); also Node 18+ via a TS
// toolchain. Requires ENRICHLAYER_API_KEY (read at call time). Swap the in-memory Map for
// Redis or your DB in multi-instance deployments. Importing this file has no side effects.

const API_BASE = "https://api.enrichlayer.com";
const MAX_CACHE_ENTRIES = 1_000;

const HIT_TTL_MS = 30 * 24 * 3600 * 1000;
const MISS_TTL_MS = 24 * 3600 * 1000;
const MIN_QUERY_LENGTH = 3;
const MAX_CANDIDATES = 5;
const VERIFY_MAX_AGE_SECONDS = 2_592_000; // 30 days: answered from the stored copy when there is one

export type ResolveStatus = "resolved" | "needs_confirmation" | "candidates" | "no_match" | "not_triggered" | "error";

export interface CompanyMatch {
  name: string | null;
  domain: string | null; // host of domain.resolved
  profileUrl: string | null; // linkedinUrl
  logo: string | null; // logoUrl from the search, else profileImageUrl.linkedin after verify
  country: string | null; // location.country (two-letter code)
  score: number;
  verified: boolean; // true only after GET /v3/company confirmed the website host
}

export interface CandidateDetail {
  profileUrl: string | null;
  name: string | null;
  domain: string | null;
  country: string | null;
  employeeCount: number | null;
  score: number;
  source: "search" | "logo_search";
}

export interface ResolveResult {
  query: string;
  status: ResolveStatus;
  match: CompanyMatch | null;
  candidates: string[]; // profile URLs, highest score first (submit: up to 5 alternatives; blur: only with status "candidates")
  candidateDetails: CandidateDetail[];
  tied: boolean; // true when another match has the same top score: say so, do not auto-select silently
  cached: boolean;
  asOf: string; // meta.updatedAt when verified, else the call date
  creditsSpent: number; // sum of X-EnrichLayer-Credit-Cost for this call (0 when served from cache)
  reason?: string; // status "error" (transient failure; not cached) or a verify step that could not run
}

export interface ResolveInput {
  query: string;
  trigger: "blur" | "submit";
  emailDomain?: string; // corporate email domain of the user: strong tie-breaker for name queries
  country?: string; // ISO 3166-1 alpha-2, compared locally with location.country
  verify?: boolean; // paid: confirm the match with GET /v3/company
  allowSearchFallback?: boolean; // default true: return candidates when nothing scores >= 50
}

// Missing credentials: always thrown, never hidden as status "error".
export class ConfigurationError extends Error {}

export class ResolveError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

interface SearchHit {
  companyName?: string | null;
  logoUrl?: string | null;
  domain?: { resolved?: string | null; original?: string | null } | null;
  industry?: string | null;
  employeeCount?: number | null;
  location?: { city?: string | null; state?: string | null; country?: string | null } | null;
  linkedinUrl?: string | null;
}

interface CompanyProfile {
  name?: string | null;
  websiteUrl?: string | null;
  profileImageUrl?: { linkedin?: string | null } | null;
  meta?: { updatedAt?: string | null } | null;
}

interface ApiResult<T> {
  data: T | null; // null on 404 (free)
  creditCost: number;
}

const cache = new Map<string, { value: ResolveResult; expires: number }>();
const inFlight = new Map<string, Promise<ResolveResult>>();

function creditCostOf(res: Response): number {
  const n = Number(res.headers.get("X-EnrichLayer-Credit-Cost") ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 429 and 5xx are retried once (interactive forms should not wait longer); errors are never charged.
async function callApi<T>(path: string, params: Record<string, string | undefined>): Promise<ApiResult<T>> {
  const apiKey = getApiKey();
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${qs}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) return { data: null, creditCost: 0 };
    if ((res.status === 429 || res.status >= 500) && attempt < 1) {
      await new Promise((r) => setTimeout(r, res.status === 429 ? 1000 : 5000));
      continue;
    }
    if (!res.ok) throw new ResolveError(res.status, `${path} -> HTTP ${res.status}`);
    try {
      return { data: (await res.json()) as T, creditCost: creditCostOf(res) };
    } catch {
      throw new ResolveError(res.status, `${path} -> invalid JSON`);
    }
  }
}

const isFatal = (err: unknown): boolean =>
  err instanceof ConfigurationError || (err instanceof ResolveError && (err.status === 401 || err.status === 403));

const hostMatches = (host: string, domain: string): boolean => host === domain || host.endsWith("." + domain);

function cacheSet(key: string, value: ResolveResult, ttl: number): void {
  cache.delete(key);
  cache.set(key, { value, expires: Date.now() + ttl });
  // Map iteration order is insertion order: evict the oldest entries first.
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function normalize(raw: string): { kind: "domain" | "name"; value: string } {
  const v = raw.trim().replace(/\s+/g, " ").toLowerCase();
  const stripped = v.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0] ?? "";
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(stripped)) return { kind: "domain", value: stripped };
  return { kind: "name", value: v };
}

function hostOf(website?: string | null): string | null {
  if (!website) return null;
  try {
    return new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

// Same weights as the SKILL.md table. Domain queries only ever see hits whose domain matches.
function scoreHit(hit: SearchHit, q: { kind: "domain" | "name"; value: string }, emailDomain?: string, country?: string): number {
  let score = hit.linkedinUrl ? 10 : 0;
  const host = hostOf(hit.domain?.resolved);
  if (q.kind === "domain") {
    if (host && hostMatches(host, q.value)) score += 80;
  } else {
    const ed = emailDomain?.trim().toLowerCase();
    if (host && ed && hostMatches(host, ed)) score += 50;
    if (hit.companyName && hit.companyName.trim().replace(/\s+/g, " ").toLowerCase() === q.value) score += 40;
  }
  if (country && hit.location?.country && hit.location.country.toUpperCase() === country.trim().toUpperCase()) score += 10;
  return Math.min(score, 100);
}

function emptyResult(query: string, status: ResolveStatus, asOf: string): ResolveResult {
  return { query, status, match: null, candidates: [], candidateDetails: [], tied: false, cached: false, asOf, creditsSpent: 0 };
}

async function resolveUncached(
  query: string,
  q: { kind: "domain" | "name"; value: string },
  input: ResolveInput,
): Promise<ResolveResult> {
  const today = new Date().toISOString().slice(0, 10);
  let creditsSpent = 0;
  let hits: SearchHit[] = [];
  let source: CandidateDetail["source"] = "logo_search";

  if (q.kind === "domain") {
    // Free. Keep only matches whose domain.resolved is the queried domain or a subdomain of it.
    const found = await callApi<SearchHit[]>("/v3/company/logo", { q: q.value });
    creditsSpent += found.creditCost;
    hits = (found.data ?? []).filter((h) => {
      const host = hostOf(h.domain?.resolved);
      return host !== null && hostMatches(host, q.value);
    });
  } else {
    const found = await callApi<SearchHit[]>("/v3/company/search", { q: q.value }); // free, up to 10
    creditsSpent += found.creditCost;
    hits = found.data ?? [];
    source = "search";
    if (hits.length === 0) {
      const logos = await callApi<SearchHit[]>("/v3/company/logo", { q: q.value }); // free, tried once
      creditsSpent += logos.creditCost;
      hits = logos.data ?? [];
      source = "logo_search";
    }
  }

  // Stable sort: equal scores keep the API's order.
  const scored = hits
    .map((hit) => ({ hit, score: scoreHit(hit, q, input.emailDomain, input.country) }))
    .sort((a, b) => b.score - a.score);
  const details: CandidateDetail[] = scored.map(({ hit, score }) => ({
    profileUrl: hit.linkedinUrl ?? null,
    name: hit.companyName ?? null,
    domain: hostOf(hit.domain?.resolved),
    country: hit.location?.country ?? null,
    employeeCount: typeof hit.employeeCount === "number" ? hit.employeeCount : null,
    score,
    source,
  }));
  const best = details[0];
  const tied = details.length > 1 && details[1]?.score === best?.score;
  const status: ResolveStatus = !best ? "no_match" : best.score >= 80 ? "resolved" : best.score >= 50 ? "needs_confirmation" : "no_match";

  // Invariant: a no_match result never carries a match. Low scores fall through to candidates.
  if (status === "no_match" || !best) {
    if (input.allowSearchFallback === false || details.length === 0) {
      return { ...emptyResult(query, "no_match", today), creditsSpent };
    }
    const top = details.slice(0, MAX_CANDIDATES);
    return {
      ...emptyResult(query, "candidates", today),
      candidates: top.map((c) => c.profileUrl).filter((u): u is string => Boolean(u)),
      candidateDetails: top,
      tied,
      creditsSpent,
    };
  }

  const bestHit = scored[0]?.hit;
  const match: CompanyMatch = {
    name: best.name,
    domain: best.domain,
    profileUrl: best.profileUrl,
    logo: bestHit?.logoUrl ?? null, // never fail a resolve over a missing logo
    country: best.country,
    score: best.score,
    verified: false,
  };
  const alternatives = details.slice(1, 1 + MAX_CANDIDATES);
  const result: ResolveResult = {
    query,
    status,
    match,
    candidates: alternatives.map((c) => c.profileUrl).filter((u): u is string => Boolean(u)),
    candidateDetails: alternatives,
    tied,
    cached: false,
    asOf: today,
    creditsSpent,
  };

  if (input.verify && match.profileUrl) {
    try {
      // 1 credit from a stored copy (+9 when fetched live); no sections requested; 404 free.
      const verified = await callApi<CompanyProfile>("/v3/company", {
        url: match.profileUrl,
        maxAgeSeconds: String(VERIFY_MAX_AGE_SECONDS),
      });
      result.creditsSpent += verified.creditCost;
      const p = verified.data;
      if (!p) {
        result.status = "needs_confirmation";
        result.reason = "verify: profile not found";
      } else {
        const websiteHost = hostOf(p.websiteUrl);
        match.verified = Boolean(websiteHost && match.domain && hostMatches(websiteHost, match.domain));
        if (!match.verified) {
          result.status = "needs_confirmation";
          result.reason = "verify: website host does not match the domain";
        }
        match.name = match.name ?? p.name ?? null;
        match.logo = match.logo ?? p.profileImageUrl?.linkedin ?? null;
        if (p.meta?.updatedAt) result.asOf = p.meta.updatedAt.slice(0, 10);
      }
    } catch (err) {
      // 409 (stale copy), 429 and 5xx: keep the free, unverified result.
      if (isFatal(err)) throw err;
      result.reason = `verify: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  return result;
}

// blur returns the single best match; submit also returns up to 5 alternatives.
function viewFor(trigger: ResolveInput["trigger"], r: ResolveResult): ResolveResult {
  if (trigger === "blur" && r.match) return { ...r, candidates: [], candidateDetails: [] };
  return r;
}

export async function resolveCompany(input: ResolveInput): Promise<ResolveResult> {
  const today = new Date().toISOString().slice(0, 10);
  if (!["blur", "submit"].includes(input.trigger) || input.query.trim().length < MIN_QUERY_LENGTH) {
    return emptyResult(input.query, "not_triggered", today);
  }
  getApiKey(); // missing key is a deployment bug: throw before touching cache or network
  const q = normalize(input.query);
  const key = [
    q.kind, q.value, input.country ?? "", input.emailDomain ?? "",
    input.verify ? "verify" : "", input.allowSearchFallback === false ? "nofallback" : "",
  ].join(":");

  const c = cache.get(key);
  if (c && c.expires > Date.now()) return viewFor(input.trigger, { ...c.value, cached: true, creditsSpent: 0 });
  const pending = inFlight.get(key);
  if (pending) return pending.then((r) => viewFor(input.trigger, r)); // collapse duplicate concurrent requests

  const job = resolveUncached(input.query, q, input)
    .then((value) => {
      cacheSet(key, value, value.status === "no_match" ? MISS_TTL_MS : HIT_TTL_MS);
      return value;
    })
    .catch((err: unknown): ResolveResult => {
      // Config and auth (401/403) errors surface to the caller; transient errors carry a reason.
      if (isFatal(err)) throw err;
      const reason = err instanceof Error ? err.message : String(err);
      return { ...emptyResult(input.query, "error", today), reason };
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job.then((r) => viewFor(input.trigger, r));
}

// Example HTTP handler (framework-agnostic, Fetch API Request/Response):
export async function handleResolveRequest(req: Request): Promise<Response> {
  let body: { query?: string; trigger?: "blur" | "submit"; emailDomain?: string; country?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return new Response("invalid JSON", { status: 400 });
  }
  if (!body.query || !body.trigger) return new Response("query and trigger required", { status: 400 });
  const result = await resolveCompany({ query: body.query, trigger: body.trigger, emailDomain: body.emailDomain, country: body.country });
  return Response.json(result);
}
