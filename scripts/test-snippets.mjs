#!/usr/bin/env node
// Unit tests for the TypeScript snippets under skills/*/snippets (Node >= 22.18 type stripping).
// Run: node --test scripts/test-snippets.mjs
// All HTTP traffic is mocked through globalThis.fetch; no credits are spent.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNIPPETS = {
  resolveCompany: "skills/company-domain-resolver/snippets/resolve-company.ts",
  signupGuard: "skills/disposable-signup-guard/snippets/signup-guard.ts",
  router: "skills/inbound-lead-router/snippets/router.ts",
  autofill: "skills/onboarding-autofill/snippets/autofill.ts",
  workEmail: "skills/work-email-webhook-handler/snippets/work-email-webhook.ts",
  kybVerify: "skills/kyb-company-verification/snippets/kyb-verify.ts",
};
const ENV_KEYS = ["ENRICHLAYER_API_KEY", "ENRICH_LAYER_API_KEY", "ENRICHLAYER_WEBHOOK_SECRET"];

// Several snippets capture the API key at module load, so each import gets its own module
// instance (unique query string) with the environment set exactly as requested.
let importCounter = 0;
async function importSnippet(path, env = { ENRICHLAYER_API_KEY: "test-key" }) {
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, env);
  return import(`${pathToFileURL(join(ROOT, path)).href}?instance=${++importCounter}`);
}

const savedFetch = globalThis.fetch;
const savedSetTimeout = globalThis.setTimeout;
const savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
let calls = [];

// routes: (url: URL, call index) => Response. Records every request URL.
function mockFetch(route) {
  calls = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url);
    return route(url, calls.length - 1);
  };
}
const json = (body, status = 200) => Response.json(body, { status });
const status = (code) => new Response(null, { status: code });
const paths = () => calls.map((u) => u.pathname.replace("/api/v2", ""));

beforeEach(() => {
  calls = [];
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.ENRICHLAYER_API_KEY = "test-key";
  // Retry backoffs sleep 1s+; run them immediately in tests.
  globalThis.setTimeout = (fn, _ms, ...args) => savedSetTimeout(fn, 0, ...args);
});
afterEach(() => {
  globalThis.fetch = savedFetch;
  globalThis.setTimeout = savedSetTimeout;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("resolve-company.ts", () => {
  const linear = { url: "https://www.linkedin.com/company/linear", last_updated: "2026-12-01T00:00:00Z", profile: { name: "Linear", website: "https://linear.app", profile_pic_url: "https://cdn.example/linear.png" } };

  test("exact name scores 50 -> needs_confirmation with match", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => json(linear));
    const r = await resolveCompany({ query: "Linear", trigger: "blur" });
    assert.equal(r.status, "needs_confirmation");
    assert.equal(r.match?.score, 50);
    assert.equal(r.match?.profileUrl, linear.url);
    assert.deepEqual(paths(), ["/company/resolve"]);
  });

  test("exact name + email domain scores 100 -> resolved", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => json(linear));
    const r = await resolveCompany({ query: "Linear", trigger: "submit", emailDomain: "linear.app" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.score, 100);
    assert.equal(calls[0].searchParams.get("company_domain"), "linear.app");
  });

  test("low-score hit never returns no_match with a match; falls through to candidates", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch((url) =>
      url.pathname.endsWith("/company/resolve")
        ? json({ url: "https://www.linkedin.com/company/acme-corp", profile: { name: "Acme Corporation", website: "https://acme.example", profile_pic_url: "x" } })
        : json({ results: [{ linkedin_profile_url: "https://www.linkedin.com/company/acme-labs" }] }),
    );
    const r = await resolveCompany({ query: "Acme Labs", trigger: "blur" });
    assert.equal(r.status, "candidates");
    assert.equal(r.match, null);
    assert.deepEqual(r.candidates, ["https://www.linkedin.com/company/acme-corp", "https://www.linkedin.com/company/acme-labs"]);
    assert.deepEqual(r.candidateDetails[0], { profileUrl: "https://www.linkedin.com/company/acme-corp", name: "Acme Corporation", source: "lookup" });
    assert.deepEqual(paths(), ["/company/resolve", "/search/company"]);
  });

  test("low-score hit with no candidates is no_match with match null", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch((url) =>
      url.pathname.endsWith("/company/resolve")
        ? json({ url: "https://www.linkedin.com/company/other", profile: { name: "Other Co", profile_pic_url: "x" } })
        : json({ results: [] }),
    );
    const r = await resolveCompany({ query: "Nomatch Widgets", trigger: "blur" });
    assert.equal(r.status, "no_match");
    assert.equal(r.match, null);
  });

  test("cached hit avoids a duplicate fetch", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => json(linear));
    const first = await resolveCompany({ query: "linear", trigger: "blur" });
    const second = await resolveCompany({ query: "  Linear ", trigger: "submit" });
    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.equal(calls.length, 1);
  });

  test("short queries and non-blur/submit triggers are not_triggered with 0 fetches", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => json(linear));
    assert.equal((await resolveCompany({ query: "Li", trigger: "blur" })).status, "not_triggered");
    assert.equal((await resolveCompany({ query: "Linear", trigger: "keyup" })).status, "not_triggered");
    assert.equal(calls.length, 0);
  });
});

