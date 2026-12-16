// Inbound lead router backed by the Enrich Layer v2 API.
// Usage: node --strip-types router.ts rules.json lead1@acme.example lead2@globex.example
// Runs directly on Node 26 `--strip-types`; importing it has no side effects.
// Requires ENRICHLAYER_API_KEY in the environment (read at call time).
// Funding is fetched lazily: /company (funding_data + extra) runs only when no earlier rule
// matched and the first still-undecided rule actually inspects funding.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";
export type Conditions = {
  employees_min?: number;
  employees_max?: number;
  industries_any?: string[];
  countries_any?: string[];
  total_funding_min_usd?: number;
  last_round_within_days?: number;
};
export type Rules = {
  default_segment: string;
  segments: { id: string; segment: string; when: Conditions }[];
  owners: Record<string, { mode: "round_robin"; list: string[] } | { mode: "by_country"; map: Record<string, string> }>;
};
type Firmo = {
  name: string | null;
  url: string | null;
  headcount: number | null;
  industry: string | null;
  country: string | null;
  totalFundingUsd: number | null;
  lastRoundDate: string | null;
  fundingLoaded: boolean; // true once /company (funding_data + extra) was fetched for this domain
  asOf: string | null;
};
export type Routed = {
  email: string;
  segment: string;
  owner: string;
  matchedRule: string;
  company: Firmo | null;
  status: "routed" | "enrichment_error";
  checkSkipped?: boolean; // disposable check was rate limited (429) and failed open
  error?: string; // set when status is "enrichment_error"
};

// Missing credentials are a deployment bug: always thrown, never routed around.
export class ConfigurationError extends Error {}

// Non-retryable HTTP error (401/403/4xx/5xx after retries are handled separately).
export class EnrichLayerHttpError extends Error {
  readonly path: string;
  readonly status: number;
  constructor(path: string, status: number, message?: string) {
    super(message ?? `${path} -> HTTP ${status}`);
    this.name = "EnrichLayerHttpError";
    this.path = path;
    this.status = status;
  }
}

// Raised when 429/503 retries are exhausted, so callers can report an enrichment
// error instead of silently routing the lead as "no_match".
export class EnrichmentRetryError extends Error {
  readonly path: string;
  readonly status: number;
  constructor(path: string, status: number) {
    super(`${path} -> HTTP ${status} after retries`);
    this.name = "EnrichmentRetryError";
    this.path = path;
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;
  if (!key || !key.trim()) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  return key.trim();
}

async function callApi<T>(path: string, params: Record<string, string>, maxAttempts = 4): Promise<T | null> {
  const apiKey = getApiKey();
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (res.status === 429 || res.status === 503) {
      if (attempt >= maxAttempts - 1) throw new EnrichmentRetryError(path, res.status);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new EnrichLayerHttpError(path, res.status);
    try {
      return (await res.json()) as T;
    } catch {
      throw new EnrichLayerHttpError(path, res.status, `${path} -> invalid JSON`);
    }
  }
  throw new EnrichmentRetryError(path, 0);
}

// Zero-API fast path for the disposable check, which is rate limited to ~2 calls / 30s live.
// Kept identical across the signup-guard, router, autofill, and KYB snippets.
export const LOCAL_FREE_DOMAINS: Set<string> = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com",
  "yandex.com", "zoho.com", "fastmail.com",
]);
export const LOCAL_DISPOSABLE_DOMAINS: Set<string> = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "throwawaymail.com",
  "maildrop.cc",
]);

// "sub.mailinator.com" matches "mailinator.com".
function inDomainSet(set: Set<string>, domain: string): boolean {
  const labels = domain.split(".");
  for (let i = 0; i < labels.length - 1; i++) if (set.has(labels.slice(i).join("."))) return true;
  return false;
}

const EMAIL_RE = /^[^\s@]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

type Triage = { is_disposable_email: boolean; is_free_email: boolean; checkSkipped?: boolean };
const DISPOSABLE_CACHE_TTL_MS = 24 * 3600 * 1000;
const disposableCache = new Map<string, { triage: Triage; expires: number }>();

async function triageEmail(email: string, domain: string): Promise<Triage | null> {
  if (inDomainSet(LOCAL_DISPOSABLE_DOMAINS, domain)) return { is_disposable_email: true, is_free_email: false };
  if (inDomainSet(LOCAL_FREE_DOMAINS, domain)) return { is_disposable_email: false, is_free_email: true };
  const cached = disposableCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.triage;
  try {
    // 0 credits; one short retry, then fail open so corporate leads still get enriched.
    const triage = await callApi<Triage>("/disposable-email", { email }, 2);
    if (triage) disposableCache.set(domain, { triage, expires: Date.now() + DISPOSABLE_CACHE_TTL_MS });
    return triage;
  } catch (err) {
    if (err instanceof EnrichmentRetryError && err.status === 429) {
      return { is_disposable_email: false, is_free_email: false, checkSkipped: true };
    }
    throw err;
  }
}

