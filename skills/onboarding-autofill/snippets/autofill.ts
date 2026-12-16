// Server-side signup autofill using the Enrich Layer v2 API.
// Run on your backend only — never expose the API key to the browser.
// Runs directly on Node 26 `node --strip-types`; importing it has no side effects.
// Industry comes from ONE source (the enriched company lookup) so repeated runs stay consistent.

import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";
const API_KEY = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;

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
  asOf: string;
  checkSkipped?: boolean; // disposable check was rate limited (429) and failed open
  error?: string;
}

export class EnrichLayerError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Zero-API fast path: the live disposable-email endpoint allows only ~2 calls / 30s.
export const LOCAL_FREE_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com",
]);
export const LOCAL_DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc",
]);
type Triage = { is_disposable_email: boolean; is_free_email: boolean; checkSkipped?: boolean };
const disposableCache = new Map<string, Triage>();

async function callApi<T>(path: string, params: Record<string, string>, maxAttempts = 4): Promise<T | null> {
  if (!API_KEY) throw new Error("Set ENRICHLAYER_API_KEY");
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${API_KEY}` } });
    if (res.status === 404) return null;
    if (res.status === 429 && attempt < maxAttempts - 1) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new EnrichLayerError(res.status, `${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  throw new EnrichLayerError(429, `${path} -> rate limited`);
}

async function triageEmail(email: string, domain: string): Promise<Triage | null> {
  if (LOCAL_DISPOSABLE_DOMAINS.has(domain)) return { is_disposable_email: true, is_free_email: false };
  if (LOCAL_FREE_DOMAINS.has(domain)) return { is_disposable_email: false, is_free_email: true };
  const cached = disposableCache.get(domain);
  if (cached) return cached;
  try {
    const triage = await callApi<Triage>("/disposable-email", { email }, 1); // 0 credits
    if (triage) disposableCache.set(domain, triage);
    return triage;
  } catch (err) {
    // Fail open on rate limit so valid corporate signups still autofill.
    if (err instanceof EnrichLayerError && err.status === 429) {
      return { is_disposable_email: false, is_free_email: false, checkSkipped: true };
    }
    throw err;
  }
}

function formatSize(size?: [number | null, number | null] | null): string | null {
  if (!size || size[0] == null) return null;
  return size[1] == null ? `${size[0]}+` : `${size[0]}-${size[1]}`;
}

export async function autofillFromEmail(rawEmail: string): Promise<AutofillResult> {
  const email = rawEmail.trim().toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  const empty = { name: null, title: null, company: null, size: null, industry: null, logo: null, logoIsTemporary: false };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { email, status: "invalid_email", prefill: empty, asOf: today };
  }

  try {
    const domain = email.split("@")[1] ?? ""; // non-empty: the regex above guarantees one "@"

    // 1. Free triage (0 credits): local fast-path + per-domain cache before the API.
    const triage = await triageEmail(email, domain);
    if (triage?.is_disposable_email) return { email, status: "skipped_disposable", prefill: empty, asOf: today };
    if (triage?.is_free_email) return { email, status: "skipped_free", prefill: empty, asOf: today };

    // 2. Person (4 credits on match: 3 + 1 for enrich_profile="enrich"; superficial avoids null-match charges) and
    // 3. Company (3 credits: 2 + 1 for enrich_profile="enrich", charged even on null) in parallel.
    const [person, company] = await Promise.all([
      callApi<any>("/profile/resolve/email", { email, lookup_depth: "superficial", enrich_profile: "enrich" }),
      callApi<any>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" }),
    ]);

    const p = person?.profile ?? null;
    const c = company?.profile ?? null;
    const current = p?.experiences?.find((e: any) => !e.ends_at) ?? null;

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
      const pic = await callApi<{ tmp_profile_pic_url: string }>("/company/profile-picture", {
        company_profile_url: company.url,
      });
      if (pic?.tmp_profile_pic_url) {
        prefill.logo = pic.tmp_profile_pic_url;
        prefill.logoIsTemporary = true;
      }
    }

    const filled = [p, c].filter(Boolean).length;
    const status = filled === 2 ? "enriched" : filled === 1 ? "partial" : "no_match";
    const asOf = (company?.last_updated ?? person?.last_updated ?? today).slice(0, 10);
    return { email, status, prefill, asOf, ...(triage?.checkSkipped ? { checkSkipped: true } : {}) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // 401/403 should halt the caller's batch; surface them unchanged.
    if (err instanceof EnrichLayerError && (err.status === 401 || err.status === 403)) throw err;
    return { email, status: "error", prefill: empty, asOf: today, error: message };
  }
}

// Example: node --strip-types autofill.ts ana@northwind.io
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (arg) autofillFromEmail(arg).then((r) => console.log(JSON.stringify(r, null, 2)));
}