describe("signup-guard.ts", () => {
  test("missing ENRICHLAYER_API_KEY throws ConfigurationError instead of failing open", async () => {
    const mod = await importSnippet(SNIPPETS.signupGuard, {});
    mockFetch(() => json({ is_disposable_email: false, is_free_email: false }));
    await assert.rejects(mod.guardSignup("ana@corp-nokey.example"), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  test("known free and disposable domains use 0 fetches", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => json({}));
    const free = await guardSignup("someone@gmail.com", { policy: "block_disposable_and_free" });
    const disposable = await guardSignup("someone@mailinator.com");
    assert.equal(free.reason, "local_free_domain");
    assert.equal(free.decision, "require_work_email");
    assert.equal(disposable.decision, "block");
    assert.equal(calls.length, 0);
  });

  test("repeat corporate domain hits the in-memory cache (1 fetch total)", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => json({ is_disposable_email: false, is_free_email: false }));
    const a = await guardSignup("ana@cache-corp.example");
    const b = await guardSignup("ben@cache-corp.example");
    assert.equal(a.class, "corporate");
    assert.equal(b.reason, "cached_domain");
    assert.equal(calls.length, 1);
  });

  test("HTTP 429 on /disposable-email fails open", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(429));
    const r = await guardSignup("ana@ratelimited-corp.example");
    assert.equal(r.decision, "allow");
    assert.equal(r.reason, "rate_limited_fail_open");
    assert.equal(calls.length, 1);
  });
});

describe("router.ts", () => {
  const rules = {
    default_segment: "Self-Serve",
    segments: [{ id: "funded", segment: "Enterprise", when: { total_funding_min_usd: 10_000_000 } }],
    owners: { Enterprise: { mode: "round_robin", list: ["ae@acme.example"] } },
  };
  const resolveHit = (domain) => json({ url: `https://www.linkedin.com/company/${domain}`, profile: { name: domain, company_size_on_linkedin: 120, hq: { country: "US" } } });

  test("local free/disposable domains trigger 0 fetches", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(() => json({}));
    const out = await routeLeads(["lead@gmail.com", "lead@mailinator.com"], rules);
    assert.deepEqual(out.map((r) => r.matchedRule), ["free_email", "disposable_email"]);
    assert.equal(calls.length, 0);
  });

  test("HTTP 429 on /disposable-email fails open and routes normally", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return status(429);
      if (url.pathname.endsWith("/company/resolve")) return resolveHit("router-429");
      return json({ extra: { total_funding_amount: 25_000_000 }, funding_data: [] });
    });
    const [r] = await routeLeads(["lead@router-429.example"], rules);
    assert.equal(r.status, "routed");
    assert.equal(r.segment, "Enterprise");
    assert.equal(r.checkSkipped, true);
  });

  test("/company is fetched with funding_data, extra, and use_cache=if-present", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return json({ is_disposable_email: false, is_free_email: false });
      if (url.pathname.endsWith("/company/resolve")) return resolveHit("router-params");
      return json({ funding_data: [] });
    });
    await routeLeads(["lead@router-params.example"], rules);
    const company = calls.find((u) => u.pathname.endsWith("/company"));
    assert.ok(company, "expected a /company call");
    assert.equal(company.searchParams.get("funding_data"), "include");
    assert.equal(company.searchParams.get("extra"), "include");
    assert.equal(company.searchParams.get("use_cache"), "if-present");
  });

  test("totalFundingUsd prefers extra.total_funding_amount, else sums non-null rounds", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return json({ is_disposable_email: false, is_free_email: false });
      const domain = (url.searchParams.get("company_domain") ?? url.searchParams.get("url") ?? "").replace(/^.*\//, "");
      if (url.pathname.endsWith("/company/resolve")) return resolveHit(domain);
      const rounds = [{ money_raised: 4_000_000 }, { money_raised: null }, { money_raised: 3_000_000 }];
      return domain === "with-extra.example"
        ? json({ extra: { total_funding_amount: 50_000_000 }, funding_data: rounds })
        : json({ funding_data: rounds });
    });
    const [withExtra, withoutExtra] = await routeLeads(["a@with-extra.example", "b@no-extra.example"], rules);
    assert.equal(withExtra.company?.totalFundingUsd, 50_000_000);
    assert.equal(withoutExtra.company?.totalFundingUsd, 7_000_000);
  });
});

