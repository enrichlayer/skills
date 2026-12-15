// Server-side signup autofill using the Enrich Layer v2 API.
// Run on your backend only — never expose the API key to the browser.
// Requires Node 18+ (global fetch).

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
  error?: string;
}

class EnrichLayerError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function callApi<T>(path: string, params: Record<string, string>): Promise<T | null> {
  if (!API_KEY) throw new Error("Set ENRICHLAYER_API_KEY");
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${API_KEY}` } });
    if (res.status === 404) return null;
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new EnrichLayerError(res.status, `${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  throw new EnrichLayerError(429, `${path} -> rate limited`);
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
    // 1. Free triage (0 credits).
    const triage = await callApi<{ is_disposable_email: boolean; is_free_email: boolean }>(
      "/disposable-email",
      { email },
    );
    if (triage?.is_disposable_email) return { email, status: "skipped_disposable", prefill: empty, asOf: today };
    if (triage?.is_free_email) return { email, status: "skipped_free", prefill: empty, asOf: today };

    const domain = email.split("@")[1];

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

    // 4. Logo fallback (0 credits). The returned URL is temporary — copy it to your own storage.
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
    return { email, status, prefill, asOf };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // 401/403 should halt the caller's batch; surface them unchanged.
    if (err instanceof EnrichLayerError && (err.status === 401 || err.status === 403)) throw err;
    return { email, status: "error", prefill: empty, asOf: today, error: message };
  }
}

// Example: npx tsx autofill.ts ana@northwind.io
const arg = process.argv[2];
if (arg) {
  autofillFromEmail(arg).then((r) => console.log(JSON.stringify(r, null, 2)));
}