const isFundingCondition = (c: Conditions) => c.total_funding_min_usd != null || c.last_round_within_days != null;

// Throws a descriptive error for malformed rules before any API call is made.
export function validateRules(rules: unknown): asserts rules is Rules {
  const r = rules as Partial<Rules> | null;
  if (!r || typeof r !== "object") throw new Error("rules: expected an object");
  if (typeof r.default_segment !== "string" || !r.default_segment) throw new Error("rules.default_segment: expected a non-empty string");
  if (!Array.isArray(r.segments)) throw new Error("rules.segments: expected an array");
  const numeric = ["employees_min", "employees_max", "total_funding_min_usd", "last_round_within_days"] as const;
  r.segments.forEach((seg, i) => {
    if (!seg || typeof seg.id !== "string" || typeof seg.segment !== "string" || !seg.when || typeof seg.when !== "object") {
      throw new Error(`rules.segments[${i}]: expected { id, segment, when }`);
    }
    for (const k of numeric) {
      const v = seg.when[k];
      if (v != null && typeof v !== "number") throw new Error(`rules.segments[${i}].when.${k}: expected a number`);
    }
    for (const k of ["industries_any", "countries_any"] as const) {
      const v = seg.when[k];
      if (v != null && !Array.isArray(v)) throw new Error(`rules.segments[${i}].when.${k}: expected an array`);
    }
  });
  if (!r.owners || typeof r.owners !== "object") throw new Error("rules.owners: expected an object");
  for (const [name, o] of Object.entries(r.owners)) {
    if (o?.mode === "round_robin" ? !Array.isArray(o.list) : o?.mode === "by_country" ? !o.map || typeof o.map !== "object" : true) {
      throw new Error(`rules.owners.${name}: expected { mode: "round_robin", list } or { mode: "by_country", map }`);
    }
  }
}

async function firmographics(domain: string): Promise<Firmo | null> {
  // 3 credits (2 + 1 for enrich_profile="enrich"), charged even when no match — callers must dedupe domains first.
  const hit = await callApi<any>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" });
  const p = hit?.profile;
  if (!hit?.url || !p) return null;
  return {
    name: p.name ?? null,
    url: hit.url,
    headcount: p.company_size_on_linkedin ?? p.company_size?.[0] ?? null,
    industry: p.industry ?? null,
    country: p.hq?.country ?? null,
    totalFundingUsd: null,
    lastRoundDate: null,
    fundingLoaded: false,
    asOf: hit.last_updated?.slice(0, 10) ?? null,
  };
}

async function loadFunding(firmo: Firmo): Promise<void> {
  if (firmo.fundingLoaded || !firmo.url) return;
  // 3 credits with use_cache=if-present (1 base + 1 funding_data + 1 extra; 4 with if-recent).
  const full = await callApi<any>("/company", { url: firmo.url, funding_data: "include", extra: "include", use_cache: "if-present" });
  const rounds: any[] = full?.funding_data ?? [];
  // Prefer the aggregate: individual funding_data[].money_raised values are frequently null.
  const fundedRounds = rounds.filter((r) => typeof r.money_raised === "number");
  firmo.totalFundingUsd =
    typeof full?.extra?.total_funding_amount === "number"
      ? full.extra.total_funding_amount
      : fundedRounds.length
        ? fundedRounds.reduce((sum, r) => sum + r.money_raised, 0)
        : null;
  const dates = rounds
    .map((r) => r.announced_date)
    .filter((d) => d?.year)
    .map((d) => `${d.year}-${String(d.month ?? 1).padStart(2, "0")}-${String(d.day ?? 1).padStart(2, "0")}`)
    .sort();
  firmo.lastRoundDate = dates.at(-1) ?? null;
  firmo.fundingLoaded = true;
}

// Each condition is true / false / null (unknown). A segment matches only when every condition is true.
function nonFundingTests(c: Conditions, f: Firmo): (boolean | null)[] {
  const tests: (boolean | null)[] = [];
  if (c.employees_min != null) tests.push(f.headcount == null ? null : f.headcount >= c.employees_min);
  if (c.employees_max != null) tests.push(f.headcount == null ? null : f.headcount <= c.employees_max);
  if (c.industries_any) tests.push(f.industry == null ? null : c.industries_any.includes(f.industry));
  if (c.countries_any) tests.push(f.country == null ? null : c.countries_any.includes(f.country));
  return tests;
}
function fundingTests(c: Conditions, f: Firmo): (boolean | null)[] {
  const tests: (boolean | null)[] = [];
  if (c.total_funding_min_usd != null)
    tests.push(f.totalFundingUsd == null ? null : f.totalFundingUsd >= c.total_funding_min_usd);
  if (c.last_round_within_days != null) {
    const days = f.lastRoundDate ? (Date.now() - Date.parse(f.lastRoundDate)) / 86_400_000 : null;
    tests.push(days == null ? null : days <= c.last_round_within_days);
  }
  return tests;
}