describe("autofill.ts", () => {
  test("free domain returns skipped_free with 0 fetches", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(() => json({}));
    const r = await autofillFromEmail("ana@gmail.com");
    assert.equal(r.status, "skipped_free");
    assert.equal(calls.length, 0);
  });

  test("HTTP 429 on /disposable-email fails open and completes the prefill", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return status(429);
      if (url.pathname.endsWith("/profile/resolve/email")) {
        return json({ profile: { full_name: "Sarah Example", experiences: [{ title: "VP Sales", company: "Acme", ends_at: null }] } });
      }
      return json({ url: "https://www.linkedin.com/company/acme", profile: { name: "Acme", industry: "Software", company_size: [51, 200], profile_pic_url: "https://cdn.example/acme.png" } });
    });
    const r = await autofillFromEmail("sarah@acme.example", { mailboxVerified: true });
    assert.equal(r.status, "enriched");
    assert.equal(r.checkSkipped, true);
    assert.equal(r.prefill.name, "Sarah Example");
    assert.equal(r.prefill.title, "VP Sales");
    assert.equal(r.prefill.size, "51-200");
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} throws EnrichLayerError`, async () => {
      const mod = await importSnippet(SNIPPETS.autofill);
      mockFetch(() => status(code));
      await assert.rejects(mod.autofillFromEmail(`ana@auth-${code}.example`), (err) => err instanceof mod.EnrichLayerError && err.status === code);
    });
  }
});

describe("work-email-webhook.ts", () => {
  const profileUrl = "https://www.LinkedIn.com/in/example-founder/?utm=x";
  const callbackUrl = "https://hooks.acme.example/work-email";
  const secret = "test-secret";

  async function pendingJob(mod, store) {
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const { job } = await mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret });
    return job;
  }
  const webhook = (url, body) => new Request(url, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

  test("missing ENRICHLAYER_API_KEY throws ConfigurationError", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail, {});
    mockFetch(() => status(202));
    await assert.rejects(mod.requestWorkEmail({ profileUrl, callbackUrl, store: new mod.InMemoryWorkEmailStore() }), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  test("HTTP 202 stores a pending 3-credit hold and dedupes repeat requests", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    assert.equal(job.status, "pending");
    assert.equal(job.creditsHeld, 3);
    assert.equal(job.creditsFinal, null);
    assert.equal(job.profileUrl, "https://www.linkedin.com/in/example-founder");
    assert.equal(calls[0].pathname, "/api/v2/profile/email");
    assert.equal(calls[0].searchParams.get("profile_url"), job.profileUrl);
    const cb = new URL(calls[0].searchParams.get("callback_url"));
    assert.equal(cb.searchParams.get("correlation_id"), job.correlationId);
    assert.ok(mod.verifyCallbackSignature(cb, secret));

    const again = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/example-founder", callbackUrl, store, secret });
    assert.equal(again.deduplicated, true);
    assert.equal(again.job.correlationId, job.correlationId);
    assert.equal(calls.length, 1);
  });

  test("webhook rejects missing or invalid signatures with 401", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    const unsigned = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=${job.correlationId}`, { email: "a@acme.example" }), { store, secret });
    const forged = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=${job.correlationId}&sig=deadbeef`, { email: "a@acme.example" }), { store, secret });
    assert.equal(unsigned.status, 401);
    assert.equal(forged.status, 401);
    assert.equal(store.get(job.profileUrl).status, "pending");
  });

  test("valid webhook with email finalizes found (creditsFinal 3) and duplicate delivery is idempotent", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    const signed = mod.signCallbackUrl(callbackUrl, job.correlationId, secret);
    const res = await mod.handleWorkEmailWebhook(webhook(signed, { email: "sarah@acme.example" }), { store, secret });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "found");
    const stored = store.getByCorrelationId(job.correlationId);
    assert.equal(stored.email, "sarah@acme.example");
    assert.equal(stored.creditsFinal, 3);

    const finalized = store.get(job.profileUrl);
    const dup = await mod.handleWorkEmailWebhook(webhook(signed, { email: null }), { store, secret });
    const dupBody = await dup.json();
    assert.equal(dup.status, 200);
    assert.equal(dupBody.idempotent, true);
    assert.deepEqual(store.get(job.profileUrl), finalized);
  });

  test("empty/null webhook finalizes not_found with creditsFinal 0", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    const signed = mod.signCallbackUrl(callbackUrl, job.correlationId, secret);
    const res = await mod.handleWorkEmailWebhook(webhook(signed, { email: null }), { store, secret });
    const body = await res.json();
    assert.equal(body.status, "not_found");
    const stored = store.getByCorrelationId(job.correlationId);
    assert.equal(stored.email, null);
    assert.equal(stored.creditsFinal, 0);
  });

  test("invalid JSON is 400 and unknown correlation_id is 404", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const bad = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=x`, "{not json"), { store });
    const unknown = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=missing`, { email: "a@acme.example" }), { store });
    assert.equal(bad.status, 400);
    assert.equal(unknown.status, 404);
  });

  test("expireStaleJobs marks stale pending jobs expired", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    assert.deepEqual(mod.expireStaleJobs(60_000, store, job.createdAt + 1_000), []);
    const expired = mod.expireStaleJobs(60_000, store, job.createdAt + 120_000);
    assert.equal(expired.length, 1);
    assert.equal(store.get(job.profileUrl).status, "expired");
  });

  async function finalize(mod, store, job, body) {
    const signed = mod.signCallbackUrl(callbackUrl, job.correlationId, secret);
    const res = await mod.handleWorkEmailWebhook(webhook(signed, body), { store, secret });
    assert.equal(res.status, 200);
    const ack = await res.json();
    assert.equal(ack.correlationId, job.correlationId);
    return store.getByCorrelationId(job.correlationId);
  }

  const canonicalCases = [
    { name: "status email_found with email", body: (p) => ({ email: "alex@acme.example", status: "email_found", profile_url: p }), status: "found", email: "alex@acme.example", credits: 3 },
    { name: "status email_not_found with empty email", body: (p) => ({ email: "", status: "email_not_found", profile_url: p }), status: "not_found", email: null, credits: 0 },
    { name: "status email_not_found wins over a non-empty email", body: () => ({ status: "email_not_found", email: "ignored@acme.example" }), status: "not_found", email: null, credits: 0 },
    { name: "status email_found without email field", body: () => ({ status: "email_found" }), status: "found", email: null, credits: 3 },
  ];
  for (const c of canonicalCases) {
    test(`canonical callback ${c.name} -> ${c.status}, creditsFinal ${c.credits}`, async () => {
      const mod = await importSnippet(SNIPPETS.workEmail);
      const store = new mod.InMemoryWorkEmailStore();
      const job = await pendingJob(mod, store);
      const done = await finalize(mod, store, job, c.body(job.profileUrl));
      assert.equal(done.status, c.status);
      assert.equal(done.email, c.email);
      assert.equal(done.creditsFinal, c.credits);
    });
  }

  test("concurrent requestWorkEmail calls for one profile share a single fetch", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const [a, b] = await Promise.all([
      mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret }),
      mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/example-founder", callbackUrl, store, secret }),
    ]);
    assert.equal(calls.length, 1);
    assert.equal(a.job.correlationId, b.job.correlationId);
    assert.deepEqual([a.deduplicated, b.deduplicated], [false, true]);
  });

  test("equal-length bad HMAC sig is rejected with 401", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const job = await pendingJob(mod, store);
    const res = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=${job.correlationId}&sig=${"0".repeat(64)}`, { email: "a@acme.example" }), { store, secret });
    assert.equal(res.status, 401);
    assert.equal(store.get(job.profileUrl).status, "pending");
  });

  test("late webhook for expired job A does not overwrite replacement job B", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const jobA = await pendingJob(mod, store);
    mod.expireStaleJobs(60_000, store, jobA.createdAt + 120_000);
    const jobB = await pendingJob(mod, store);
    assert.notEqual(jobB.correlationId, jobA.correlationId);

    const lateA = await finalize(mod, store, jobA, { email: "late@acme.example", status: "email_found" });
    assert.equal(lateA.status, "found");
    assert.equal(store.getByCorrelationId(jobA.correlationId).status, "found");
    assert.equal(store.get(jobB.profileUrl).correlationId, jobB.correlationId);
    assert.equal(store.get(jobB.profileUrl).status, "pending");

    const again = await mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret });
    assert.equal(again.deduplicated, true);
    assert.equal(again.job.correlationId, jobB.correlationId);
    assert.equal(calls.length, 1);
  });

  test("unsigned mode rejects profile_url-only lookup without correlation_id", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const { job } = await mod.requestWorkEmail({ profileUrl, callbackUrl, store });
    const forged = await mod.handleWorkEmailWebhook(webhook(callbackUrl, { email: "attacker@evil.example", status: "email_found", profile_url: job.profileUrl }), { store });
    assert.equal(forged.status, 404);
    assert.equal(store.get(job.profileUrl).status, "pending");
    const ok = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=${job.correlationId}`, { email: "alex@acme.example", status: "email_found" }), { store });
    assert.equal(ok.status, 200);
    assert.equal(store.get(job.profileUrl).status, "found");
  });

  for (const code of [400, 404]) {
    test(`HTTP ${code} throws and leaves the store clean`, async () => {
      const mod = await importSnippet(SNIPPETS.workEmail);
      const store = new mod.InMemoryWorkEmailStore();
      mockFetch(() => status(code));
      await assert.rejects(mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret }), (err) => err instanceof mod.WorkEmailRequestError && err.status === code);
      assert.deepEqual(store.list(), []);
      mockFetch(() => json({ email_queue_count: 1 }, 202));
      const retry = await mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret });
      assert.equal(retry.deduplicated, false);
      assert.equal(calls.length, 1);
    });
  }

  test("HTTP 503 retries and then succeeds", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch((_url, i) => (i === 0 ? status(503) : json({ email_queue_count: 1 }, 202)));
    const { job } = await mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret });
    assert.equal(calls.length, 2);
    assert.equal(job.status, "pending");
  });

  test("HTTP 200 immediate email_found stores found with creditsFinal 3", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email: "alex@acme.example", status: "email_found" }));
    const { job } = await mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret });
    assert.equal(job.status, "found");
    assert.equal(job.email, "alex@acme.example");
    assert.equal(job.creditsFinal, 3);
    assert.equal(store.get(job.profileUrl).status, "found");
  });
});

describe("kyb-verify.ts", () => {
  const ACME_URL = "https://www.linkedin.com/company/acme";
  const acmeCompany = { url: ACME_URL, profile: { name: "Acme", website: "https://acme.example", founded_year: 2010, company_type: "PRIVATELY_HELD", hq: { country: "US" } } };
  const notDisposable = { is_disposable_email: false, is_free_email: false };
  const cfo = (endsAt = null) => ({
    url: "https://www.linkedin.com/in/pat-example",
    profile: { full_name: "Pat Example", experiences: [{ company_linkedin_profile_url: ACME_URL, title: "CFO", ends_at: endsAt }] },
  });
  // Routes by endpoint path; each handler receives the request URL.
  const routeBy = (handlers) => (url) => {
    const handler = handlers[url.pathname.replace("/api/v2", "")];
    return handler ? handler(url) : status(404);
  };
  const load = async (env) => {
    const mod = await importSnippet(SNIPPETS.kybVerify, env);
    mod.clearKybCaches();
    return mod;
  };

  for (const [email, flag] of [["user@gmail.com", "free_email"], ["test@mailinator.com", "disposable_email"], ["not-an-email", "invalid_email"]]) {
    test(`${email} -> REJECT_OR_HOLD with ${flag}, 0 credits, 0 fetch calls`, async () => {
      const { verifyBusinessApplicant } = await load();
      mockFetch(() => assert.fail("no API call expected"));
      const r = await verifyBusinessApplicant({ email });
      assert.equal(r.decision, "REJECT_OR_HOLD");
      assert.ok(r.flags.includes(flag));
      assert.equal(r.creditsEstimated, 0);
      assert.equal(calls.length, 0);
    });
  }

  test("missing API key on corporate email throws ConfigurationError", async () => {
    const { verifyBusinessApplicant, ConfigurationError } = await load({});
    mockFetch(() => assert.fail("no API call expected"));
    await assert.rejects(verifyBusinessApplicant({ email: "pat@acme.example" }), ConfigurationError);
  });

  test("happy path: reverse email confirms current CFO -> AUTO_APPROVE, 8 credits", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json(acmeCompany),
      "/company/employees/count": (url) => {
        assert.equal(url.searchParams.get("use_cache"), "if-present");
        assert.equal(url.searchParams.get("coy_name_match"), "exclude");
        return json({ verified_employee_count: 42 });
      },
      "/profile/resolve/email": (url) => {
        assert.equal(url.searchParams.get("lookup_depth"), "superficial");
        assert.equal(url.searchParams.get("enrich_profile"), "enrich");
        return json(cfo(null));
      },
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "AUTO_APPROVE");
    assert.deepEqual(r.flags, []);
    assert.equal(r.creditsEstimated, 8);
    assert.equal(r.company?.verifiedEmployees, 42);
    assert.equal(r.applicant?.verifiedAtCompany, true);
    assert.equal(r.applicant?.title, "CFO");
    assert.equal(r.applicant?.verificationMethod, "reverse_email");
    assert.deepEqual(paths(), ["/disposable-email", "/company/resolve", "/company/employees/count", "/profile/resolve/email"]);
  });

  test("reverse email 404 falls back to person lookup; name-only + year-only ends_at capped at MANUAL_REVIEW -> 7 credits", async () => {
    const { verifyBusinessApplicant } = await load();
    const thisYear = new Date().getUTCFullYear();
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json(acmeCompany),
      "/company/employees/count": () => json({ verified_employee_count: 42 }),
      "/profile/resolve/email": () => status(404),
      "/profile/resolve": (url) => {
        assert.equal(url.searchParams.get("similarity_checks"), "skip");
        assert.equal(url.searchParams.get("enrich_profile"), "enrich");
        return json(cfo({ day: 31, month: 12, year: thisYear }));
      },
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", firstName: "Pat", lastName: "Example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags.sort(), ["applicant_identity_name_only", "year_only_end_date"]);
    assert.equal(r.creditsEstimated, 7);
    assert.equal(r.applicant?.verificationMethod, "person_lookup");
    assert.equal(r.applicant?.verifiedAtCompany, true);
  });

  test("/disposable-email HTTP 429 fails open with a flag and never auto-approves", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routeBy({
      "/disposable-email": () => status(429),
      "/company/resolve": () => json(acmeCompany),
      "/company/employees/count": () => json({ verified_employee_count: 42 }),
      "/profile/resolve/email": () => json(cfo(null)),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.ok(r.flags.includes("disposable_check_rate_limited"));
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.equal(paths().filter((p) => p === "/disposable-email").length, 1);
    assert.equal(r.applicant?.verifiedAtCompany, true);
  });

  test("company not found -> REJECT_OR_HOLD, 3 credits", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json({ url: null }),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("company_not_found"));
    assert.equal(r.creditsEstimated, 3);
  });

  test("0 verified employees + website domain mismatch (impersonation) -> REJECT_OR_HOLD", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json({ ...acmeCompany, profile: { ...acmeCompany.profile, website: "https://globex.example" } }),
      "/company/employees/count": () => json({ verified_employee_count: 0 }),
      "/profile/resolve/email": () => status(404),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("website_domain_mismatch"));
    assert.ok(r.flags.includes("low_or_unverified_headcount"));
  });

  test("24h domain cache skips /disposable-email until clearKybCaches()", async () => {
    const { verifyBusinessApplicant, clearKybCaches } = await load();
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json(acmeCompany),
      "/company/employees/count": () => json({ verified_employee_count: 42 }),
      "/profile/resolve/email": () => json(cfo(null)),
    }));
    const countDisposable = () => paths().filter((p) => p === "/disposable-email").length;
    await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(countDisposable(), 1);
    await verifyBusinessApplicant({ email: "sam@acme.example" });
    assert.equal(countDisposable(), 1);
    clearKybCaches();
    await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(countDisposable(), 2);
  });

  test("minCompanyAgeDays + expectedCountry mismatch -> MANUAL_REVIEW", async () => {
    const { verifyBusinessApplicant } = await load();
    const young = { ...acmeCompany, profile: { ...acmeCompany.profile, founded_year: new Date().getUTCFullYear(), hq: { country: "DE" } } };
    mockFetch(routeBy({
      "/disposable-email": () => json(notDisposable),
      "/company/resolve": () => json(young),
      "/company/employees/count": () => json({ verified_employee_count: 42 }),
      "/profile/resolve/email": () => json(cfo(null)),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" }, { minCompanyAgeDays: 365, expectedCountry: "us" });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.ok(r.flags.includes("recently_founded"));
    assert.ok(r.flags.includes("country_mismatch"));
  });
});

describe("resolve-company.ts — host matching, errors, and logo fallback", () => {
  const msft = (website) => ({ url: "https://www.linkedin.com/company/microsoft", profile: { name: "Microsoft", website } });

  test("domain query: exact website host scores +80 (90 with profile) -> resolved", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch((url) => (url.pathname.endsWith("/company/resolve") ? json({ ...msft("https://microsoft.com"), profile: { ...msft().profile, website: "https://microsoft.com", profile_pic_url: "x" } }) : status(404)));
    const r = await resolveCompany({ query: "microsoft.com", trigger: "submit" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.score, 90);
  });

  test("subdomain website news.microsoft.com matches domain query microsoft.com", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch((url) => (url.pathname.endsWith("/company/resolve") ? json({ url: "https://www.linkedin.com/company/microsoft", profile: { name: "Microsoft", website: "news.microsoft.com", profile_pic_url: "x" } }) : status(404)));
    const r = await resolveCompany({ query: "https://www.microsoft.com/", trigger: "blur" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.domain, "news.microsoft.com");
    assert.equal(r.match?.score, 90);
  });

  test("hostOf handles scheme-less hosts that start with 'http'", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => json({ url: "https://www.linkedin.com/company/httpbin", profile: { name: "httpbin", website: "httpbin.org", profile_pic_url: "x" } }));
    const r = await resolveCompany({ query: "httpbin.org", trigger: "blur" });
    assert.equal(r.match?.domain, "httpbin.org");
    assert.equal(r.status, "resolved");
  });

  test("missing API key throws ConfigurationError with 0 fetches", async () => {
    const mod = await importSnippet(SNIPPETS.resolveCompany, {});
    mockFetch(() => json({}));
    await assert.rejects(mod.resolveCompany({ query: "Linear", trigger: "blur" }), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} is rethrown as ResolveError, not hidden as status error`, async () => {
      const mod = await importSnippet(SNIPPETS.resolveCompany);
      mockFetch(() => status(code));
      await assert.rejects(mod.resolveCompany({ query: `auth${code}.example`, trigger: "blur" }), (err) => err instanceof mod.ResolveError && err.status === code);
    });
  }

  test("transient HTTP 500 returns status error with a reason and is not cached", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => status(500));
    const r = await resolveCompany({ query: "flaky.example", trigger: "blur" });
    assert.equal(r.status, "error");
    assert.match(r.reason ?? "", /HTTP 500/);
    await resolveCompany({ query: "flaky.example", trigger: "blur" });
    assert.equal(calls.length, 2);
  });

  test("free logo fallback failure keeps the paid resolve (logo null)", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch((url) => (url.pathname.endsWith("/company/resolve") ? json({ url: "https://www.linkedin.com/company/acme", profile: { name: "Acme", website: "https://acme.example" } }) : status(500)));
    const r = await resolveCompany({ query: "acme.example", trigger: "blur" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.logo, null);
    assert.equal(r.match?.logoIsTemporary, false);
    assert.deepEqual(paths(), ["/company/resolve", "/company/profile-picture"]);
  });
});

