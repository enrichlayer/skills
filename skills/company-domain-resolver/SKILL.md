---
name: company-domain-resolver
description: Resolve a typed company name or domain to a verified Enrich Layer company profile, logo, and canonical domain on form blur or submit. Use when asked to "resolve a company from a form field", "match company name to domain", "normalize company names in signup", or "build a company picker backend".
---

# Company Domain Resolver

Resolve what a user typed into a company field into one verified company (name, domain, profile URL, logo) at blur/submit time — never per keystroke.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `query` | Yes | — | Raw text from the company field: a name ("Acme Robotics") or domain ("acmerobotics.com"). |
| `email_domain` | No | — | Domain from the user's email; strong tie-breaker if corporate. |
| `country` | No | — | ISO 3166-1 alpha-2; passed as `company_location` (lookup) or `country` (search). |
| `mode` | No | `submit` | `blur` (single best match) or `submit` (best match + up to 5 candidates). |
| `allow_search_fallback` | No | `true` | Use `enrich_company_search` when the lookup returns no match. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Primary resolve | `enrich_company_lookup` (`company_domain` or `company_name`, `company_location`, `enrich_profile="enrich"`) | 3 (2 + 1 for `enrich_profile="enrich"`; charged on 200 even with no match) |
| Logo | `enrich_company_picture` (`company_profile_url`) | 0 |
| Candidate fallback | `enrich_company_search` (`name`, `country`, `page_size="5"`) | 3 per URL returned → up to 15 |
| Balance (batch) | `enrich_credit_balance` | 0 |

- **Typical cost:** 3 credits per resolve; worst case 18 (`3 + 3×5`: enriched lookup miss + 5 search candidates).
- **Never call on unthrottled keystrokes.** A per-keystroke typeahead would burn 3+ credits per character. Trigger only on `blur` or `submit`, require ≥ 3 characters, and serve repeats from a server-side cache.
- **Pre-flight:** for batch cleanup of a list (e.g. CRM import), call `enrich_credit_balance` and confirm when the estimate exceeds 20 credits.
- **Charge-on-null guard:** the lookup charges even on null, so normalize and cache by query key; never resolve the same key twice within the cache TTL.
- `enrich_company_search` has no domain filter in MCP; use `enrich_company_lookup(company_domain=...)` for anything that looks like a domain.

## Workflow

1. **Gate the trigger.** Accept only `blur`/`submit` events with `query.length ≥ 3`. Reject anything else with `status="not_triggered"`.
2. **Normalize:** trim, collapse whitespace, lowercase; strip `http(s)://`, `www.`, paths. If the result matches `^[a-z0-9-]+(\.[a-z0-9-]+)+$` treat it as a domain, else a name. Cache key = `kind:value:country`.
3. **Cache check** (TTL 30 days). Hit → return cached result with its original `as_of`.
4. **Lookup:**
   - Domain → `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`.
   - Name → `enrich_company_lookup(company_name=<name>, company_domain=<email_domain if corporate>, company_location=<country>, enrich_profile="enrich")`.
5. **Logo:** take `profile.profile_pic_url`; if null, call `enrich_company_picture(company_profile_url=<url>)` and flag `logo_is_temporary=true`. If the free picture call fails, fall back to `logo: null` — never fail a paid resolve over a logo. `tmp_profile_pic_url` links (on `assets.enrichlayer.com`, 0 credits) are temporary — download and mirror the image to your own storage/CDN before persisting or rendering it long-term; never store the temporary link as the canonical logo.
6. **Fallback (name only, no match, `allow_search_fallback=true`):** `enrich_company_search(name=<name>, country=<country>, page_size="5")`. Return the URLs as candidates for the user to pick (the low-score lookup hit first, with its enriched name in `candidate_details`); do not auto-select. Optionally fetch logos with `enrich_company_picture` (0 credits).
7. **Match score** (0–100, capped; identical to `snippets/resolve-company.ts`):

   | Signal | Applies to | Points |
   |---|---|---|
   | Enriched `profile` returned | all | +10 |
   | Resolved website host equals the queried domain or is a subdomain of it (`news.acme.example` → `acme.example`) | domain queries | +80 |
   | Resolved website host equals the corporate `email_domain` or is a subdomain of it | name queries | +50 |
   | Exact case-insensitive name match | name queries | +40 |
   | HQ country equals `country` | all | +10 |

   ≥ 80 → `resolved`; 50–79 → `needs_confirmation`; < 50 → `no_match`. Examples: exact domain + profile = 90 → `resolved`; name-only exact match + profile = 50 → `needs_confirmation` (e.g. "Linear" with no email domain/country); email domain + exact name + profile = 100 → `resolved`.
   **Invariant:** `status="no_match"` always returns `match: null`. For name queries scoring < 50, fall through to step 6 (search candidates) instead of returning an empty candidate list.
8. **Cache and emit.** Never fabricate signals or fields; stamp every claim with its API date (`last_updated`, else call date).

## Output Format

| Query | Status | Company | Domain | Profile URL | Logo | Score | As of |
|---|---|---|---|---|---|---|---|
| acme robotics | resolved | Acme Robotics | acmerobotics.com | https://www.linkedin.com/company/acme-robotics | ✓ | 100 | 2026-12-02 |
| zentrix | candidates | — | — | 5 candidates | — | — | 2026-12-15 |

```json
{
  "query": "acme robotics",
  "status": "resolved",
  "match": { "name": "Acme Robotics", "domain": "acmerobotics.com", "profile_url": "https://www.linkedin.com/company/acme-robotics", "logo": "https://...", "logo_is_temporary": false, "score": 100 },
  "candidates": [],
  "candidate_details": [],
  "cached": false,
  "as_of": "2026-12-02",
  "credits_spent": 3
}
```

`status`: `resolved`, `needs_confirmation`, `candidates`, `no_match`, `not_triggered`, `error`.

## Error Handling

| Condition | Action |
|---|---|
| Missing key | Throw `ConfigurationError` before any cache or network access (deployment bug). |
| 401 | Bad key — the snippet rethrows `ResolveError` (status 401); log server-side, never leak the key to the client. |
| 403 | Out of credits — the snippet rethrows `ResolveError` (status 403); the form handler accepts the typed value as free text. |
| Other transient errors / invalid JSON | `status="error"` with `reason` (not cached); every request aborts after 30 s. |
| 404 | Treat as `no_match`; cache the negative result for 24h to avoid repeat charges. |
| 429 | Back off 1s/2s/4s; for interactive forms give up after 1 retry and accept free text. |
| 503 | Retry once after 5s server-side; otherwise accept free text and re-resolve asynchronously. |
| Empty/null match | Never invent a domain; return `no_match` or search candidates. |
| Pending `enrich_work_email` | Not used in this skill. |

`snippets/resolve-company.ts` runs directly on Node 26 with `node --strip-types` (no constructor parameter properties, enums, or namespaces) and has no import-time side effects. Its result cache is capped at 1,000 entries (oldest evicted first).
