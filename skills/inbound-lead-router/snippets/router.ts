// Inbound lead router backed by the Enrich Layer v2 API.
// Usage: npx tsx router.ts rules.json lead1@acme.com lead2@beta.io
// Requires Node 18+ and ENRICHLAYER_API_KEY in the environment.

import { readFileSync } from "node:fs";

const API_BASE = "https://enrichlayer.com/api/v2";
const API_KEY = process.env.ENRICHLAYER_API_KEY ?? process.env.ENRICH_LAYER_API_KEY;

type Conditions = {
  employees_min?: number;
  employees_max?: number;
  industries_any?: string[];
  countries_any?: string[];
  total_funding_min_usd?: number;
  last_round_within_days?: number;
};
type Rules = {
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
  asOf: string | null;
};
export type Routed = {
  email: string;
  segment: string;
  owner: string;
  matchedRule: string;
  company: Firmo | null;
  status: "routed" | "enrichment_error";
};

// Raised when 429/503 retries are exhausted, so callers can report an enrichment
// error instead of silently routing the lead as "no_match".
export class EnrichmentRetryError extends Error {
  constructor(readonly path: string, readonly status: number) {
    super(`${path} -> HTTP ${status} after retries`);
    this.name = "EnrichmentRetryError";
  }
}

async function callApi<T>(path: string, params: Record<string, string>): Promise<T | null> {
  if (!API_KEY) throw new Error("Set ENRICHLAYER_API_KEY");
  const url = `${API_BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${API_KEY}` } });
    if (res.status === 404) return null;
    if (res.status === 429 || res.status === 503) {
      if (attempt >= 3) throw new EnrichmentRetryError(path, res.status);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  throw new EnrichmentRetryError(path, 0);
}

const needsFunding = (rules: Rules) =>
  rules.segments.some((s) => s.when.total_funding_min_usd != null || s.when.last_round_within_days != null);

async function firmographics(domain: string, withFunding: boolean): Promise<Firmo | null> {
  // 3 credits (2 + 1 for enrich_profile="enrich"), charged even when no match — callers must dedupe domains first.
  const hit = await callApi<any>("/company/resolve", { company_domain: domain, enrich_profile: "enrich" });
  const p = hit?.profile;
  if (!hit?.url || !p) return null;
  const firmo: Firmo = {
    name: p.name ?? null,
    url: hit.url,
    headcount: p.company_size_on_linkedin ?? p.company_size?.[0] ?? null,
    industry: p.industry ?? null,
    country: p.hq?.country ?? null,
    totalFundingUsd: null,
    lastRoundDate: null,
    asOf: hit.last_updated?.slice(0, 10) ?? null,
  };
  if (withFunding) {
    // 2 credits with use_cache=if-present (1 base + 1 for funding_data); 3 under the
    // if-recent default that new accounts use.
    const full = await callApi<any>("/company", { url: hit.url, funding_data: "include" });
    const rounds: any[] = full?.funding_data ?? [];
    if (rounds.length) {
      firmo.totalFundingUsd = rounds.reduce((sum, r) => sum + (r.money_raised ?? 0), 0);
      const dates = rounds
        .map((r) => r.announced_date)
        .filter((d) => d?.year)
        .map((d) => `${d.year}-${String(d.month ?? 1).padStart(2, "0")}-${String(d.day ?? 1).padStart(2, "0")}`)
        .sort();
      firmo.lastRoundDate = dates.at(-1) ?? null;
    }
  }
  return firmo;
}

// true / false / null (unknown). A segment matches only when every condition is true.
function check(c: Conditions, f: Firmo): boolean {
  const tests: (boolean | null)[] = [];
  if (c.employees_min != null) tests.push(f.headcount == null ? null : f.headcount >= c.employees_min);
  if (c.employees_max != null) tests.push(f.headcount == null ? null : f.headcount <= c.employees_max);
  if (c.industries_any) tests.push(f.industry == null ? null : c.industries_any.includes(f.industry));
  if (c.countries_any) tests.push(f.country == null ? null : c.countries_any.includes(f.country));
  if (c.total_funding_min_usd != null)
    tests.push(f.totalFundingUsd == null ? null : f.totalFundingUsd >= c.total_funding_min_usd);
  if (c.last_round_within_days != null) {
    const days = f.lastRoundDate ? (Date.now() - Date.parse(f.lastRoundDate)) / 86_400_000 : null;
    tests.push(days == null ? null : days <= c.last_round_within_days);
  }
  return tests.length > 0 && tests.every((t) => t === true);
}

const rrCursor: Record<string, number> = {};
function pickOwner(rules: Rules, segment: string, country: string | null): string {
  const o = rules.owners[segment];
  if (!o) return "unassigned";
  if (o.mode === "by_country") return o.map[country ?? ""] ?? o.map["*"] ?? "unassigned";
  if (o.list.length === 0) return "unassigned";
  const i = rrCursor[segment] ?? 0;
  rrCursor[segment] = i + 1;
  return o.list[i % o.list.length];
}

export async function routeLeads(emails: string[], rules: Rules): Promise<Routed[]> {
  const cache = new Map<string, Firmo | null>();
  const withFunding = needsFunding(rules);
  const out: Routed[] = [];

  for (const raw of emails) {
    const email = raw.trim().toLowerCase();
    const domain = email.split("@")[1] ?? "";
    const enrichmentError = (): Routed => ({
      email,
      segment: rules.default_segment,
      owner: pickOwner(rules, rules.default_segment, null),
      matchedRule: "enrichment_error",
      company: null,
      status: "enrichment_error",
    });

    let triage: { is_disposable_email: boolean; is_free_email: boolean } | null;
    try {
      triage = await callApi<{ is_disposable_email: boolean; is_free_email: boolean }>("/disposable-email", { email });
    } catch (err) {
      if (!(err instanceof EnrichmentRetryError)) throw err;
      out.push(enrichmentError());
      continue;
    }

    if (triage?.is_disposable_email) {
      out.push({ email, segment: "Rejected", owner: pickOwner(rules, "Rejected", null), matchedRule: "disposable_email", company: null, status: "routed" });
      continue;
    }
    if (triage?.is_free_email) {
      const seg = rules.default_segment;
      out.push({ email, segment: seg, owner: pickOwner(rules, seg, null), matchedRule: "free_email", company: null, status: "routed" });
      continue;
    }

    if (!cache.has(domain)) {
      try {
        cache.set(domain, await firmographics(domain, withFunding));
      } catch (err) {
        // Not cached: a later lead on the same domain may retry once the rate limit clears.
        if (!(err instanceof EnrichmentRetryError)) throw err;
        out.push(enrichmentError());
        continue;
      }
    }
    const firmo = cache.get(domain) ?? null;
    const hit = firmo ? rules.segments.find((s) => check(s.when, firmo)) : undefined;
    const segment = hit?.segment ?? rules.default_segment;
    out.push({
      email,
      segment,
      owner: pickOwner(rules, segment, firmo?.country ?? null),
      matchedRule: hit?.id ?? (firmo ? "default" : "no_match"),
      company: firmo,
      status: "routed",
    });
  }
  return out;
}

const [rulesPath, ...emails] = process.argv.slice(2);
if (rulesPath && emails.length) {
  const rules = JSON.parse(readFileSync(rulesPath, "utf8")) as Rules;
  routeLeads(emails, rules).then((r) => console.log(JSON.stringify(r, null, 2)));
}
