#!/usr/bin/env node
// Unit tests for the TypeScript snippets under skills/*/snippets (Node >= 22.18 type stripping).
// Run: node --test scripts/test-snippets.mjs
// All HTTP traffic is mocked through globalThis.fetch with Enrich Layer v3 REST responses; no credits are spent.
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
const ENV_KEYS = ["ENRICHLAYER_API_KEY", "ENRICH_LAYER_API_KEY"];
const API_ORIGIN = "https://api.enrichlayer.com";

// Each import gets its own module instance (unique query string), so module-level caches never
// leak between tests, with the environment set exactly as requested.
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
let badCalls = [];

// route: (url: URL, call index) => Response. Records every request URL and checks that it targets
// the v3 API with Bearer auth (checked again in afterEach, so a swallowed error still fails the test).
function mockFetch(route) {
  calls = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push(url);
    const auth = init?.headers?.Authorization;
    if (url.origin !== API_ORIGIN || !url.pathname.startsWith("/v3/") || !/^Bearer \S+$/.test(auth ?? "")) {
      badCalls.push(`${url.href} (auth: ${auth})`);
    }
    return route(url, calls.length - 1);
  };
}
let requestCounter = 0;
// A v3 answer: JSON body plus the credit-cost and request-id headers.
const v3 = (body, cost = 0, code = 200) =>
  new Response(JSON.stringify(body), {
    status: code,
    headers: { "Content-Type": "application/json", "X-EnrichLayer-Credit-Cost": String(cost), "X-Request-Id": `req-${++requestCounter}` },
  });
const ERROR_NAMES = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 429: "Too Many Requests", 500: "Internal Server Error", 503: "Service Unavailable" };
const status = (code) => v3({ code, name: ERROR_NAMES[code] ?? "Error", description: `HTTP ${code}` }, 0, code);
const conflict = (age) => v3({ code: 409, name: "Conflict", description: "A fresh profile could not be fetched.", cachedProfileAgeSeconds: age }, 0, 409);
const paths = () => calls.map((u) => u.pathname);
const count = (p) => paths().filter((x) => x === p).length;
// Routes by endpoint path; unknown paths answer 404.
const routeBy = (handlers) => (url) => {
  const handler = handlers[url.pathname];
  return handler ? handler(url) : status(404);
};

// ---- Realistic v3 fixtures ----
const logoHit = ({ name, domain, url, country = "US", employeeCount = 120, logo = `https://logos.enrichlayer.com/${domain}.png` }) => ({
  companyName: name,
  logoUrl: logo,
  domain: { resolved: domain, original: `www.${domain}` },
  industry: "Software Development",
  employeeCount,
  location: { city: "San Francisco", state: "California", country },
  linkedinUrl: url,
});
const companyProfile = ({
  name, website, employeeCount = 120, range = [51, 200], country = "US", industry = "Software Development",
  foundedYear = 2015, companyType = "Privately Held", funding, updatedAt = "2026-12-01T08:00:00Z", image = "https://media.licdn.example/acme-logo.png",
}) => ({
  name,
  websiteUrl: website,
  foundedYear,
  companyType,
  industries: [{ id: 4, value: industry, primary: true }, { id: 6, value: "Technology, Information and Internet", primary: false }],
  location: { country, countryFullName: country === "US" ? "United States" : country === "DE" ? "Germany" : country, city: "San Francisco", type: "hq" },
  ...(range || employeeCount != null ? { companySize: { ...(range ? { range } : {}), ...(employeeCount != null ? { employeeCount } : {}) } } : {}),
  ...(image ? { profileImageUrl: { linkedin: image } } : {}),
  ...(funding ? { funding } : {}),
  meta: { updatedAt },
});
const personProfile = ({ fullName, slug, jobTitle, experience = [], emails, currentCompanies, updatedAt = "2026-11-28T10:00:00Z" }) => {
  const [firstName, ...rest] = fullName.split(" ");
  return {
    slug: { linkedin: slug },
    firstName,
    lastName: rest.join(" "),
    fullName,
    jobTitle,
    ...(currentCompanies ? { currentCompanies } : {}),
    experience,
    ...(emails ? { contactInformation: { emails } } : {}),
    meta: { updatedAt },
  };
};
const role = (companyName, companyUrl, title, startDate = "2021-03", endDate) => ({
  startDate,
  ...(endDate ? { endDate } : {}),
  company: { name: companyName, url: companyUrl },
  title,
  seniority: "Director",
  isDecisionMaker: true,
});
const validation = ({ email, emailStatus = "valid", isDisposable = false, isConsumer = false, isDomainCatchall = false, company }) => ({
  email,
  emailStatus,
  validatedAt: "2026-12-15T09:00:00",
  isDisposable,
  isConsumer,
  isDomainCatchall,
  ...(company ? { company } : {}),
});

beforeEach(() => {
  calls = [];
  badCalls = [];
  for (const k of ENV_KEYS) delete process.env[k];
  process.env.ENRICHLAYER_API_KEY = "test-key";
  // Retry backoffs sleep 1s+; run them immediately in tests.
  globalThis.setTimeout = (fn, _ms, ...args) => savedSetTimeout(fn, 0, ...args);
});
afterEach(() => {
  const bad = badCalls;
  globalThis.fetch = savedFetch;
  globalThis.setTimeout = savedSetTimeout;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  assert.deepEqual(bad, [], "every request must go to https://api.enrichlayer.com/v3/... with Bearer auth");
});

