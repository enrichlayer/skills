// Server-side signup autofill using the Enrich Layer v2 API.
// Run on your backend only — never expose the API key to the browser.
// Runs directly on Node 26 `node --strip-types`; importing it has no side effects.
// Industry comes from ONE source (the enriched company lookup) so repeated runs stay consistent.
//
// ABUSE GUARDRAIL: a typed email is not proof of identity. Run the person (PII) lookup only after
// the user verified mailbox control (OTP / magic link / OAuth) — pass { mailboxVerified: true }.
// Before verification this returns company fields only. Also rate-limit calls by IP and session,
// and cache results per email so repeated submits never re-pay.

import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";

export interface AutofillResult {
  email: string;
  status: "enriched" | "partial" | "no_match" | "skipped_free" | "skipped_disposable" | "invalid_email" | "error";
  prefill: {
    name: string | null;
    title: string | null;
    company: string | null;
    size: string | null;
    industry: string | null;
    logo: string | null;
    logoIsTemporary: boolean;
  };
  confidence: "high" | "medium" | "low";
  sources: { personLastUpdated: string | null; companyLastUpdated: string | null };
  creditsSpent: number; // estimate: 4 on person hit, 3 per company lookup (charged even on null)
  asOf: string;
  personSkipped?: "mailbox_unverified"; // person lookup withheld until mailbox control is verified
  checkSkipped?: boolean; // disposable check was rate limited (429) and failed open
  error?: string;
}

export interface AutofillOptions {
  mailboxVerified?: boolean; // default false: company fields only, no person PII
}

// Missing credentials are a deployment bug: always thrown, never downgraded to status "error".
export class ConfigurationError extends Error {}