describe("signup-guard.ts — suffix lists, auth errors, and company cache", () => {
  test("sub.mailinator.com is blocked locally even while the API is rate limited", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(429));
    const r = await guardSignup("x@sub.mailinator.com");
    assert.equal(r.class, "disposable");
    assert.equal(r.decision, "block");
    assert.equal(calls.length, 0);
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} on /disposable-email reports reason auth_error`, async () => {
      const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
      mockFetch(() => status(code));
      const r = await guardSignup(`ana@auth-${code}.example`);
      assert.equal(r.class, "unchecked");
      assert.equal(r.reason, "auth_error");
      assert.equal(r.decision, "allow");
    });
  }

  test("HTTP 500 reports check_failed (distinct from auth_error)", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(500));
    const r = await guardSignup("ana@server-error.example");
    assert.equal(r.reason, "check_failed");
  });

  test("failOpen: false blocks on rate limit", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(429));
    const r = await guardSignup("ana@closed.example", { failOpen: false });
    assert.equal(r.decision, "block");
    assert.equal(r.reason, "rate_limited_fail_closed");
  });

  test("custom blocklist matches the domain and its subdomains with 0 fetches", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => json({}));
    const a = await guardSignup("a@rival.example", { extraBlocklist: ["Rival.example"] });
    const b = await guardSignup("b@eu.rival.example", { extraBlocklist: ["rival.example"] });
    assert.equal(a.class, "blocked_custom");
    assert.equal(b.class, "blocked_custom");
    assert.equal(calls.length, 0);
  });

  test("paid /company/resolve is cached per domain: 2 signups = 1 lookup", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch((url) =>
      url.pathname.endsWith("/disposable-email")
        ? json({ is_disposable_email: false, is_free_email: false })
        : json({ url: "https://www.linkedin.com/company/globex", profile: { name: "Globex", company_size: [51, 200] } }),
    );
    const a = await guardSignup("a@globex.example", { enrichCompany: true });
    const b = await guardSignup("b@globex.example", { enrichCompany: true });
    assert.equal(a.company?.name, "Globex");
    assert.deepEqual(b.company, a.company);
    assert.equal(paths().filter((p) => p === "/company/resolve").length, 1);
  });
});

describe("router.ts — lazy funding, validation, partial batches, round-robin", () => {
  const realRules = () => JSON.parse(readFileSync(join(ROOT, "skills/inbound-lead-router/snippets/rules.json"), "utf8"));
  const corp = (headcount) => (url) => {
    if (url.pathname.endsWith("/disposable-email")) return json({ is_disposable_email: false, is_free_email: false });
    if (url.pathname.endsWith("/company/resolve")) return json({ url: "https://www.linkedin.com/company/orbitpay", profile: { name: "OrbitPay", company_size_on_linkedin: headcount, hq: { country: "US" } } });
    return json({ extra: { total_funding_amount: 1_000_000 }, funding_data: [] });
  };

  test("real rules.json: enterprise-headcount short-circuits without the /company funding fetch", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp(1240));
    const [r] = await routeLeads(["li@orbitpay.example"], realRules());
    assert.equal(r.matchedRule, "enterprise-headcount");
    assert.equal(r.owner, "maya@yourco.example");
    assert.deepEqual(paths(), ["/disposable-email", "/company/resolve"]);
    assert.equal(r.company?.fundingLoaded, false);
  });

  test("real rules.json: mid-market headcount matches before any funding rule is reached", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp(120));
    const [r] = await routeLeads(["ops@midco.example"], realRules());
    assert.equal(r.matchedRule, "midmarket-headcount");
    assert.ok(!paths().includes("/company"));
  });

  test("real rules.json: small company reaches midmarket-recent-round and fetches funding once", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp(18));
    const out = await routeLeads(["a@tiny.example", "b@tiny.example"], realRules());
    assert.deepEqual(out.map((r) => r.matchedRule), ["default", "default"]);
    assert.equal(paths().filter((p) => p === "/company").length, 1);
  });

  test("malformed emails are rejected with 0 fetches; malformed rules throw before any call", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(() => json({}));
    const [r] = await routeLeads(["not-an-email"], realRules());
    assert.equal(r.matchedRule, "invalid_email");
    assert.equal(r.segment, "Rejected");
    await assert.rejects(routeLeads(["a@acme.example"], { default_segment: "X", segments: [{ id: "bad", segment: "X", when: { employees_min: "10" } }], owners: {} }), /employees_min/);
    assert.equal(calls.length, 0);
  });

  test("HTTP 403 mid-batch returns already-paid rows plus out_of_credits errors", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return json({ is_disposable_email: false, is_free_email: false });
      if (url.searchParams.get("company_domain") === "first.example") return json({ url: "https://www.linkedin.com/company/first", profile: { name: "First", company_size_on_linkedin: 2000, hq: { country: "US" } } });
      return status(403);
    });
    const out = await routeLeads(["a@first.example", "b@second.example", "c@third.example"], realRules());
    assert.equal(out.length, 3);
    assert.equal(out[0].status, "routed");
    assert.equal(out[0].matchedRule, "enterprise-headcount");
    assert.equal(out[1].status, "enrichment_error");
    assert.match(out[1].error ?? "", /out_of_credits/);
    assert.equal(out[2].status, "enrichment_error");
    assert.equal(paths().filter((p) => p === "/company/resolve").length, 2);
  });

  test("HTTP 401 and missing key are thrown", async () => {
    const mod = await importSnippet(SNIPPETS.router);
    mockFetch(() => status(401));
    await assert.rejects(mod.routeLeads(["a@auth.example"], realRules()), (err) => err instanceof mod.EnrichLayerHttpError && err.status === 401);
    const noKey = await importSnippet(SNIPPETS.router, {});
    await assert.rejects(noKey.routeLeads(["a@nokey.example"], realRules()), noKey.ConfigurationError);
  });

  test("caller-supplied roundRobinState cursor rotates owners across calls", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp(120));
    const roundRobinState = { "Mid-Market": 1 };
    const [a] = await routeLeads(["a@rr.example"], realRules(), { roundRobinState });
    const [b] = await routeLeads(["b@rr.example"], realRules(), { roundRobinState });
    assert.equal(a.owner, "nora@yourco.example");
    assert.equal(b.owner, "lee@yourco.example");
    assert.equal(roundRobinState["Mid-Market"], 3);
  });
});

describe("autofill.ts — allSettled, primary role, configuration", () => {
  const companyHit = { url: "https://www.linkedin.com/company/acme", profile: { name: "Acme", industry: "Software", company_size: [51, 200], profile_pic_url: "x" } };
  const notDisposable = { is_disposable_email: false, is_free_email: false };

  test("company failure after a person hit returns partial with the paid person data", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return json(notDisposable);
      if (url.pathname.endsWith("/profile/resolve/email")) return json({ profile: { full_name: "Sarah Example", experiences: [{ title: "VP Sales", company: "Acme", ends_at: null }] } });
      return status(500);
    });
    const r = await autofillFromEmail("sarah@acme.example", { mailboxVerified: true });
    assert.equal(r.status, "partial");
    assert.equal(r.prefill.name, "Sarah Example");
    assert.equal(r.creditsSpent, 4);
    assert.match(r.error ?? "", /HTTP 500/);
  });

  test("primary role matching company.url beats an unrelated open Advisor role", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch((url) => {
      if (url.pathname.endsWith("/disposable-email")) return json(notDisposable);
      if (url.pathname.endsWith("/profile/resolve/email")) {
        return json({ profile: { full_name: "Sarah Example", experiences: [
          { title: "Advisor", company: "Globex", company_linkedin_profile_url: "https://www.linkedin.com/company/globex", ends_at: null },
          { title: "VP Sales", company: "Acme", company_linkedin_profile_url: "https://uk.linkedin.com/company/acme/", ends_at: null },
        ] } });
      }
      return json(companyHit);
    });
    const r = await autofillFromEmail("sarah@acme.example", { mailboxVerified: true });
    assert.equal(r.prefill.title, "VP Sales");
    assert.equal(r.confidence, "high");
    assert.equal(r.creditsSpent, 7);
  });

  test("without mailbox verification only company fields are fetched", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch((url) => (url.pathname.endsWith("/disposable-email") ? json(notDisposable) : json(companyHit)));
    const r = await autofillFromEmail("sarah@acme.example");
    assert.equal(r.personSkipped, "mailbox_unverified");
    assert.equal(r.prefill.name, null);
    assert.equal(r.prefill.company, "Acme");
    assert.ok(!paths().includes("/profile/resolve/email"));
  });

  test("missing key throws ConfigurationError", async () => {
    const mod = await importSnippet(SNIPPETS.autofill, {});
    mockFetch(() => json({}));
    await assert.rejects(mod.autofillFromEmail("ana@corp-nokey.example"), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });
});

describe("kyb-verify.ts — mailbox control, fallbacks, and error flags", () => {
  const ACME_URL = "https://www.linkedin.com/company/acme";
  const acmeCompany = { url: ACME_URL, profile: { name: "Acme", website: "https://acme.example", founded_year: 2010, hq: { country: "US" } } };
  const cfo = (endsAt = null) => ({ url: "https://www.linkedin.com/in/pat-example", profile: { full_name: "Pat Example", experiences: [{ company_linkedin_profile_url: ACME_URL, title: "CFO", ends_at: endsAt }] } });
  const routes = (overrides = {}) => (url) => {
    const handlers = {
      "/disposable-email": () => json({ is_disposable_email: false, is_free_email: false }),
      "/company/resolve": () => json(acmeCompany),
      "/company/employees/count": () => json({ verified_employee_count: 42 }),
      "/profile/resolve/email": () => json(cfo(null)),
      ...overrides,
    };
    const h = handlers[url.pathname.replace("/api/v2", "")];
    return h ? h(url) : status(404);
  };
  const load = async (env) => {
    const mod = await importSnippet(SNIPPETS.kybVerify, env);
    mod.clearKybCaches();
    return mod;
  };

  test("missing emailOwnershipVerified -> MANUAL_REVIEW [email_ownership_unverified]", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routes());
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["email_ownership_unverified"]);
  });

  test("person_lookup fallback with ends_at null is capped at MANUAL_REVIEW [applicant_identity_name_only]", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routes({ "/profile/resolve/email": () => status(404), "/profile/resolve": () => json(cfo(null)) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", firstName: "Pat", lastName: "Example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["applicant_identity_name_only"]);
    assert.equal(r.applicant?.verificationMethod, "person_lookup");
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} on headcount is rethrown`, async () => {
      const mod = await load();
      mockFetch(routes({ "/company/employees/count": () => status(code) }));
      await assert.rejects(mod.verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }), (err) => err instanceof mod.KybVerificationError && err.status === code);
    });
    test(`HTTP ${code} on reverse email is rethrown`, async () => {
      const mod = await load();
      mockFetch(routes({ "/profile/resolve/email": () => status(code) }));
      await assert.rejects(mod.verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }), (err) => err instanceof mod.KybVerificationError && err.status === code);
    });
  }

  test("HTTP 503 flags headcount_check_error and employment_check_error", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routes({ "/company/employees/count": () => status(503), "/profile/resolve/email": () => status(503) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.ok(r.flags.includes("headcount_check_error"));
    assert.ok(r.flags.includes("employment_check_error"));
  });

  test("subdomain website news.acme.example is accepted for acme.example", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routes({ "/company/resolve": () => json({ ...acmeCompany, profile: { ...acmeCompany.profile, website: "https://news.acme.example/about" } }) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "AUTO_APPROVE");
    assert.ok(!r.flags.includes("website_domain_mismatch"));
  });

  test("future year-only ends_at via reverse email is not auto-approved", async () => {
    const { verifyBusinessApplicant } = await load();
    const year = new Date().getUTCFullYear();
    mockFetch(routes({ "/profile/resolve/email": () => json(cfo({ day: 31, month: 12, year })) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["year_only_end_date"]);
  });

  test("founding age counts from Dec 31; missing founded_year flags unknown_founded_year", async () => {
    const { verifyBusinessApplicant } = await load();
    const lastYear = new Date().getUTCFullYear() - 1;
    mockFetch(routes({ "/company/resolve": () => json({ ...acmeCompany, profile: { ...acmeCompany.profile, founded_year: lastYear } }) }));
    // Founded last year: counted from Jan 1 the age is >= 366 days; from Dec 31 it is <= 365.
    const young = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }, { minCompanyAgeDays: 366 });
    assert.ok(young.flags.includes("recently_founded"));

    mockFetch(routes({ "/company/resolve": () => json({ ...acmeCompany, profile: { ...acmeCompany.profile, founded_year: null } }) }));
    const unknown = await verifyBusinessApplicant({ email: "sam@acme.example", emailOwnershipVerified: true }, { minCompanyAgeDays: 30 });
    assert.equal(unknown.decision, "MANUAL_REVIEW");
    assert.deepEqual(unknown.flags, ["unknown_founded_year"]);
  });

  test("reverse email URL-only hit still bills 4 credits", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(routes({ "/profile/resolve/email": () => json({ url: "https://www.linkedin.com/in/pat-example" }) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.creditsEstimated, 8);
    assert.ok(r.flags.includes("applicant_employment_unverified"));
  });
});