// =====================================================================================
describe("resolve-company.ts", () => {
  const LINEAR = "https://www.linkedin.com/company/linear";
  const linear = logoHit({ name: "Linear", domain: "linear.app", url: LINEAR });

  test("name query uses /v3/company/search; exact name scores 50 -> needs_confirmation", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([linear]) }));
    const r = await resolveCompany({ query: "Linear", trigger: "blur" });
    assert.equal(r.status, "needs_confirmation");
    assert.equal(r.match?.score, 50);
    assert.equal(r.match?.profileUrl, LINEAR);
    assert.equal(r.match?.domain, "linear.app");
    assert.equal(r.match?.verified, false);
    assert.equal(r.creditsSpent, 0);
    assert.deepEqual(paths(), ["/v3/company/search"]);
    assert.equal(calls[0].searchParams.get("q"), "linear");
  });

  test("exact name + matching email domain scores 100 -> resolved", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([linear]) }));
    const r = await resolveCompany({ query: "Linear", trigger: "submit", emailDomain: "linear.app" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.score, 100);
    assert.equal(r.match?.logo, linear.logoUrl);
  });

  test("country adds 10 when it equals location.country", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([linear]) }));
    const r = await resolveCompany({ query: "Linear", trigger: "blur", country: "us" });
    assert.equal(r.match?.score, 60);
  });

  test("low-score name matches never return a match: candidates ordered by score", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    const corp = logoHit({ name: "Acme Corporation", domain: "acme.example", url: "https://www.linkedin.com/company/acme-corp", country: "DE" });
    const labs = logoHit({ name: "Acme Labs Inc", domain: "acmelabs.example", url: "https://www.linkedin.com/company/acme-labs" });
    mockFetch(routeBy({ "/v3/company/search": () => v3([corp, labs]) }));
    const r = await resolveCompany({ query: "Acme Labs", trigger: "blur", country: "US" });
    assert.equal(r.status, "candidates");
    assert.equal(r.match, null);
    assert.deepEqual(r.candidates, ["https://www.linkedin.com/company/acme-labs", "https://www.linkedin.com/company/acme-corp"]);
    assert.deepEqual(r.candidateDetails[0], {
      profileUrl: "https://www.linkedin.com/company/acme-labs", name: "Acme Labs Inc", domain: "acmelabs.example",
      country: "US", employeeCount: 120, score: 20, source: "search",
    });
  });

  test("allowSearchFallback=false turns low scores into no_match", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([logoHit({ name: "Other Co", domain: "other.example", url: "https://www.linkedin.com/company/other" })]) }));
    const r = await resolveCompany({ query: "Nomatch Widgets", trigger: "blur", allowSearchFallback: false });
    assert.equal(r.status, "no_match");
    assert.equal(r.match, null);
    assert.deepEqual(r.candidates, []);
  });

  test("empty name search falls back to /v3/company/logo once; nothing -> no_match", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([]), "/v3/company/logo": () => v3([]) }));
    const r = await resolveCompany({ query: "Zentrix Widgets", trigger: "submit" });
    assert.equal(r.status, "no_match");
    assert.equal(r.match, null);
    assert.deepEqual(paths(), ["/v3/company/search", "/v3/company/logo"]);
    assert.equal(calls[1].searchParams.get("q"), "zentrix widgets");
  });

  test("logo fallback hits are scored with source logo_search", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([]), "/v3/company/logo": () => v3([linear]) }));
    const r = await resolveCompany({ query: "Linear", trigger: "submit", emailDomain: "linear.app" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.score, 100);
  });

  test("domain query: /v3/company/logo match on domain.resolved scores 90 -> resolved", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([linear]) }));
    const r = await resolveCompany({ query: "https://www.Linear.app/pricing", trigger: "submit" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.score, 90);
    assert.deepEqual(paths(), ["/v3/company/logo"]);
    assert.equal(calls[0].searchParams.get("q"), "linear.app");
  });

  test("domain query keeps subdomain hosts and drops look-alike hosts", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([
        logoHit({ name: "Not Microsoft", domain: "notmicrosoft.com", url: "https://www.linkedin.com/company/notmicrosoft" }),
        logoHit({ name: "Microsoft Evil", domain: "microsoft.com.evil.example", url: "https://www.linkedin.com/company/evil" }),
        logoHit({ name: "Microsoft News", domain: "news.microsoft.com", url: "https://www.linkedin.com/company/microsoft" }),
      ]),
    }));
    const r = await resolveCompany({ query: "microsoft.com", trigger: "submit" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.profileUrl, "https://www.linkedin.com/company/microsoft");
    assert.deepEqual(r.candidates, []);
  });

  test("domain query with no domain match is no_match (never a look-alike company)", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([logoHit({ name: "Other", domain: "other.example", url: "https://www.linkedin.com/company/other" })]) }));
    const r = await resolveCompany({ query: "acme.example", trigger: "submit" });
    assert.equal(r.status, "no_match");
    assert.equal(r.match, null);
  });

  test("submit returns alternatives and flags a tie; blur returns only the best match", async () => {
    const twin = logoHit({ name: "Linear Orbit", domain: "linear.app", url: "https://www.linkedin.com/company/linear-orbit" });
    const mod = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([linear, twin]) }));
    const submit = await mod.resolveCompany({ query: "linear.app", trigger: "submit" });
    assert.equal(submit.tied, true);
    assert.deepEqual(submit.candidates, ["https://www.linkedin.com/company/linear-orbit"]);
    const blur = await mod.resolveCompany({ query: "linear.app", trigger: "blur" });
    assert.equal(blur.cached, true);
    assert.deepEqual(blur.candidates, []);
    assert.equal(blur.match?.profileUrl, LINEAR);
  });

  test("a match without logoUrl returns logo null instead of failing", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([{ ...linear, logoUrl: null }]) }));
    const r = await resolveCompany({ query: "linear.app", trigger: "blur" });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.logo, null);
  });

  test("cached hit avoids a duplicate fetch and reports 0 credits", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/search": () => v3([linear]) }));
    const first = await resolveCompany({ query: "linear", trigger: "blur" });
    const second = await resolveCompany({ query: "  Linear ", trigger: "submit" });
    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.equal(second.creditsSpent, 0);
    assert.equal(calls.length, 1);
  });

  test("short queries and non-blur/submit triggers are not_triggered with 0 fetches", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => v3([linear]));
    assert.equal((await resolveCompany({ query: "Li", trigger: "blur" })).status, "not_triggered");
    assert.equal((await resolveCompany({ query: "Linear", trigger: "keyup" })).status, "not_triggered");
    assert.equal(calls.length, 0);
  });

  test("verify: GET /v3/company with url + maxAgeSeconds, website host confirmed, credit header summed", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([{ ...linear, logoUrl: null }]),
      "/v3/company": () => v3(companyProfile({ name: "Linear", website: "https://linear.app", updatedAt: "2026-12-02T07:00:00Z" }), 1),
    }));
    const r = await resolveCompany({ query: "linear.app", trigger: "submit", verify: true });
    assert.equal(r.status, "resolved");
    assert.equal(r.match?.verified, true);
    assert.equal(r.match?.logo, "https://media.licdn.example/acme-logo.png");
    assert.equal(r.asOf, "2026-12-02");
    assert.equal(r.creditsSpent, 1);
    const company = calls.find((u) => u.pathname === "/v3/company");
    assert.equal(company.searchParams.get("url"), LINEAR);
    assert.equal(company.searchParams.get("maxAgeSeconds"), "2592000");
    assert.equal(company.searchParams.get("funding"), null);
  });

  test("verify: website host mismatch downgrades to needs_confirmation", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([linear]),
      "/v3/company": () => v3(companyProfile({ name: "Linear", website: "https://other.example" }), 1),
    }));
    const r = await resolveCompany({ query: "linear.app", trigger: "submit", verify: true });
    assert.equal(r.status, "needs_confirmation");
    assert.equal(r.match?.verified, false);
    assert.equal(r.creditsSpent, 1);
  });

  test("verify: 404 is free and downgrades to needs_confirmation", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([linear]) }));
    const r = await resolveCompany({ query: "linear.app", trigger: "submit", verify: true });
    assert.equal(r.status, "needs_confirmation");
    assert.equal(r.creditsSpent, 0);
  });

  test("missing API key throws ConfigurationError with 0 fetches", async () => {
    const mod = await importSnippet(SNIPPETS.resolveCompany, {});
    mockFetch(() => v3([linear]));
    await assert.rejects(mod.resolveCompany({ query: "Linear", trigger: "blur" }), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} is rethrown as ResolveError, not hidden as status error`, async () => {
      const mod = await importSnippet(SNIPPETS.resolveCompany);
      mockFetch(() => status(code));
      await assert.rejects(mod.resolveCompany({ query: "Linear", trigger: "blur" }), (err) => err instanceof mod.ResolveError && err.status === code);
    });
  }

  test("transient HTTP 500 is retried once, returns status error with a reason, and is not cached", async () => {
    const { resolveCompany } = await importSnippet(SNIPPETS.resolveCompany);
    mockFetch(() => status(500));
    const r = await resolveCompany({ query: "Linear", trigger: "blur" });
    assert.equal(r.status, "error");
    assert.match(r.reason ?? "", /500/);
    assert.equal(calls.length, 2);
    mockFetch(routeBy({ "/v3/company/search": () => v3([linear]) }));
    const again = await resolveCompany({ query: "Linear", trigger: "blur" });
    assert.equal(again.status, "needs_confirmation");
    assert.equal(calls.length, 1);
  });
});

// =====================================================================================
describe("signup-guard.ts", () => {
  const corporate = (email, extra = {}) => validation({ email, company: { name: "Cache Corp", industry: "Software Development", size: [11, 50] }, ...extra });

  test("missing ENRICHLAYER_API_KEY throws ConfigurationError instead of failing open", async () => {
    const mod = await importSnippet(SNIPPETS.signupGuard, {});
    mockFetch(() => v3(validation({ email: "x" })));
    await assert.rejects(mod.guardSignup("ana@corp-nokey.example"), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  test("known free and disposable domains use 0 fetches and 0 credits", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => v3({}));
    const free = await guardSignup("someone@gmail.com", { policy: "block_disposable_and_free" });
    const disposable = await guardSignup("someone@mailinator.com");
    assert.equal(free.reason, "local_free_domain");
    assert.equal(free.source, "local_list");
    assert.equal(free.decision, "require_work_email");
    assert.equal(disposable.decision, "block");
    assert.equal(free.creditsSpent + disposable.creditsSpent, 0);
    assert.equal(calls.length, 0);
  });

  test("unknown domain -> /v3/email/validate (1 credit from the header); repeat domain is cached (0 credits)", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(routeBy({ "/v3/email/validate": (url) => v3(corporate(url.searchParams.get("email")), 1) }));
    const a = await guardSignup("Ana@Cache-Corp.example");
    const b = await guardSignup("ben@cache-corp.example");
    assert.equal(a.class, "corporate");
    assert.equal(a.source, "enrichlayer_contact_validate");
    assert.equal(a.emailStatus, "valid");
    assert.equal(a.creditsSpent, 1);
    assert.deepEqual(a.company, { name: "Cache Corp", url: null, size: [11, 50], industry: "Software Development", source: "enrichlayer_contact_validate", updatedAt: null });
    assert.equal(calls[0].searchParams.get("email"), "ana@cache-corp.example");
    assert.equal(b.class, "corporate");
    assert.equal(b.reason, "cached_domain");
    assert.equal(b.emailStatus, null);
    assert.equal(b.creditsSpent, 0);
    assert.equal(b.company?.name, "Cache Corp");
    assert.equal(calls.length, 1);
  });

  test("checkEachAddress validates every address on an unknown domain", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(routeBy({ "/v3/email/validate": (url) => v3(corporate(url.searchParams.get("email")), 1) }));
    await guardSignup("ana@each.example", { checkEachAddress: true });
    const b = await guardSignup("ben@each.example", { checkEachAddress: true });
    assert.equal(b.emailStatus, "valid");
    assert.equal(count("/v3/email/validate"), 2);
  });

  test("isDisposable -> disposable/block; isConsumer -> free", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch((url) => {
      const email = url.searchParams.get("email");
      return v3(validation({ email, isDisposable: email.endsWith("@burner.example"), isConsumer: email.endsWith("@webmail.example") }), 1);
    });
    assert.equal((await guardSignup("x@burner.example")).decision, "block");
    const free = await guardSignup("y@webmail.example", { policy: "block_disposable_and_free" });
    assert.equal(free.class, "free");
    assert.equal(free.decision, "require_work_email");
  });

  test("emailStatus invalid blocks that address only; catchall adds a signal", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => v3(validation({ email: "nobody@acme.example", emailStatus: "invalid", isDomainCatchall: false }), 1));
    const bad = await guardSignup("nobody@acme.example");
    assert.equal(bad.class, "invalid");
    assert.equal(bad.decision, "block");
    const next = await guardSignup("ana@acme.example");
    assert.equal(next.class, "corporate");
    assert.equal(next.reason, "cached_domain");

    mockFetch(() => v3(validation({ email: "a@catchall.example", emailStatus: "catchall", isDomainCatchall: true }), 1));
    const ca = await guardSignup("a@catchall.example");
    assert.equal(ca.class, "corporate");
    assert.ok(ca.signals.includes("catchall"));
  });

  test("missing isDisposable/isConsumer -> unchecked with reason no_verdict", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => v3({ email: "a@noverdict.example", emailStatus: "valid" }, 1));
    const r = await guardSignup("a@noverdict.example");
    assert.equal(r.class, "unchecked");
    assert.equal(r.reason, "no_verdict");
    assert.equal(r.decision, "allow");
  });

  test("HTTP 429 on /v3/email/validate fails open at once; failOpen: false blocks", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(429));
    const r = await guardSignup("ana@ratelimited-corp.example");
    assert.equal(r.decision, "allow");
    assert.equal(r.reason, "rate_limited_fail_open");
    assert.equal(r.creditsSpent, 0);
    assert.equal(calls.length, 1);
    const closed = await guardSignup("ana@ratelimited-corp.example", { failOpen: false });
    assert.equal(closed.decision, "block");
    assert.equal(closed.reason, "rate_limited_fail_closed");
  });

  test("HTTP 401 reports auth_error, 403 no_credits, 500 (after one retry) check_failed", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(401));
    assert.equal((await guardSignup("ana@auth-401.example")).reason, "auth_error");
    mockFetch(() => status(403));
    assert.equal((await guardSignup("ana@auth-403.example")).reason, "no_credits");
    mockFetch(() => status(500));
    const r = await guardSignup("ana@server-error.example");
    assert.equal(r.reason, "check_failed");
    assert.equal(r.class, "unchecked");
    assert.equal(calls.length, 2);
  });

  test("HTTP 400 marks the address invalid with reason bad_request", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(400));
    const r = await guardSignup("ana@bad-request.example");
    assert.equal(r.class, "invalid");
    assert.equal(r.reason, "bad_request");
  });

  test("sub.mailinator.com is blocked locally even while the API is rate limited", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => status(429));
    const r = await guardSignup("x@sub.mailinator.com");
    assert.equal(r.class, "disposable");
    assert.equal(calls.length, 0);
  });

  test("custom blocklist matches the domain and its subdomains with 0 fetches", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(() => v3({}));
    const a = await guardSignup("a@rival.example", { extraBlocklist: ["Rival.example"] });
    const b = await guardSignup("b@eu.rival.example", { extraBlocklist: ["rival.example"] });
    assert.equal(a.class, "blocked_custom");
    assert.equal(b.decision, "block");
    assert.equal(calls.length, 0);
  });

  test("paid company enrichment: logo search -> /v3/company, cached per domain (2 signups = 1 profile)", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    const ACME = "https://www.linkedin.com/company/acme";
    mockFetch(routeBy({
      "/v3/email/validate": (url) => v3(validation({ email: url.searchParams.get("email") }), 1),
      "/v3/company/logo": () => v3([logoHit({ name: "Acme", domain: "acme.example", url: ACME })]),
      "/v3/company": () => v3(companyProfile({ name: "Acme", website: "https://acme.example", range: [201, 500] }), 1),
    }));
    const a = await guardSignup("ana@acme.example", { paidEnrichment: "company" });
    const b = await guardSignup("ben@acme.example", { enrichCompany: true });
    assert.deepEqual(a.company, { name: "Acme", url: ACME, size: [201, 500], industry: "Software Development", source: "company_profile", updatedAt: "2026-12-01T08:00:00Z" });
    assert.equal(a.creditsSpent, 2);
    assert.equal(b.company?.url, ACME);
    assert.equal(b.creditsSpent, 0);
    assert.equal(count("/v3/company"), 1);
    assert.equal(calls.find((u) => u.pathname === "/v3/company").searchParams.get("url"), ACME);
  });

  test("paid company enrichment never guesses: several domain matches -> company_ambiguous, no profile call", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(routeBy({
      "/v3/email/validate": (url) => v3(validation({ email: url.searchParams.get("email") }), 1),
      "/v3/company/logo": () => v3([
        logoHit({ name: "Acme", domain: "acme.example", url: "https://www.linkedin.com/company/acme" }),
        logoHit({ name: "Acme EU", domain: "acme.example", url: "https://www.linkedin.com/company/acme-eu" }),
      ]),
    }));
    const r = await guardSignup("ana@acme.example", { paidEnrichment: "company" });
    assert.ok(r.signals.includes("company_ambiguous"));
    assert.equal(count("/v3/company"), 0);
  });

  test("paid person enrichment: /v3/person?email= on corporate rows; 404 is free", async () => {
    const { guardSignup } = await importSnippet(SNIPPETS.signupGuard);
    mockFetch(routeBy({
      "/v3/email/validate": (url) => v3(validation({ email: url.searchParams.get("email") }), 1),
      "/v3/person": (url) => url.searchParams.get("email") === "pat@acme.example"
        ? v3(personProfile({ fullName: "Pat Example", slug: "pat-example", jobTitle: "CFO at Acme", experience: [role("Acme", "https://www.linkedin.com/company/acme", "CFO")] }), 1)
        : status(404),
    }));
    const hit = await guardSignup("pat@acme.example", { paidEnrichment: "person" });
    assert.deepEqual(hit.person, { name: "Pat Example", title: "CFO", url: "https://www.linkedin.com/in/pat-example", updatedAt: "2026-11-28T10:00:00Z" });
    assert.equal(hit.creditsSpent, 2);
    const miss = await guardSignup("sam@acme.example", { paidEnrichment: "person" });
    assert.equal(miss.person, null);
    assert.equal(miss.creditsSpent, 0);
  });
});

// =====================================================================================
describe("router.ts", () => {
  const realRules = () => JSON.parse(readFileSync(join(ROOT, "skills/inbound-lead-router/snippets/rules.json"), "utf8"));
  const fundedRules = {
    default_segment: "Self-Serve",
    segments: [{ id: "funded", segment: "Enterprise", when: { total_funding_min_usd: 10_000_000 } }],
    owners: { Enterprise: { mode: "round_robin", list: ["ae@yourco.example"] } },
  };
  const urlFor = (domain) => `https://www.linkedin.com/company/${domain.split(".")[0]}`;
  // Corporate domain -> one logo match, a company profile, and an optional funding section.
  const corp = ({ employeeCount = 120, range = [51, 200], funding, country = "US" } = {}) => routeBy({
    "/v3/company/logo": (url) => {
      const d = url.searchParams.get("q");
      return v3([logoHit({ name: d, domain: d, url: urlFor(d) })]);
    },
    "/v3/company": (url) => {
      const withFunding = url.searchParams.get("funding") === "include";
      const body = companyProfile({ name: "OrbitPay", website: "https://orbitpay.example", employeeCount, range, country, industry: "Financial Services", ...(withFunding && funding ? { funding } : {}) });
      return v3(body, withFunding && funding ? 3 : 1);
    },
  });

  test("local free/disposable domains trigger 0 fetches", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(() => v3({}));
    const out = await routeLeads(["lead@gmail.com", "lead@mailinator.com"], fundedRules);
    assert.deepEqual(out.map((r) => r.matchedRule), ["free_email", "disposable_email"]);
    assert.deepEqual(out.map((r) => r.creditCost), [0, 0]);
    assert.equal(calls.length, 0);
  });

  test("corporate lead: /v3/company/logo (free) then /v3/company (1 credit) with v3 firmographics", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ employeeCount: 1240, range: [1001, 5000] }));
    const [r] = await routeLeads(["Li@OrbitPay.example"], realRules());
    assert.deepEqual(paths(), ["/v3/company/logo", "/v3/company"]);
    assert.equal(calls[0].searchParams.get("q"), "orbitpay.example");
    assert.equal(calls[1].searchParams.get("url"), "https://www.linkedin.com/company/orbitpay");
    assert.equal(calls[1].searchParams.get("funding"), null);
    assert.equal(r.matchedRule, "enterprise-headcount");
    assert.equal(r.owner, "maya@yourco.example");
    assert.equal(r.creditCost, 1);
    assert.deepEqual(
      { name: r.company?.name, headcount: r.company?.headcount, range: r.company?.headcountRange, industry: r.company?.industry, country: r.company?.country, asOf: r.company?.asOf, fundingLoaded: r.company?.fundingLoaded },
      { name: "OrbitPay", headcount: 1240, range: [1001, 5000], industry: "Financial Services", country: "US", asOf: "2026-12-01", fundingLoaded: false },
    );
  });

  test("headcount falls back to companySize.range[0] when employeeCount is not on file", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ employeeCount: null, range: [51, 200] }));
    const [r] = await routeLeads(["ops@midco.example"], realRules());
    assert.equal(r.company?.headcount, 51);
    assert.equal(r.matchedRule, "midmarket-headcount");
  });

  test("lazy funding: second /v3/company call with funding=include&extra=include (no use_cache)", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ funding: { summary: { totalFundingAmountUsd: 25_000_000, lastRoundDate: "2025-06-14" } } }));
    const [r] = await routeLeads(["lead@router-params.example"], fundedRules);
    const fundingCall = calls.filter((u) => u.pathname === "/v3/company")[1];
    assert.ok(fundingCall, "expected a second /v3/company call");
    assert.equal(fundingCall.searchParams.get("funding"), "include");
    assert.equal(fundingCall.searchParams.get("extra"), "include");
    assert.equal(fundingCall.searchParams.get("use_cache"), null);
    assert.equal(r.segment, "Enterprise");
    assert.equal(r.creditCost, 4);
    assert.equal(r.company?.lastRoundDate, "2025-06-14");
  });

  test("fetchFunding always asks for the funding sections on the first call", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ funding: { summary: { totalFundingAmountUsd: 25_000_000 } } }));
    const [r] = await routeLeads(["lead@always.example"], fundedRules, { fetchFunding: "always", maxAgeSeconds: 604800 });
    assert.equal(count("/v3/company"), 1);
    assert.equal(calls[1].searchParams.get("funding"), "include");
    assert.equal(calls[1].searchParams.get("maxAgeSeconds"), "604800");
    assert.equal(r.company?.totalFundingUsd, 25_000_000);
  });

  test("totalFundingUsd prefers funding.summary.totalFundingAmountUsd, else sums non-null moneyRaisedUsd (partial)", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    const rounds = [
      { fundingType: "Series A", moneyRaised: 4_000_000, currency: "USD", moneyRaisedUsd: 4_000_000, announcedDate: "2023-02", investors: [] },
      { fundingType: "Seed", moneyRaised: null, moneyRaisedUsd: null, announcedDate: "2021" },
      { fundingType: "Series B", moneyRaised: 2_760_000, currency: "EUR", moneyRaisedUsd: 3_000_000, announcedDate: "2024-09-30" },
    ];
    mockFetch((url) => {
      if (url.pathname === "/v3/company/logo") {
        const d = url.searchParams.get("q");
        return v3([logoHit({ name: d, domain: d, url: urlFor(d) })]);
      }
      const withSummary = url.searchParams.get("url").endsWith("/with-summary");
      const funding = withSummary ? { summary: { totalFundingAmountUsd: 50_000_000 }, rounds } : { rounds };
      return v3(companyProfile({ name: "X", website: "https://x.example", funding }), 2);
    });
    const [withSummary, withoutSummary] = await routeLeads(["a@with-summary.example", "b@no-summary.example"], fundedRules);
    assert.equal(withSummary.company?.totalFundingUsd, 50_000_000);
    assert.equal(withSummary.company?.fundingIsPartialSum, false);
    assert.equal(withoutSummary.company?.totalFundingUsd, 7_000_000);
    assert.equal(withoutSummary.company?.fundingIsPartialSum, true);
    assert.equal(withoutSummary.company?.lastRoundDate, "2024-09-30");
  });

  test("no funding section -> funding unknown (not 0), rule does not match", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp());
    const [r] = await routeLeads(["a@unfunded.example"], fundedRules);
    assert.equal(r.company?.totalFundingUsd, null);
    assert.equal(r.company?.fundingLoaded, true);
    assert.equal(r.matchedRule, "default");
  });

  test("last_round_within_days respects date precision: a year-only date that straddles the window is unknown", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    const rules = { default_segment: "Self-Serve", segments: [{ id: "recent", segment: "Mid-Market", when: { last_round_within_days: 365 } }], owners: {} };
    const lastYear = String(new Date().getUTCFullYear() - 1);
    const recent = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
    mockFetch((url) => {
      if (url.pathname === "/v3/company/logo") {
        const d = url.searchParams.get("q");
        return v3([logoHit({ name: d, domain: d, url: urlFor(d) })]);
      }
      const date = url.searchParams.get("url").endsWith("/yearonly") ? lastYear : url.searchParams.get("url").endsWith("/old") ? "2019-05" : recent;
      return v3(companyProfile({ name: "X", website: "https://x.example", funding: { summary: { lastRoundDate: date } } }), 2);
    });
    const out = await routeLeads(["a@yearonly.example", "b@recent.example", "c@old.example"], rules);
    assert.deepEqual(out.map((r) => r.matchedRule), ["default", "recent", "default"]);
  });

  test("real rules.json: mid-market headcount matches before any funding rule is reached", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ employeeCount: 120 }));
    const [r] = await routeLeads(["ops@midco.example"], realRules());
    assert.equal(r.matchedRule, "midmarket-headcount");
    assert.equal(count("/v3/company"), 1);
  });

  test("real rules.json: small company reaches midmarket-recent-round and fetches funding once per domain", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ employeeCount: 18, range: [11, 50], funding: { summary: { lastRoundDate: "2019-01-10" } } }));
    const out = await routeLeads(["a@tiny.example", "b@tiny.example"], realRules());
    assert.deepEqual(out.map((r) => r.matchedRule), ["default", "default"]);
    assert.equal(count("/v3/company/logo"), 1);
    assert.equal(count("/v3/company"), 2);
    assert.deepEqual(out.map((r) => r.creditCost), [4, 0]);
  });

  test("unmatched domain -> /v3/email/validate: disposable is Rejected, consumer is free_email, else no_match", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([]),
      "/v3/email/validate": (url) => {
        const email = url.searchParams.get("email");
        return v3(validation({ email, isDisposable: email.endsWith("@burner.example"), isConsumer: email.endsWith("@webmail.example") }), 1);
      },
    }));
    const out = await routeLeads(["a@burner.example", "b@webmail.example", "c@unknown.example"], fundedRules);
    assert.deepEqual(out.map((r) => [r.segment, r.matchedRule]), [["Rejected", "disposable_email"], ["Self-Serve", "free_email"], ["Self-Serve", "no_match"]]);
    assert.deepEqual(out.map((r) => r.creditCost), [1, 1, 1]);
  });

  test("HTTP 429 on /v3/email/validate retries once, then fails open as no_match with checkSkipped", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([]), "/v3/email/validate": () => status(429) }));
    const [r] = await routeLeads(["lead@router-429.example"], fundedRules);
    assert.equal(r.status, "routed");
    assert.equal(r.matchedRule, "no_match");
    assert.equal(r.checkSkipped, true);
    assert.equal(count("/v3/email/validate"), 2);
  });

  test("verifyUnmatched: false skips validation; companyUrls override skips the logo search", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(corp({ employeeCount: 1500 }));
    globalThis.fetch = ((inner) => async (input, init) => {
      const url = new URL(String(input));
      return url.pathname === "/v3/company/logo" ? (calls.push(url), v3([])) : inner(input, init);
    })(globalThis.fetch);
    const [unmatched] = await routeLeads(["a@nomatch.example"], realRules(), { verifyUnmatched: false });
    assert.equal(unmatched.matchedRule, "no_match");
    assert.deepEqual(paths(), ["/v3/company/logo"]);
    calls = [];
    const [overridden] = await routeLeads(["a@crm.example"], realRules(), { companyUrls: { "crm.example": "https://www.linkedin.com/company/crm-co" } });
    assert.deepEqual(paths(), ["/v3/company"]);
    assert.equal(calls[0].searchParams.get("url"), "https://www.linkedin.com/company/crm-co");
    assert.equal(overridden.matchedRule, "enterprise-headcount");
  });

  test("several logo matches for a domain pick the largest and flag ambiguousMatch", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([
        logoHit({ name: "Acme EU", domain: "acme.example", url: "https://www.linkedin.com/company/acme-eu", employeeCount: 40 }),
        logoHit({ name: "Acme", domain: "acme.example", url: "https://www.linkedin.com/company/acme", employeeCount: 900 }),
      ]),
      "/v3/company": () => v3(companyProfile({ name: "Acme", website: "https://acme.example" }), 1),
    }));
    const [r] = await routeLeads(["a@acme.example"], realRules());
    assert.equal(calls[1].searchParams.get("url"), "https://www.linkedin.com/company/acme");
    assert.equal(r.company?.ambiguousMatch, true);
  });

  test("company profile 404 is free and routes as no_match", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([logoHit({ name: "Gone", domain: "gone.example", url: "https://www.linkedin.com/company/gone" })]) }));
    const [r] = await routeLeads(["a@gone.example"], realRules());
    assert.equal(r.matchedRule, "no_match");
    assert.equal(r.creditCost, 0);
  });

  test("malformed emails are rejected with 0 fetches; malformed rules throw before any call", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(() => v3({}));
    const [r] = await routeLeads(["not-an-email"], realRules());
    assert.equal(r.matchedRule, "invalid_email");
    assert.equal(r.segment, "Rejected");
    await assert.rejects(routeLeads(["a@acme.example"], { default_segment: "X", segments: [{ id: "bad", segment: "X", when: { employees_min: "10" } }], owners: {} }), /employees_min/);
    assert.equal(calls.length, 0);
  });

  test("HTTP 403 mid-batch returns already-paid rows plus out_of_credits errors", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch((url) => {
      if (url.pathname === "/v3/company/logo") {
        const d = url.searchParams.get("q");
        return v3([logoHit({ name: d, domain: d, url: urlFor(d) })]);
      }
      if (url.searchParams.get("url") === urlFor("first.example")) return v3(companyProfile({ name: "First", website: "https://first.example", employeeCount: 2000 }), 1);
      return status(403);
    });
    const out = await routeLeads(["a@first.example", "b@second.example", "c@third.example", "d@gmail.com"], realRules());
    assert.equal(out.length, 4);
    assert.equal(out[0].status, "routed");
    assert.equal(out[0].matchedRule, "enterprise-headcount");
    assert.equal(out[1].status, "enrichment_error");
    assert.match(out[1].error ?? "", /out_of_credits/);
    assert.equal(out[2].status, "enrichment_error");
    assert.equal(out[3].matchedRule, "free_email");
    assert.equal(count("/v3/company"), 2);
  });

  test("HTTP 503 is retried with backoff, then reported as enrichment_error (never no_match)", async () => {
    const mod = await importSnippet(SNIPPETS.router);
    mockFetch(() => status(503));
    const [r] = await mod.routeLeads(["a@down.example"], realRules());
    assert.equal(r.status, "enrichment_error");
    assert.equal(calls.length, 4);
  });

  test("HTTP 500 is retried once, then reported as enrichment_error", async () => {
    const { routeLeads } = await importSnippet(SNIPPETS.router);
    mockFetch(() => status(500));
    const [r] = await routeLeads(["a@flaky.example"], realRules());
    assert.equal(r.status, "enrichment_error");
    assert.match(r.error ?? "", /500/);
    assert.equal(calls.length, 2);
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
    mockFetch(corp({ employeeCount: 120 }));
    const roundRobinState = { "Mid-Market": 1 };
    const [a] = await routeLeads(["a@rr.example"], realRules(), { roundRobinState });
    const [b] = await routeLeads(["b@rr.example"], realRules(), { roundRobinState });
    assert.equal(a.owner, "nora@yourco.example");
    assert.equal(b.owner, "lee@yourco.example");
    assert.equal(roundRobinState["Mid-Market"], 3);
  });
});

