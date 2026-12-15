// Signup guard using Enrich Layer's 0-credit disposable-email check.
// Paid enrichment (company lookup) runs only for corporate addresses and only when enabled.
// The live disposable-email endpoint is rate limited to roughly 2 calls / 30s, so known free and
// disposable domains are classified locally and every domain verdict is cached for 24h before any
// API call. HTTP 429 fails open by default so valid corporate signups are never rejected.
// Runs directly on Node 26 `node --strip-types`; importing it has no side effects.
// Requires ENRICHLAYER_API_KEY.

import { pathToFileURL } from "node:url";

const API_BASE = "https://enrichlayer.com/api/v2";
const API_KEY = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;

export type EmailClass = "disposable" | "free" | "corporate" | "invalid" | "blocked_custom" | "unchecked";
export type Decision = "allow" | "block" | "require_work_email" | "flag";
export type Policy = "block_disposable" | "block_disposable_and_free" | "flag_only";

export interface GuardOptions {
  policy?: Policy;
  extraBlocklist?: string[];
  failOpen?: boolean; // what to do when the check itself fails or is rate limited (default: true = allow)
  enrichCompany?: boolean; // paid: 3 credits per call (2 + 1 for enrich_profile="enrich"), charged even when no match
}

export interface GuardResult {
  email: string;
  class: EmailClass;
  decision: Decision;
  signals: string[];
  reason: string | null; // e.g. "local_free_domain", "cached_domain", "rate_limited_fail_open"
  company: { name: string | null; url: string; size: [number | null, number | null] | null } | null;
  checkedAt: string;
}

const DECISIONS: Record<Policy, Record<EmailClass, Decision>> = {
  block_disposable: { disposable: "block", free: "allow", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  block_disposable_and_free: { disposable: "block", free: "require_work_email", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  flag_only: { disposable: "flag", free: "allow", corporate: "allow", invalid: "flag", blocked_custom: "flag", unchecked: "allow" },
};

// Zero-API fast path: common consumer webmail and disposable providers.
export const FREE_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.de", "mail.com",
  "yandex.com", "zoho.com", "fastmail.com",
]);
export const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "temp-mail.org", "tempmail.com",
  "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "throwawaymail.com",
  "maildrop.cc",
]);

const DOMAIN_CACHE_TTL_MS = 24 * 3600 * 1000;
const domainCache = new Map<string, { verdict: { is_disposable_email: boolean; is_free_email: boolean }; expires: number }>();

// Missing credentials are a deployment bug: always thrown, never downgraded to fail-open.
export class ConfigurationError extends Error {}

class RateLimitedError extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`${path} -> HTTP 429`);
    this.path = path;
  }
}

async function callApi<T>(path: string, params: Record<string, string>): Promise<T | null> {
  if (!API_KEY) throw new ConfigurationError("Set ENRICHLAYER_API_KEY");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${API_KEY}` },
    });
    if (res.status === 404) return null;
    if (res.status === 429) {
      // The disposable check (~2 calls / 30s) is not worth waiting on in a signup path.
      if (path === "/disposable-email" || attempt >= 2) throw new RateLimitedError(path);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  return null;
}

export async function guardSignup(rawEmail: string, opts: GuardOptions = {}): Promise<GuardResult> {
  const policy = opts.policy ?? "block_disposable";
  const email = rawEmail.trim().toLowerCase();
  const checkedAt = new Date().toISOString().slice(0, 10);
  const signals: string[] = [];
  const domain = email.split("@")[1] ?? "";
  let reason: string | null = null;
  const finish = (cls: EmailClass, company: GuardResult["company"] = null): GuardResult => {
    let decision = DECISIONS[policy][cls];
    if (cls === "unchecked" && opts.failOpen === false) decision = "block";
    return { email, class: cls, decision, signals, reason, company, checkedAt };
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return finish("invalid");
  if (/^[^@]+\+[^@]*@/.test(email)) signals.push("plus_alias");
  if ((opts.extraBlocklist ?? []).map((d) => d.toLowerCase()).includes(domain)) return finish("blocked_custom");

  let triage: { is_disposable_email: boolean; is_free_email: boolean } | null = null;
  if (DISPOSABLE_DOMAINS.has(domain)) {
    reason = "local_disposable_domain";
    triage = { is_disposable_email: true, is_free_email: false };
  } else if (FREE_DOMAINS.has(domain)) {
    reason = "local_free_domain";
    triage = { is_disposable_email: false, is_free_email: true };
  } else {
    const cached = domainCache.get(domain);
    if (cached && cached.expires > Date.now()) {
      reason = "cached_domain";
      triage = cached.verdict;
    }
  }
  if (!triage) {
    try {
      triage = await callApi("/disposable-email", { email }); // 0 credits, ~2 calls / 30s
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      signals.push("unchecked");
      reason = err instanceof RateLimitedError ? "rate_limited_fail_open" : "check_failed";
      if (err instanceof RateLimitedError && opts.failOpen === false) reason = "rate_limited_fail_closed";
      return finish("unchecked");
    }
    if (!triage) {
      signals.push("unchecked");
      reason = "check_failed";
      return finish("unchecked");
    }
    domainCache.set(domain, { verdict: triage, expires: Date.now() + DOMAIN_CACHE_TTL_MS });
  }
  if (triage.is_disposable_email) return finish("disposable");
  if (triage.is_free_email) return finish("free");

  // Corporate: optionally enrich (paid). Dedupe domains upstream when processing batches.
  if (opts.enrichCompany) {
    try {
      const hit = await callApi<any>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" });
      if (hit?.url) {
        return finish("corporate", { name: hit.profile?.name ?? null, url: hit.url, size: hit.profile?.company_size ?? null });
      }
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      signals.push("enrichment_failed");
    }
  }
  return finish("corporate");
}

// Example Express-style middleware:
// app.post("/signup", async (req, res, next) => {
//   const r = await guardSignup(req.body.email, { policy: "block_disposable" });
//   if (r.decision === "block") return res.status(422).json({ error: "Please use a permanent email address." });
//   if (r.decision === "require_work_email") return res.status(422).json({ error: "Please sign up with your work email." });
//   req.signupGuard = r;
//   next();
// });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (arg) guardSignup(arg).then((r) => console.log(JSON.stringify(r, null, 2)));
}
