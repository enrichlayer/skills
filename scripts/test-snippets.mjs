#!/usr/bin/env node
// Unit tests for the TypeScript snippets under skills/*/snippets (Node >= 22.18 type stripping).
// Run: node --test scripts/test-snippets.mjs
// All HTTP traffic is mocked through globalThis.fetch; no credits are spent.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SNIPPETS = {
  resolveCompany: "skills/company-domain-resolver/snippets/resolve-company.ts",
  signupGuard: "skills/disposable-signup-guard/snippets/signup-guard.ts",
  router: "skills/inbound-lead-router/snippets/router.ts",
  autofill: "skills/onboarding-autofill/snippets/autofill.ts",
  workEmail: "skills/work-email-webhook-handler/snippets/work-email-webhook.ts",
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
    assert.deepEqual(r.candidates, ["https://www.linkedin.com/company/acme-labs"]);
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
    const r = await autofillFromEmail("sarah@acme.example");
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
    assert.equal(body.job.status, "found");
    assert.equal(body.job.email, "sarah@acme.example");
    assert.equal(body.job.creditsFinal, 3);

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
    assert.equal(body.job.status, "not_found");
    assert.equal(body.job.email, null);
    assert.equal(body.job.creditsFinal, 0);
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
    return (await res.json()).job;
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