export class EnrichLayerError extends Error {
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

const isFatal = (err: unknown): boolean =>
  err instanceof ConfigurationError || (err instanceof EnrichLayerError && (err.status === 401 || err.status === 403));

// Zero-API fast path: the live disposable-email endpoint allows only ~2 calls / 30s.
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

type Triage = { is_disposable_email: boolean; is_free_email: boolean; checkSkipped?: boolean };
const DISPOSABLE_CACHE_TTL_MS = 24 * 3600 * 1000;
const disposableCache = new Map<string, { triage: Triage; expires: number }>();

async function callApi<T>(path: string, params: Record<string, string>, maxAttempts = 4): Promise<T | null> {
  const apiKey = getApiKey();
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (res.status === 429 && attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new EnrichLayerError(res.status, `${path} -> HTTP ${res.status}`);
    try {
      return (await res.json()) as T;
    } catch {
      throw new EnrichLayerError(res.status, `${path} -> invalid JSON`);
    }
  }
  throw new EnrichLayerError(429, `${path} -> rate limited`);
}

async function triageEmail(email: string, domain: string): Promise<Triage | null> {
  if (inDomainSet(LOCAL_DISPOSABLE_DOMAINS, domain)) return { is_disposable_email: true, is_free_email: false };
  if (inDomainSet(LOCAL_FREE_DOMAINS, domain)) return { is_disposable_email: false, is_free_email: true };
  const cached = disposableCache.get(domain);
  if (cached && cached.expires > Date.now()) return cached.triage;
  try {
    const triage = await callApi<Triage>("/disposable-email", { email }, 1); // 0 credits
    if (triage) disposableCache.set(domain, { triage, expires: Date.now() + DISPOSABLE_CACHE_TTL_MS });
    return triage;
  } catch (err) {
    // Fail open on rate limit so valid corporate signups still autofill.
    if (err instanceof EnrichLayerError && err.status === 429) {
      return { is_disposable_email: false, is_free_email: false, checkSkipped: true };
    }
    throw err;
  }
}

// "https://uk.linkedin.com/company/Acme/?x" -> "linkedin.com/company/acme"
function companyKey(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = url.trim().toLowerCase().match(/linkedin\.com\/company\/([^/?#]+)/);
  return m?.[1] ? `linkedin.com/company/${m[1]}` : null;
}

function formatSize(size?: [number | null, number | null] | null): string | null {
  if (!size || size[0] == null) return null;
  return size[1] == null ? `${size[0]}+` : `${size[0]}-${size[1]}`;
}

export async function autofillFromEmail(rawEmail: string, opts: AutofillOptions = {}): Promise<AutofillResult> {
  const email = rawEmail.trim().toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  const empty = { name: null, title: null, company: null, size: null, industry: null, logo: null, logoIsTemporary: false };
  const base = { confidence: "low" as const, sources: { personLastUpdated: null, companyLastUpdated: null }, creditsSpent: 0, asOf: today };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { email, status: "invalid_email", prefill: empty, ...base };
  }
  getApiKey(); // missing key is a deployment bug: throw before any work

  let creditsSpent = 0;
  try {
    const domain = email.split("@")[1] ?? ""; // non-empty: the regex above guarantees one "@"

    // 1. Free triage (0 credits): local fast-path + 24h per-domain cache before the API.
    const triage = await triageEmail(email, domain);
    if (triage?.is_disposable_email) return { email, status: "skipped_disposable", prefill: empty, ...base };
    if (triage?.is_free_email) return { email, status: "skipped_free", prefill: empty, ...base };

    // 2. Person (4 credits on match: 3 + 1 for enrich_profile="enrich"; superficial avoids null-match charges),
    // only after mailbox verification, and 3. Company (3 credits, charged even on null) in parallel.
    // allSettled: a failure on one side never discards an already-paid hit on the other.
    const [personRes, companyRes] = await Promise.allSettled([
      opts.mailboxVerified === true
        ? callApi<any>("/profile/resolve/email", { email, lookup_depth: "superficial", enrich_profile: "enrich" })
        : Promise.resolve(null),
      callApi<any>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" }),
    ]);
    for (const r of [personRes, companyRes]) if (r.status === "rejected" && isFatal(r.reason)) throw r.reason;
    const person = personRes.status === "fulfilled" ? personRes.value : null;
    const company = companyRes.status === "fulfilled" ? companyRes.value : null;
    if (companyRes.status === "fulfilled") creditsSpent += 3;
    if (person) creditsSpent += 4;
    const errors = [personRes, companyRes]
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

    const p = person?.profile ?? null;
    const c = company?.profile ?? null;
    // Prefer the current role at the resolved company over any other open role (e.g. "Advisor").
    const openRoles: any[] = (p?.experiences ?? []).filter((e: any) => e.ends_at == null);
    const resolvedKey = companyKey(company?.url);
    const current = (resolvedKey ? openRoles.find((e) => companyKey(e.company_linkedin_profile_url) === resolvedKey) : undefined)
      ?? openRoles[0] ?? null;

    const prefill = {
      name: p?.full_name ?? null,
      title: current?.title ?? p?.occupation ?? null,
      company: c?.name ?? current?.company ?? null,
      size: formatSize(c?.company_size),
      industry: c?.industry ?? null,
      logo: c?.profile_pic_url ?? null,
      logoIsTemporary: false,
    };

    // 4. Logo fallback (0 credits). tmp_profile_pic_url (assets.enrichlayer.com) is temporary —
    // download and mirror it to your own storage/CDN before persisting.
    if (!prefill.logo && company?.url) {
      try {
        const pic = await callApi<{ tmp_profile_pic_url: string }>("/company/profile-picture", {
          company_profile_url: company.url,
        });
        if (pic?.tmp_profile_pic_url) {
          prefill.logo = pic.tmp_profile_pic_url;
          prefill.logoIsTemporary = true;
        }
      } catch (err) {
        if (isFatal(err)) throw err;
      }
    }

    const filled = [p, c].filter(Boolean).length;
    const status = errors.length && filled === 0 ? "error" : filled === 2 ? "enriched" : filled === 1 ? "partial" : "no_match";
    const employerMatches = Boolean(current && (
      (resolvedKey && companyKey(current.company_linkedin_profile_url) === resolvedKey)
      || (c?.name && typeof current.company === "string" && current.company.toLowerCase() === String(c.name).toLowerCase())));
    const confidence = filled === 2 && employerMatches ? "high" : filled >= 1 ? "medium" : "low";
    const sources = {
      personLastUpdated: typeof person?.last_updated === "string" ? person.last_updated.slice(0, 10) : null,
      companyLastUpdated: typeof company?.last_updated === "string" ? company.last_updated.slice(0, 10) : null,
    };
    const asOf = sources.companyLastUpdated ?? sources.personLastUpdated ?? today;
    return {
      email, status, prefill, confidence, sources, creditsSpent, asOf,
      ...(opts.mailboxVerified === true ? {} : { personSkipped: "mailbox_unverified" as const }),
      ...(triage?.checkSkipped ? { checkSkipped: true } : {}),
      ...(errors.length ? { error: errors.join("; ") } : {}),
    };
  } catch (err) {
    // Missing key and 401/403 should halt the caller's batch; surface them unchanged.
    if (isFatal(err)) throw err;
    const message = err instanceof Error ? err.message : String(err);
    return { email, status: "error", prefill: empty, ...base, creditsSpent, error: message };
  }
}

// Example: AUTOFILL_MAILBOX_VERIFIED=1 node --strip-types autofill.ts ana@northwind.example
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (arg) {
    autofillFromEmail(arg, { mailboxVerified: process.env.AUTOFILL_MAILBOX_VERIFIED === "1" })
      .then((r) => console.log(JSON.stringify(r, null, 2)))
      .catch((err: unknown) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
      });
  }
}
