// Cached server-side company resolver for Enrich Layer v2.
//
// IMPORTANT: Call this from your backend on form BLUR or SUBMIT only.
// Never fire it on unthrottled keystrokes — each lookup costs 3 credits
// (2 + 1 for enrich_profile="enrich"), charged even when no company matches.
//
// Runs directly on Node 26 `node --strip-types` (no build step); also Node 18+ via a TS
// toolchain. Requires ENRICHLAYER_API_KEY. Swap the in-memory Map for
// Redis or your DB in multi-instance deployments.

const API_BASE = "https://enrichlayer.com/api/v2";
const API_KEY = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;

const HIT_TTL_MS = 30 * 24 * 3600 * 1000;
const MISS_TTL_MS = 24 * 3600 * 1000;
const MIN_QUERY_LENGTH = 3;

export type ResolveStatus = "resolved" | "needs_confirmation" | "candidates" | "no_match" | "not_triggered" | "error";
export interface ResolveResult {
  query: string;
  status: ResolveStatus;
  match: {
    name: string | null;
    domain: string | null;
    profileUrl: string;
    logo: string | null;
    logoIsTemporary: boolean;
    score: number;
  } | null;
  candidates: string[];
  cached: boolean;
  asOf: string;
}

const cache = new Map<string, { value: ResolveResult; expires: number }>();
const inFlight = new Map<string, Promise<ResolveResult>>();

async function callApi<T>(path: string, params: Record<string, string | undefined>): Promise<T | null> {
  if (!API_KEY) throw new Error("Set ENRICHLAYER_API_KEY");
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const res = await fetch(`${API_BASE}${path}?${qs}`, { headers: { Authorization: `Bearer ${API_KEY}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return (await res.json()) as T;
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
    return new URL(website.startsWith("http") ? website : `https://${website}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function resolveUncached(
  query: string,
  q: { kind: "domain" | "name"; value: string },
  emailDomain?: string,
  country?: string,
): Promise<ResolveResult> {
  const today = new Date().toISOString().slice(0, 10);
  const params =
    q.kind === "domain"
      ? { company_domain: q.value, enrich_profile: "enrich" }
      : { company_name: q.value, company_domain: emailDomain, company_location: country, enrich_profile: "enrich" };

  const hit = await callApi<any>("/company/resolve", params); // 3 credits (2 + 1 for enrich_profile)
  if (hit?.url) {
    const p = hit.profile ?? {};
    const domain = hostOf(p.website);
    let logo: string | null = p.profile_pic_url ?? null;
    let logoIsTemporary = false;
    if (!logo) {
      const pic = await callApi<{ tmp_profile_pic_url: string }>("/company/profile-picture", {
        company_profile_url: hit.url,
      }); // 0 credits
      logo = pic?.tmp_profile_pic_url ?? null;
      logoIsTemporary = Boolean(logo);
    }
    // An exact website-host match on a domain query is decisive on its own (+80).
    // Name queries: exact name match (+40) + enriched profile (+10) = 50 -> needs_confirmation;
    // adding an email-domain match (+50) reaches 100 -> resolved.
    let score = hit.profile ? 10 : 0;
    if (q.kind === "domain") {
      if (domain && domain === q.value) score += 80;
    } else {
      if (domain && emailDomain && domain === emailDomain) score += 50;
      if (p.name && p.name.toLowerCase() === q.value) score += 40;
    }
    if (country && p.hq?.country === country.toUpperCase()) score += 10;
    score = Math.min(score, 100);
    const status: ResolveStatus = score >= 80 ? "resolved" : score >= 50 ? "needs_confirmation" : "no_match";
    // Invariant: a no_match result never carries a match. Name queries fall through to candidates.
    if (status !== "no_match" || q.kind !== "name") {
      return {
        query,
        status,
        match: status === "no_match" ? null : { name: p.name ?? null, domain, profileUrl: hit.url, logo, logoIsTemporary, score },
        candidates: [],
        cached: false,
        asOf: hit.last_updated?.slice(0, 10) ?? today,
      };
    }
  }

  if (q.kind === "name") {
    // Fallback: 3 credits per URL returned, max 5 URLs (worst case 3 + 15 = 18 with the lookup).
    const found = await callApi<{ results: { linkedin_profile_url: string }[] }>("/search/company", {
      name: q.value,
      country,
      page_size: "5",
    });
    const candidates = (found?.results ?? []).map((r) => r.linkedin_profile_url);
    if (candidates.length) return { query, status: "candidates", match: null, candidates, cached: false, asOf: today };
  }
  return { query, status: "no_match", match: null, candidates: [], cached: false, asOf: today };
}

export async function resolveCompany(input: {
  query: string;
  trigger: "blur" | "submit";
  emailDomain?: string;
  country?: string;
}): Promise<ResolveResult> {
  const today = new Date().toISOString().slice(0, 10);
  if (!["blur", "submit"].includes(input.trigger) || input.query.trim().length < MIN_QUERY_LENGTH) {
    return { query: input.query, status: "not_triggered", match: null, candidates: [], cached: false, asOf: today };
  }
  const q = normalize(input.query);
  const key = `${q.kind}:${q.value}:${input.country ?? ""}:${input.emailDomain ?? ""}`;

  const c = cache.get(key);
  if (c && c.expires > Date.now()) return { ...c.value, cached: true };
  const pending = inFlight.get(key);
  if (pending) return pending; // collapse duplicate concurrent requests

  const job = resolveUncached(input.query, q, input.emailDomain, input.country)
    .then((value) => {
      const ttl = value.status === "no_match" ? MISS_TTL_MS : HIT_TTL_MS;
      cache.set(key, { value, expires: Date.now() + ttl });
      return value;
    })
    .catch((): ResolveResult => ({ query: input.query, status: "error", match: null, candidates: [], cached: false, asOf: today }))
    .finally(() => inFlight.delete(key));
  inFlight.set(key, job);
  return job;
}

// Example HTTP handler (framework-agnostic, Fetch API Request/Response):
export async function handleResolveRequest(req: Request): Promise<Response> {
  const body = (await req.json()) as { query?: string; trigger?: "blur" | "submit"; emailDomain?: string; country?: string };
  if (!body.query || !body.trigger) return new Response("query and trigger required", { status: 400 });
  const result = await resolveCompany({ query: body.query, trigger: body.trigger, emailDomain: body.emailDomain, country: body.country });
  return Response.json(result);
}