// =====================================================================================
describe("autofill.ts", () => {
  const ACME = "https://www.linkedin.com/company/acme";
  const acmeLogo = logoHit({ name: "Acme Labs", domain: "acme.example", url: ACME });
  const acmeCompany = (extra = {}) => companyProfile({ name: "Acme Labs", website: "https://acme.example", range: [51, 200], ...extra });
  const sarah = (experience = [role("Acme Labs", `${ACME}/`, "VP Operations")], extra = {}) =>
    personProfile({ fullName: "Sarah Example", slug: "sarah-example", jobTitle: "VP Operations at Acme Labs", experience, currentCompanies: ["Acme Labs"], ...extra });

  test("free domain returns skipped_free with 0 fetches", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(() => v3({}));
    const r = await autofillFromEmail("ana@gmail.com");
    assert.equal(r.status, "skipped_free");
    assert.equal(r.creditsSpent, 0);
    assert.equal(calls.length, 0);
  });

  test("verified corporate email: logo search, /v3/person?email= and /v3/company in parallel; 2 credits", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([acmeLogo]),
      "/v3/person": () => v3(sarah(), 1),
      "/v3/company": () => v3(acmeCompany({ updatedAt: "2026-11-20T00:00:00Z" }), 1),
    }));
    const r = await autofillFromEmail("Sarah@Acme.example", { mailboxVerified: true });
    assert.equal(r.status, "enriched");
    assert.equal(r.confidence, "high");
    assert.equal(r.creditsSpent, 2);
    assert.deepEqual(r.prefill, {
      name: "Sarah Example", title: "VP Operations", company: "Acme Labs", size: "51-200",
      industry: "Software Development", logo: "https://media.licdn.example/acme-logo.png", logoSource: "profile",
    });
    assert.deepEqual(r.sources, { personLastUpdated: "2026-11-28", companyLastUpdated: "2026-11-20" });
    const person = calls.find((u) => u.pathname === "/v3/person");
    const company = calls.find((u) => u.pathname === "/v3/company");
    assert.equal(person.searchParams.get("email"), "sarah@acme.example");
    assert.equal(person.searchParams.get("maxAgeSeconds"), "2592000");
    assert.equal(company.searchParams.get("url"), ACME);
    assert.equal(company.searchParams.get("maxAgeSeconds"), "2592000");
    assert.equal(calls[0].searchParams.get("q"), "acme.example");
  });

  test("without mailbox verification only company fields are fetched (1 credit)", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([acmeLogo]), "/v3/company": () => v3(acmeCompany(), 1) }));
    const r = await autofillFromEmail("sarah@acme.example");
    assert.equal(r.personSkipped, "mailbox_unverified");
    assert.equal(r.prefill.name, null);
    assert.equal(r.prefill.company, "Acme Labs");
    assert.equal(r.status, "partial");
    assert.equal(r.creditsSpent, 1);
    assert.equal(count("/v3/person"), 0);
  });

  test("logo fallback: no profileImageUrl.linkedin -> logoUrl from the logo search", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([acmeLogo]), "/v3/company": () => v3(acmeCompany({ image: null }), 1) }));
    const r = await autofillFromEmail("sarah@acme.example");
    assert.equal(r.prefill.logo, acmeLogo.logoUrl);
    assert.equal(r.prefill.logoSource, "logo_search");
  });

  test("domain with no company match -> /v3/email/validate; disposable verdict skips (1 credit)", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([]),
      "/v3/email/validate": (url) => v3(validation({ email: url.searchParams.get("email"), isDisposable: true }), 1),
    }));
    const r = await autofillFromEmail("x@burner.example", { mailboxVerified: true });
    assert.equal(r.status, "skipped_disposable");
    assert.equal(r.creditsSpent, 1);
    const again = await autofillFromEmail("y@burner.example", { mailboxVerified: true });
    assert.equal(again.status, "skipped_disposable");
    assert.equal(again.creditsSpent, 0);
    assert.equal(calls.length, 2);
  });

  test("HTTP 429 on /v3/email/validate fails open: person-only prefill with checkSkipped", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([]),
      "/v3/email/validate": () => status(429),
      "/v3/person": () => v3(sarah(), 1),
    }));
    const r = await autofillFromEmail("sarah@small-shop.example", { mailboxVerified: true });
    assert.equal(r.status, "partial");
    assert.equal(r.checkSkipped, true);
    assert.equal(r.prefill.name, "Sarah Example");
    assert.equal(r.prefill.title, "VP Operations");
    assert.equal(count("/v3/email/validate"), 1);
    assert.equal(count("/v3/company"), 0);
  });

  test("company failure after a person hit returns partial with the paid person data", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([acmeLogo]),
      "/v3/person": () => v3(sarah(), 1),
      "/v3/company": () => status(500),
    }));
    const r = await autofillFromEmail("sarah@acme.example", { mailboxVerified: true });
    assert.equal(r.status, "partial");
    assert.equal(r.prefill.name, "Sarah Example");
    assert.equal(r.prefill.company, "Acme Labs");
    assert.match(r.error ?? "", /500/);
    assert.equal(r.creditsSpent, 1);
  });

  test("primary role matching company.url beats an unrelated open Advisor role", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    const experience = [
      role("Side Project", "https://www.linkedin.com/company/side-project", "Advisor", "2024-01"),
      role("Acme Labs", "https://uk.linkedin.com/company/ACME/?trk=x", "Head of Finance", "2022"),
      role("Old Co", "https://www.linkedin.com/company/old-co", "Controller", "2018", "2021-12"),
    ];
    mockFetch(routeBy({
      "/v3/company/logo": () => v3([acmeLogo]),
      "/v3/person": () => v3(sarah(experience), 1),
      "/v3/company": () => v3(acmeCompany(), 1),
    }));
    const r = await autofillFromEmail("sarah@acme.example", { mailboxVerified: true });
    assert.equal(r.prefill.title, "Head of Finance");
    assert.equal(r.confidence, "high");
  });

  test("person 404 is free: company-only partial with medium confidence", async () => {
    const { autofillFromEmail } = await importSnippet(SNIPPETS.autofill);
    mockFetch(routeBy({ "/v3/company/logo": () => v3([acmeLogo]), "/v3/company": () => v3(acmeCompany(), 1) }));
    const r = await autofillFromEmail("nobody@acme.example", { mailboxVerified: true });
    assert.equal(r.status, "partial");
    assert.equal(r.confidence, "medium");
    assert.equal(r.creditsSpent, 1);
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} throws EnrichLayerError`, async () => {
      const mod = await importSnippet(SNIPPETS.autofill);
      mockFetch(() => status(code));
      await assert.rejects(mod.autofillFromEmail(`ana@auth-${code}.example`), (err) => err instanceof mod.EnrichLayerError && err.status === code);
    });
  }

  test("missing key throws ConfigurationError", async () => {
    const mod = await importSnippet(SNIPPETS.autofill, {});
    mockFetch(() => v3({}));
    await assert.rejects(mod.autofillFromEmail("ana@acme.example"), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });
});

// =====================================================================================
describe("kyb-verify.ts", () => {
  const ACME_URL = "https://www.linkedin.com/company/acme";
  const acmeLogo = logoHit({ name: "Acme", domain: "acme.example", url: ACME_URL });
  const acme = (extra = {}) => companyProfile({ name: "Acme", website: "https://acme.example", employeeCount: 42, range: [11, 50], foundedYear: 2010, ...extra });
  const cfo = (endDate, companyUrl = `${ACME_URL}/`) =>
    personProfile({ fullName: "Pat Example", slug: "pat-example", jobTitle: "CFO", experience: [role("Acme", companyUrl, "CFO", "2020-01", endDate)] });
  const happy = (overrides = {}) => routeBy({
    "/v3/email/validate": (url) => v3(validation({ email: url.searchParams.get("email") }), 1),
    "/v3/company/logo": () => v3([acmeLogo]),
    "/v3/company": () => v3(acme(), 1),
    "/v3/person": () => v3(cfo(), 1),
    ...overrides,
  });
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
      assert.equal(r.creditsActual, 0);
      assert.equal(calls.length, 0);
    });
  }

  test("missing API key on corporate email throws ConfigurationError", async () => {
    const { verifyBusinessApplicant, ConfigurationError } = await load({});
    mockFetch(() => assert.fail("no API call expected"));
    await assert.rejects(verifyBusinessApplicant({ email: "pat@acme.example" }), ConfigurationError);
  });

  test("happy path: validate, logo match, company, person by email -> AUTO_APPROVE, 3 credits", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy());
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "AUTO_APPROVE");
    assert.deepEqual(r.flags, []);
    assert.equal(r.creditsEstimated, 3);
    assert.equal(r.creditsActual, 3);
    assert.deepEqual(paths(), ["/v3/email/validate", "/v3/company/logo", "/v3/company", "/v3/person"]);
    assert.equal(calls[1].searchParams.get("q"), "acme.example");
    assert.equal(calls[2].searchParams.get("url"), ACME_URL);
    assert.equal(calls[3].searchParams.get("email"), "pat@acme.example");
    assert.deepEqual(r.company, {
      name: "Acme", profileUrl: ACME_URL, websiteDomain: "acme.example", foundedYear: 2010, companyType: "Privately Held",
      country: "US", verifiedEmployees: 42, updatedAt: "2026-12-01T08:00:00Z",
    });
    assert.deepEqual(r.applicant, {
      name: "Pat Example", title: "CFO", profileUrl: "https://www.linkedin.com/in/pat-example",
      verifiedAtCompany: true, verificationMethod: "email", updatedAt: "2026-11-28T10:00:00Z",
    });
  });

  test("creditsActual follows X-EnrichLayer-Credit-Cost (live fetch +9), creditsEstimated stays at the stored price", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => v3(acme(), 10) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.creditsEstimated, 3);
    assert.equal(r.creditsActual, 12);
  });

  test("email miss -> /v3/email/prospect -> person by the valid candidate: work_email_fallback, capped at MANUAL_REVIEW", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({
      "/v3/email/prospect": (url) => {
        assert.deepEqual(Object.fromEntries(url.searchParams), { first_name: "Pat", last_name: "Example", domain: "acme.example", limit: "5" });
        return v3({ name: "Pat Example", emails: [
          { email: "p.example@acme.example", validity: "catchall" },
          { email: "pat.example@acme.example", validity: "valid", validatedAt: "2026-12-10T10:00:00" },
        ] }, 1);
      },
      "/v3/person": (url) => (url.searchParams.get("email") === "pat.example@acme.example" ? v3(cfo(), 1) : status(404)),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", firstName: "Pat", lastName: "Example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["applicant_identity_name_only"]);
    assert.equal(r.applicant?.verificationMethod, "work_email_fallback");
    assert.equal(r.applicant?.verifiedAtCompany, true);
    assert.equal(r.creditsEstimated, 4);
    assert.deepEqual(calls.filter((u) => u.pathname === "/v3/person").map((u) => u.searchParams.get("email")), ["pat@acme.example", "pat.example@acme.example"]);
  });

  test("work-email fallback never follows catchall candidates", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({
      "/v3/email/prospect": () => v3({ name: "Pat Example", emails: [{ email: "pat@acme.example", validity: "catchall" }] }, 1),
      "/v3/person": () => status(404),
    }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", firstName: "Pat", lastName: "Example", emailOwnershipVerified: true });
    assert.equal(count("/v3/person"), 1);
    assert.equal(r.applicant?.verificationMethod, "none");
    assert.ok(r.flags.includes("applicant_employment_unverified"));
    assert.equal(r.decision, "MANUAL_REVIEW");
  });

  test("applicant-supplied profile URL is the last fallback: self-reported, capped at MANUAL_REVIEW", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/person": (url) => (url.searchParams.get("profile") ? v3(cfo(), 1) : status(404)) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", profileUrl: "https://www.linkedin.com/in/pat-example", emailOwnershipVerified: true });
    assert.equal(r.applicant?.verificationMethod, "profile_url");
    assert.deepEqual(r.flags, ["applicant_identity_self_reported"]);
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.equal(calls.at(-1).searchParams.get("profile"), "https://www.linkedin.com/in/pat-example");
  });

  test("future year-only endDate is reported but flagged year_only_end_date (never auto-approved)", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/person": () => v3(cfo(String(new Date().getUTCFullYear())), 1) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["year_only_end_date"]);
    assert.equal(r.applicant?.verifiedAtCompany, true);
  });

  test("past end date or a same-name company at another URL is not current employment", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/person": () => v3(cfo(undefined, "https://www.linkedin.com/company/acme-holdings"), 1) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.ok(r.flags.includes("applicant_employment_unverified"));
    mockFetch(happy({ "/v3/person": () => v3(cfo("2023-06"), 1) }));
    const r2 = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.ok(r2.flags.includes("applicant_employment_unverified"));
  });

  test("/v3/email/validate HTTP 429 fails open with a flag; allowRateLimitFailOpen: false rethrows", async () => {
    const { verifyBusinessApplicant, KybVerificationError } = await load();
    mockFetch(happy({ "/v3/email/validate": () => status(429) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.ok(r.flags.includes("disposable_check_rate_limited"));
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.equal(count("/v3/email/validate"), 1);
    assert.equal(r.applicant?.verifiedAtCompany, true);
    await assert.rejects(
      verifyBusinessApplicant({ email: "pat@acme.example" }, { allowRateLimitFailOpen: false }),
      (err) => err instanceof KybVerificationError && err.status === 429,
    );
  });

  test("enrichlayer_contact_validate verdicts: isDisposable / isConsumer / emailStatus invalid -> REJECT_OR_HOLD", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch((url) => {
      const email = url.searchParams.get("email");
      return v3(validation({
        email,
        isDisposable: email.endsWith("@burner.example"),
        isConsumer: email.endsWith("@webmail.example"),
        emailStatus: email.startsWith("nobody@") ? "invalid" : "valid",
      }), 1);
    });
    const flagsFor = async (email) => (await verifyBusinessApplicant({ email })).flags;
    assert.ok((await flagsFor("a@burner.example")).includes("disposable_email"));
    assert.ok((await flagsFor("a@webmail.example")).includes("free_email"));
    const r = await verifyBusinessApplicant({ email: "nobody@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("invalid_email"));
    assert.equal(r.creditsActual, 1);
  });

  test("no logo match for the domain -> company_not_found, 1 credit (validation only)", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company/logo": () => v3([logoHit({ name: "Acme Other", domain: "acme-other.example", url: "https://www.linkedin.com/company/acme-other" })]) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("company_not_found"));
    assert.equal(r.creditsEstimated, 1);
    assert.equal(count("/v3/company"), 0);
  });

  test("company profile 404 (free) -> company_not_found", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => status(404) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("company_not_found"));
    assert.equal(r.creditsActual, 1);
  });

  test("0 listed employees + website domain mismatch (impersonation) -> REJECT_OR_HOLD", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => v3(acme({ website: "https://globex.example", employeeCount: 0 }), 1), "/v3/person": () => status(404) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "REJECT_OR_HOLD");
    assert.ok(r.flags.includes("website_domain_mismatch"));
    assert.ok(r.flags.includes("low_or_unverified_headcount"));
  });

  test("employeeCount not on file is unverified, not 0", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => v3(acme({ employeeCount: null }), 1) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.company?.verifiedEmployees, null);
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["low_or_unverified_headcount"]);
  });

  test("24h domain cache skips /v3/email/validate until clearKybCaches()", async () => {
    const { verifyBusinessApplicant, clearKybCaches } = await load();
    mockFetch(happy());
    await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(count("/v3/email/validate"), 1);
    const second = await verifyBusinessApplicant({ email: "sam@acme.example" });
    assert.equal(count("/v3/email/validate"), 1);
    assert.equal(second.creditsEstimated, 2);
    clearKybCaches();
    await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(count("/v3/email/validate"), 2);
  });

  test("minCompanyAgeDays + expectedCountry mismatch -> MANUAL_REVIEW; full country name also matches", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => v3(acme({ foundedYear: new Date().getUTCFullYear(), country: "DE" }), 1) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" }, { minCompanyAgeDays: 365, expectedCountry: "us" });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.ok(r.flags.includes("recently_founded"));
    assert.ok(r.flags.includes("country_mismatch"));
    const r2 = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }, { expectedCountry: "Germany" });
    assert.ok(!r2.flags.includes("country_mismatch"));
  });

  test("founding age counts from Dec 31; missing foundedYear flags unknown_founded_year", async () => {
    const { verifyBusinessApplicant } = await load();
    const lastYear = new Date().getUTCFullYear() - 1;
    mockFetch(happy({ "/v3/company": () => v3(acme({ foundedYear: lastYear }), 1) }));
    const young = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }, { minFoundedAgeYears: 2 });
    assert.ok(young.flags.includes("recently_founded"));
    mockFetch(happy({ "/v3/company": () => v3(acme({ foundedYear: null }), 1) }));
    const unknown = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true }, { minFoundedAgeYears: 2 });
    assert.ok(unknown.flags.includes("unknown_founded_year"));
  });

  test("missing emailOwnershipVerified -> MANUAL_REVIEW [email_ownership_unverified]", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy());
    const r = await verifyBusinessApplicant({ email: "pat@acme.example" });
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.deepEqual(r.flags, ["email_ownership_unverified"]);
  });

  for (const code of [401, 403]) {
    test(`HTTP ${code} on the company profile is rethrown`, async () => {
      const { verifyBusinessApplicant, KybVerificationError } = await load();
      mockFetch(happy({ "/v3/company": () => status(code) }));
      await assert.rejects(verifyBusinessApplicant({ email: "pat@acme.example" }), (err) => err instanceof KybVerificationError && err.status === code);
    });
    test(`HTTP ${code} on the person lookup is rethrown`, async () => {
      const { verifyBusinessApplicant, KybVerificationError } = await load();
      mockFetch(happy({ "/v3/person": () => status(code) }));
      await assert.rejects(verifyBusinessApplicant({ email: "pat@acme.example" }), (err) => err instanceof KybVerificationError && err.status === code);
    });
  }

  test("HTTP 503 (after one retry) flags headcount_check_error and employment_check_error", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => status(503), "/v3/person": () => status(503) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.ok(r.flags.includes("headcount_check_error"));
    assert.ok(r.flags.includes("employment_check_error"));
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.equal(count("/v3/company"), 2);
    assert.equal(count("/v3/person"), 2);
  });

  test("HTTP 409 repeats once with maxAgeSeconds = cachedProfileAgeSeconds and flags stale_record", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": (url) => (url.searchParams.get("maxAgeSeconds") === "5184000" ? v3(acme(), 1) : conflict(5184000)) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.deepEqual(r.flags, ["stale_record"]);
    assert.equal(r.decision, "MANUAL_REVIEW");
    assert.equal(count("/v3/company"), 2);
    assert.equal(r.company?.verifiedEmployees, 42);
  });

  test("subdomain website news.acme.example is accepted for acme.example", async () => {
    const { verifyBusinessApplicant } = await load();
    mockFetch(happy({ "/v3/company": () => v3(acme({ website: "https://news.acme.example/about" }), 1) }));
    const r = await verifyBusinessApplicant({ email: "pat@acme.example", emailOwnershipVerified: true });
    assert.equal(r.decision, "AUTO_APPROVE");
    assert.equal(r.company?.websiteDomain, "news.acme.example");
  });
});

// =====================================================================================
describe("work-email-webhook.ts", () => {
  const profileUrl = "https://www.LinkedIn.com/in/Example-Founder/?utm=x";
  const CANONICAL = "https://www.linkedin.com/in/example-founder";
  const ACME_URL = "https://www.linkedin.com/company/acme";
  const founder = (emails) => personProfile({
    fullName: "Jane Example",
    slug: "example-founder",
    jobTitle: "Founder at Acme",
    experience: [role("Acme", ACME_URL, "Founder", "2019"), role("Old Co", "https://www.linkedin.com/company/old-co", "PM", "2015", "2018")],
    emails,
    updatedAt: "2026-11-30T08:00:00Z",
  });
  const workEmail = (email, extra = {}) => ({ email, normalized: email, validatedAt: "2026-11-30T09:12:00Z", isDisposable: false, isConsumer: false, isDomainCatchall: false, type: "work", ...extra });

  test("missing ENRICHLAYER_API_KEY throws ConfigurationError", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail, {});
    mockFetch(() => v3({}));
    await assert.rejects(mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore() }), mod.ConfigurationError);
    assert.equal(calls.length, 0);
  });

  test("the v2 webhook machinery is gone: no callback, HMAC or expiry exports", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    for (const name of ["handleWorkEmailWebhook", "signCallbackUrl", "verifyCallbackSignature", "expireStaleJobs"]) {
      assert.equal(mod[name], undefined, name);
    }
  });

  test("work email on the profile: /v3/person?profile=<canonical>&workEmail=include -> found (2 credits)", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(routeBy({ "/v3/person": () => v3(founder([{ ...workEmail("jane@gmail.com"), type: "personal", isConsumer: true }, workEmail("jane@acme.example")]), 2) }));
    const { job, deduplicated } = await mod.requestWorkEmail({ profileUrl, store });
    assert.equal(deduplicated, false);
    assert.deepEqual(paths(), ["/v3/person"]);
    assert.deepEqual(Object.fromEntries(calls[0].searchParams), { profile: CANONICAL, workEmail: "include" });
    assert.equal(job.profileUrl, CANONICAL);
    assert.equal(job.status, "found");
    assert.equal(job.email, "jane@acme.example");
    assert.equal(job.source, "profile");
    assert.equal(job.validity, "valid");
    assert.equal(job.validatedAt, "2026-11-30T09:12:00Z");
    assert.equal(job.profileUpdatedAt, "2026-11-30T08:00:00Z");
    assert.equal(job.fullName, "Jane Example");
    assert.deepEqual(job.company, { name: "Acme", url: ACME_URL, domain: null });
    assert.equal(job.creditCost, 2);
    assert.equal(job.requestIds.length, 1);
    assert.match(job.requestIds[0], /^req-/);
    assert.equal(store.get(CANONICAL), job);
  });

  test("a stored found record is returned with 0 calls; refresh: true looks up again", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => v3(founder([workEmail("jane@acme.example")]), 2));
    const first = await mod.requestWorkEmail({ profileUrl, store });
    const again = await mod.requestWorkEmail({ profileUrl: CANONICAL, store });
    assert.equal(again.deduplicated, true);
    assert.equal(again.job, first.job);
    assert.equal(calls.length, 1);
    const refreshed = await mod.requestWorkEmail({ profileUrl, store, refresh: true });
    assert.equal(refreshed.deduplicated, false);
    assert.equal(calls.length, 2);
    assert.equal(refreshed.job.createdAt, first.job.createdAt);
  });

  test("5 profile URL variants dedupe to 1 call", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => v3(founder([workEmail("jane@acme.example")]), 2));
    for (const u of [
      "https://www.linkedin.com/in/example-founder",
      "http://linkedin.com/in/Example-Founder/",
      "uk.linkedin.com/in/example-founder?trk=public",
      "https://www.linkedin.com/in/example-founder#about",
      "HTTPS://WWW.LINKEDIN.COM/in/EXAMPLE-FOUNDER",
    ]) await mod.requestWorkEmail({ profileUrl: u, store });
    assert.equal(calls.length, 1);
    assert.equal(store.list().length, 1);
  });

  test("concurrent requestWorkEmail calls for one profile share a single lookup", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => v3(founder([workEmail("jane@acme.example")]), 2));
    const [a, b] = await Promise.all([
      mod.requestWorkEmail({ profileUrl, store }),
      mod.requestWorkEmail({ profileUrl: CANONICAL, store }),
    ]);
    assert.equal(calls.length, 1);
    assert.equal(a.job, b.job);
    assert.deepEqual([a.deduplicated, b.deduplicated], [false, true]);
  });

  test("no work email -> logo search for the employer domain -> /v3/email/prospect -> valid candidate is found", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(routeBy({
      "/v3/person": () => v3(founder(), 1),
      "/v3/company/logo": (url) => {
        assert.equal(url.searchParams.get("q"), "Acme");
        return v3([
          logoHit({ name: "Acme Robotics", domain: "acmerobotics.example", url: "https://www.linkedin.com/company/acme-robotics" }),
          logoHit({ name: "Acme", domain: "acme.example", url: "https://uk.linkedin.com/company/acme/" }),
        ]);
      },
      "/v3/email/prospect": () => v3({ name: "Jane Example", emails: [
        { email: "jane@acme.example", normalized: "jane@acme.example", validity: "valid", validatedAt: "2026-12-02T10:00:00", isDomainCatchall: false },
        { email: "j.example@acme.example", validity: "invalid", isDomainCatchall: false },
      ] }, 1),
    }));
    const { job } = await mod.requestWorkEmail({ profileUrl, store });
    assert.deepEqual(paths(), ["/v3/person", "/v3/company/logo", "/v3/email/prospect"]);
    assert.deepEqual(Object.fromEntries(calls[2].searchParams), { full_name: "Jane Example", domain: "acme.example", limit: "3" });
    assert.equal(job.status, "found");
    assert.equal(job.source, "enrichlayer_work_contact_find");
    assert.equal(job.email, "jane@acme.example");
    assert.equal(job.company?.domain, "acme.example");
    assert.equal(job.candidates.length, 2);
    assert.equal(job.creditCost, 2);
    assert.equal(job.requestIds.length, 3);
  });

  test("only catchall candidates -> unconfirmed, never found", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(routeBy({
      "/v3/person": () => v3(founder(), 1),
      "/v3/email/prospect": () => v3({ name: "Jane Example", emails: [{ email: "j.example@acme.example", validity: "catchall", isDomainCatchall: true }] }, 1),
    }));
    const { job } = await mod.requestWorkEmail({ profileUrl, store, companyDomain: "https://www.acme.example/" });
    assert.deepEqual(paths(), ["/v3/person", "/v3/email/prospect"]);
    assert.equal(calls[1].searchParams.get("domain"), "acme.example");
    assert.equal(job.status, "unconfirmed");
    assert.equal(job.email, "j.example@acme.example");
    assert.equal(job.validity, "catchall");
  });

  test("a profile work email on a catch-all domain is unconfirmed", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    mockFetch(() => v3(founder([workEmail("jane@acme.example", { isDomainCatchall: true })]), 2));
    const { job } = await mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore() });
    assert.equal(job.status, "unconfirmed");
    assert.equal(job.validity, "catchall");
    assert.equal(job.isDomainCatchall, true);
  });

  test("no employer domain -> not_found without calling /v3/email/prospect (never guess a domain)", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    mockFetch(routeBy({
      "/v3/person": () => v3(founder(), 1),
      "/v3/company/logo": () => v3([logoHit({ name: "Acme Robotics", domain: "acmerobotics.example", url: "https://www.linkedin.com/company/acme-robotics" })]),
    }));
    const { job } = await mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore() });
    assert.equal(job.status, "not_found");
    assert.equal(job.reason, "no employer domain");
    assert.equal(count("/v3/email/prospect"), 0);
    assert.equal(job.creditCost, 1);
  });

  test("prospect finds nobody (404, free) -> not_found", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    mockFetch(routeBy({ "/v3/person": () => v3(founder(), 1) }));
    const { job } = await mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore(), companyDomain: "acme.example" });
    assert.equal(job.status, "not_found");
    assert.equal(job.creditCost, 1);
  });

  test("profile 404 is free: not_found is stored and reused for 24h", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => status(404));
    const { job } = await mod.requestWorkEmail({ profileUrl, store });
    assert.equal(job.status, "not_found");
    assert.equal(job.reason, "profile not found");
    assert.equal(job.creditCost, 0);
    const again = await mod.requestWorkEmail({ profileUrl, store });
    assert.equal(again.deduplicated, true);
    assert.equal(calls.length, 1);
    store.set({ ...job, updatedAt: job.updatedAt - 25 * 3600 * 1000 });
    const later = await mod.requestWorkEmail({ profileUrl, store });
    assert.equal(later.deduplicated, false);
    assert.equal(calls.length, 2);
  });

  test("HTTP 429 and 503 are retried, then the lookup succeeds", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    mockFetch((_url, i) => (i === 0 ? status(429) : i === 1 ? status(503) : v3(founder([workEmail("jane@acme.example")]), 2)));
    const { job } = await mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore() });
    assert.equal(calls.length, 3);
    assert.equal(job.status, "found");
    assert.equal(job.creditCost, 2);
  });

  test("HTTP 429 three times throws and stores nothing", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    const store = new mod.InMemoryWorkEmailStore();
    mockFetch(() => status(429));
    await assert.rejects(mod.requestWorkEmail({ profileUrl, store }), (err) => err instanceof mod.WorkEmailRequestError && err.status === 429);
    assert.equal(calls.length, 3);
    assert.equal(store.list().length, 0);
  });

  for (const code of [400, 401, 403]) {
    test(`HTTP ${code} throws and leaves the store clean`, async () => {
      const mod = await importSnippet(SNIPPETS.workEmail);
      const store = new mod.InMemoryWorkEmailStore();
      mockFetch(() => status(code));
      await assert.rejects(mod.requestWorkEmail({ profileUrl, store }), (err) => err instanceof mod.WorkEmailRequestError && err.status === code);
      assert.equal(store.list().length, 0);
      assert.equal(calls.length, 1);
    });
  }

  test("HTTP 409 throws with cachedProfileAgeSeconds; maxAgeSeconds is passed through", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail);
    mockFetch((url) => (url.searchParams.get("maxAgeSeconds") === "7776000" ? v3(founder([workEmail("jane@acme.example")]), 2) : conflict(7776000)));
    const store = new mod.InMemoryWorkEmailStore();
    await assert.rejects(
      mod.requestWorkEmail({ profileUrl, store, maxAgeSeconds: 86400 }),
      (err) => err instanceof mod.WorkEmailRequestError && err.status === 409 && err.cachedProfileAgeSeconds === 7776000,
    );
    const { job } = await mod.requestWorkEmail({ profileUrl, store, maxAgeSeconds: 7776000 });
    assert.equal(job.status, "found");
  });

  test("fetchImpl and apiKey options are used instead of the globals", async () => {
    const mod = await importSnippet(SNIPPETS.workEmail, {});
    const seen = [];
    const fetchImpl = async (input, init) => {
      seen.push([new URL(String(input)).pathname, init.headers.Authorization]);
      return v3(founder([workEmail("jane@acme.example")]), 2);
    };
    mockFetch(() => assert.fail("global fetch must not be used"));
    const { job } = await mod.requestWorkEmail({ profileUrl, store: new mod.InMemoryWorkEmailStore(), apiKey: "explicit-key", fetchImpl });
    assert.equal(job.status, "found");
    assert.deepEqual(seen, [["/v3/person", "Bearer explicit-key"]]);
  });
});