// Top-down; funding is fetched only for the first rule whose non-funding conditions all pass.
async function matchSegment(rules: Rules, firmo: Firmo, fetchFunding: FetchFunding): Promise<Rules["segments"][number] | undefined> {
  if (fetchFunding === "always") await loadFunding(firmo);
  for (const seg of rules.segments) {
    const base = nonFundingTests(seg.when, firmo);
    if (!base.every((t) => t === true)) continue;
    if (isFundingCondition(seg.when)) {
      if (fetchFunding === "never") continue;
      await loadFunding(firmo);
    }
    const all = [...base, ...fundingTests(seg.when, firmo)];
    if (all.length > 0 && all.every((t) => t === true)) return seg;
  }
  return undefined;
}

const defaultRoundRobinState: Record<string, number> = {};
function pickOwner(rules: Rules, segment: string, country: string | null, rrState: Record<string, number>): string {
  const o = rules.owners[segment];
  if (!o) return "unassigned";
  if (o.mode === "by_country") return o.map[country ?? ""] ?? o.map["*"] ?? "unassigned";
  if (o.list.length === 0) return "unassigned";
  const i = rrState[segment] ?? 0;
  rrState[segment] = i + 1;
  return o.list[i % o.list.length] ?? "unassigned";
}

export type FetchFunding = "never" | "borderline" | "always";
export interface RouteOptions {
  // Per-segment round-robin cursor. Pass a persisted object (e.g. loaded from Redis) so serverless
  // instances rotate fairly; it is mutated in place. Defaults to a module-level map.
  roundRobinState?: Record<string, number>;
  fetchFunding?: FetchFunding; // default "borderline" (lazy)
}

const errorReason = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export async function routeLeads(emails: string[], rules: Rules, opts: RouteOptions = {}): Promise<Routed[]> {
  validateRules(rules);
  const rrState = opts.roundRobinState ?? defaultRoundRobinState;
  const fetchFunding = opts.fetchFunding ?? "borderline";
  const cache = new Map<string, Firmo | null>();
  const out: Routed[] = [];
  let stopReason: string | null = null; // set on HTTP 403 (out of credits): remaining leads are not enriched

  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    const domain = email.split("@")[1] ?? "";
    const enrichmentError = (error: string): Routed => ({
      email,
      segment: rules.default_segment,
      owner: pickOwner(rules, rules.default_segment, null, rrState),
      matchedRule: "enrichment_error",
      company: null,
      status: "enrichment_error",
      error,
    });

    if (!EMAIL_RE.test(email)) {
      out.push({ email, segment: "Rejected", owner: pickOwner(rules, "Rejected", null, rrState), matchedRule: "invalid_email", company: null, status: "routed" });
      continue;
    }
    if (stopReason) {
      out.push(enrichmentError(stopReason));
      continue;
    }

    try {
      const triage = await triageEmail(email, domain);
      if (triage?.is_disposable_email) {
        out.push({ email, segment: "Rejected", owner: pickOwner(rules, "Rejected", null, rrState), matchedRule: "disposable_email", company: null, status: "routed" });
        continue;
      }
      if (triage?.is_free_email) {
        const seg = rules.default_segment;
        out.push({ email, segment: seg, owner: pickOwner(rules, seg, null, rrState), matchedRule: "free_email", company: null, status: "routed" });
        continue;
      }

      // Not cached on error: a later lead on the same domain may retry once the rate limit clears.
      if (!cache.has(domain)) cache.set(domain, await firmographics(domain));
      const firmo = cache.get(domain) ?? null;
      const hit = firmo ? await matchSegment(rules, firmo, fetchFunding) : undefined;
      const segment = hit?.segment ?? rules.default_segment;
      out.push({
        email,
        segment,
        owner: pickOwner(rules, segment, firmo?.country ?? null, rrState),
        matchedRule: hit?.id ?? (firmo ? "default" : "no_match"),
        company: firmo,
        status: "routed",
        ...(triage?.checkSkipped ? { checkSkipped: true } : {}),
      });
    } catch (err) {
      // Bad/revoked keys stop the batch loudly; everything else keeps already-paid rows.
      if (err instanceof ConfigurationError) throw err;
      if (err instanceof EnrichLayerHttpError && err.status === 401) throw err;
      if (err instanceof EnrichLayerHttpError && err.status === 403) stopReason = `out_of_credits: ${err.message}`;
      out.push(enrichmentError(stopReason ?? errorReason(err)));
    }
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rulesPath, ...emails] = process.argv.slice(2);
  if (rulesPath && emails.length) {
    const rules: unknown = JSON.parse(readFileSync(rulesPath, "utf8"));
    validateRules(rules);
    routeLeads(emails, rules)
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(errorReason(err));
        process.exitCode = 1;
      });
  }
}