describe("work-email-webhook.ts — canonical URLs, raw-body auth, and PII-free acks", () => {
  const callbackUrl = "https://hooks.acme.example/work-email";
  const secret = "test-secret";
  const webhook = (url, body) => new Request(url, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

  test("5 LinkedIn URL variants dedupe to 1 call", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const variants = [
      "https://www.linkedin.com/in/example-founder",
      "http://linkedin.com/in/Example-Founder/",
      "https://uk.linkedin.com/in/example-founder?trk=public",
      "https://www.LinkedIn.com/in/EXAMPLE-FOUNDER/#about",
      "www.linkedin.com/in/example-founder/",
    ];
    const results = await Promise.all(variants.map((profileUrl) => mod.requestWorkEmail({ profileUrl, callbackUrl, store, secret })));
    assert.equal(calls.length, 1);
    assert.equal(new Set(results.map((r) => r.job.correlationId)).size, 1);
    assert.equal(results[0].job.profileUrl, "https://www.linkedin.com/in/example-founder");
  });

  test("stale valid signature + forged profile_url cannot touch another job", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const { job: victim } = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/victim", callbackUrl, store, secret });
    const stale = mod.signCallbackUrl(callbackUrl, "purged-correlation-id", secret);
    const res = await mod.handleWorkEmailWebhook(webhook(stale, { email: "attacker@evil.example", status: "email_found", profile_url: victim.profileUrl }), { store, secret });
    assert.ok([401, 403, 404].includes(res.status));
    assert.equal(store.get(victim.profileUrl).status, "pending");

    const { job: other } = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/other", callbackUrl, store, secret });
    const signedOther = mod.signCallbackUrl(callbackUrl, other.correlationId, secret);
    const mismatch = await mod.handleWorkEmailWebhook(webhook(signedOther, { email: "attacker@evil.example", profile_url: victim.profileUrl }), { store, secret });
    assert.equal(mismatch.status, 409);
    assert.equal(store.get(victim.profileUrl).status, "pending");
    assert.equal(store.get(other.profileUrl).status, "pending");
  });

  test("malformed JSON with a bad HMAC is rejected as 401 before parsing", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    const res = await mod.handleWorkEmailWebhook(webhook(`${callbackUrl}?correlation_id=x&sig=bad`, "{not json"), { store, secret });
    assert.equal(res.status, 401);
  });

  test("webhook ack omits the raw email; work_email is used when email is empty", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ email_queue_count: 1 }, 202));
    const { job } = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/example-founder", callbackUrl, store, secret });
    const res = await mod.handleWorkEmailWebhook(webhook(mod.signCallbackUrl(callbackUrl, job.correlationId, secret), { email: "", work_email: "alex@acme.example" }), { store, secret });
    const text = await res.text();
    assert.equal(res.status, 200);
    assert.ok(!text.includes("alex@acme.example"));
    assert.deepEqual(JSON.parse(text), { ok: true, idempotent: false, status: "found", correlationId: job.correlationId });
    assert.equal(store.get(job.profileUrl).email, "alex@acme.example");
  });

  test("found with null email is not cached forever: a re-request spends a new lookup", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => json({ status: "email_found" }));
    const first = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/example-founder", callbackUrl, store, secret });
    assert.equal(first.job.status, "found");
    assert.equal(first.job.email, null);
    const again = await mod.requestWorkEmail({ profileUrl: "https://www.linkedin.com/in/example-founder", callbackUrl, store, secret });
    assert.equal(again.deduplicated, false);
    assert.equal(calls.length, 2);
  });
});
