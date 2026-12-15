// Signup guard using Enrich Layer's 0-credit disposable-email check.
// Paid enrichment (company lookup) runs only for corporate addresses and only when enabled.
// Requires Node 18+ and ENRICHLAYER_API_KEY.

const API_BASE = "https://enrichlayer.com/api/v2";
const API_KEY = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;

export type EmailClass = "disposable" | "free" | "corporate" | "invalid" | "blocked_custom" | "unchecked";
export type Decision = "allow" | "block" | "require_work_email" | "flag";
export type Policy = "block_disposable" | "block_disposable_and_free" | "flag_only";

export interface GuardOptions {
  policy?: Policy;
  extraBlocklist?: string[];
  failOpen?: boolean; // what to do when the check itself fails (default: allow)
  enrichCompany?: boolean; // paid: 3 credits per call (2 + 1 for enrich_profile="enrich"), charged even when no match
}

export interface GuardResult {
  email: string;
  class: EmailClass;
  decision: Decision;
  signals: string[];
  company: { name: string | null; url: string; size: [number | null, number | null] | null } | null;
  checkedAt: string;
}

const DECISIONS: Record<Policy, Record<EmailClass, Decision>> = {
  block_disposable: { disposable: "block", free: "allow", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  block_disposable_and_free: { disposable: "block", free: "require_work_email", corporate: "allow", invalid: "block", blocked_custom: "block", unchecked: "allow" },
  flag_only: { disposable: "flag", free: "allow", corporate: "allow", invalid: "flag", blocked_custom: "flag", unchecked: "allow" },
};

async function callApi<T>(path: string, params: Record<string, string>): Promise<T | null> {
  if (!API_KEY) throw new Error("Set ENRICHLAYER_API_KEY");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API_BASE}${path}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${API_KEY}` },
    });
    if (res.status === 404) return null;
    if (res.status === 429 && attempt < 2) {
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
  const finish = (cls: EmailClass, company: GuardResult["company"] = null): GuardResult => {
    let decision = DECISIONS[policy][cls];
    if (cls === "unchecked" && opts.failOpen === false) decision = "block";
    return { email, class: cls, decision, signals, company, checkedAt };
  };

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return finish("invalid");
  if (/^[^@]+\+[^@]*@/.test(email)) signals.push("plus_alias");
  if ((opts.extraBlocklist ?? []).map((d) => d.toLowerCase()).includes(domain)) return finish("blocked_custom");

  let triage: { is_disposable_email: boolean; is_free_email: boolean } | null;
  try {
    triage = await callApi("/disposable-email", { email }); // 0 credits
  } catch {
    signals.push("unchecked");
    return finish("unchecked");
  }
  if (!triage) {
    signals.push("unchecked");
    return finish("unchecked");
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
    } catch {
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

const arg = process.argv[2];
if (arg) guardSignup(arg).then((r) => console.log(JSON.stringify(r, null, 2)));
