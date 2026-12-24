---
name: company-domain-resolver
description: Resolve a typed company name or domain to a verified company (name, canonical domain, profile URL, logo) on form blur or submit, using the free Enrich Layer name and logo search, with an optional paid profile check. Use when asked to "resolve a company from a form field", "match company name to domain", "normalize company names in signup", or "build a company picker backend".
---

# Company Domain Resolver

Resolve what a user typed into a company field into one verified company (name, domain, profile URL, logo) at blur/submit time — never per keystroke. Resolution itself is free; only the optional profile check costs credits.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `query` | Yes | — | Raw text from the company field: a name ("Acme Robotics") or domain ("acme.example"). |
| `email_domain` | No | — | Domain from the user's email; strong tie-breaker if corporate. |
| `country` | No | — | ISO 3166-1 alpha-2. Compared locally with each match's `location.country`; the search tools take no country filter. |
| `mode` | No | `submit` | `blur`: best match only, never candidates. `submit`: best match; when no match reaches 80, up to 5 scored candidates (step 6). |
| `allow_search_fallback` | No | `true` | Return scored candidates when no match reaches 80. |
| `verify` | No | `false` | Confirm the chosen match with `enrichlayer_company_enrich` (paid). Use for batch cleanup, not interactive forms. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Domain resolve | `enrichlayer_company_logo_search(q=<domain>)` | 0 |
| Name resolve | `enrichlayer_company_search(q=<name>)` (up to 10 matches) | 0 |
| Name fallback when no name match | `enrichlayer_company_logo_search(q=<name>)` | 0 |
| Optional verify | `enrichlayer_company_enrich(url=<linkedinUrl>, maxAgeSeconds=2592000)` | 1 (stored copy); +9 if fetched live; 404 free |

- **Typical cost:** 0 credits per resolve. With `verify=true`: 1 credit per resolved company from the stored copy, worst case 10 when the profile must be fetched live.
- **Batch example:** 200-row CRM import → 0 credits to resolve. Verifying the ~150 resolved rows costs ~150 credits (stored copies), worst case 1,500 if every profile is fetched live. Quote this and wait for confirmation before any verify batch above 20 credits or five calls. `enrichlayer_credits_check` reads the remaining balance for free; report the actual total from the summed `creditCost`.
- **Never call on unthrottled keystrokes.** Free calls still count against rate limits (429) and add latency. Trigger only on `blur` or `submit`, require ≥ 3 characters, and serve repeats from a server-side cache.
- **Country filter is not available on v3 yet.** `enrichlayer_company_search` takes a name only and returns at most 10 matches. The skill applies `country` locally as a scoring signal; it does not run extra searches with guessed name variants to find a company outside those 10.

## Workflow

1. **Gate the trigger.** Accept only `blur`/`submit` events with `query.length ≥ 3`. Reject anything else with `status="not_triggered"`.
2. **Normalize:** trim, collapse whitespace, lowercase; strip `http(s)://`, `www.`, paths. If the result matches `^[a-z0-9-]+(\.[a-z0-9-]+)+$` treat it as a domain, else a name. Cache key = `kind:value:country`.
3. **Cache check** (TTL 30 days; 24 h for `no_match`). Hit → return the cached result with its original `as_of`. When run by an agent with no cache available, skip this step, set `cached: false`, and do not mention caching in the output. The cache rules apply to the backend implementation in `snippets/resolve-company.ts`.
4. **Lookup:**
   - Domain → `enrichlayer_company_logo_search(q=<domain>)`. Keep matches whose `domain.resolved` host equals the domain or is a subdomain of it (`host === d || host.endsWith("." + d)`). If more than one match survives, prefer the exact host match over a subdomain match. If several still tie, return `needs_confirmation` with the tied matches as candidates and say they tie.
   - Name → `enrichlayer_company_search(q=<name>)`. Score every match (step 7). If it returns nothing, try `enrichlayer_company_logo_search(q=<name>)` once.
5. **Fields from the match:** `companyName` → name, `domain.resolved` → domain, `linkedinUrl` → profile URL, `logoUrl` → logo, `location.country` → country. A missing `logoUrl` returns `logo: null`; never fail a resolve over a logo. Mirror logos to your own storage/CDN before rendering them long-term.
6. **Fallback (no match ≥ 80, `allow_search_fallback=true`):** return up to 5 matches ordered by score as candidates for the user to pick, with `companyName`, `domain.resolved`, `location` and `employeeCount` in `candidate_details`; do not auto-select. When several matches tie, say so. When status is `resolved`, `candidates` and `candidate_details` are empty.
7. **Match score** (0–100, capped; same weights as `snippets/resolve-company.ts`):

   | Signal | Applies to | Points |
   |---|---|---|
   | Match has a `linkedinUrl` | all | +10 |
   | `domain.resolved` host equals the queried domain or is a subdomain of it (`news.acme.example` → `acme.example`) | domain queries | +80 |
   | `domain.resolved` host equals the corporate `email_domain` or is a subdomain of it | name queries | +50 |
   | Exact case-insensitive `companyName` match | name queries | +40 |
   | `location.country` equals `country` | all | +10 |

   ≥ 80 → `resolved`; 50–79 → `needs_confirmation`; < 50 → `no_match`. Examples: exact domain + profile URL = 90 → `resolved`; name-only exact match + profile URL = 50 → `needs_confirmation` (e.g. "Acme" with no email domain/country); email domain + exact name + profile URL = 100 → `resolved`.
   **Invariant:** `status="no_match"` always returns `match: null`. For name queries scoring < 50, fall through to step 6 (candidates) instead of returning an empty candidate list.
8. **Optional verify (`verify=true`):** `enrichlayer_company_enrich(url=<linkedinUrl>, maxAgeSeconds=2592000)`. Confirm `websiteUrl` host matches `domain.resolved`; if not, downgrade to `needs_confirmation`. Use `profileImageUrl.linkedin` when the search gave no logo, and `meta.updatedAt` as `as_of`. Ask for no sections.
9. **Cache and emit.** `query` echoes the raw input unchanged; `normalized` and `kind` (`domain` or `name`) carry the step 2 result. Never fabricate signals or fields. `as_of` is `meta.updatedAt` when verified, else the call date.

## Output Format

| Query | Status | Company | Domain | Profile URL | Logo | Score | As of |
|---|---|---|---|---|---|---|---|
| Acme Robotics | resolved | Acme Robotics | acme.example | https://www.linkedin.com/company/acme-robotics | ✓ | 100 | 2026-12-02 |
| Zentrix | candidates | — | — | 5 candidates | — | — | 2026-12-15 |

`query` echoes the raw input unchanged (for joining back to form input); `normalized` is the step 2 value (e.g. `stripe.com` for `https://www.stripe.com/pricing`) and `kind` is `domain` or `name`.

```json
{
  "query": "Acme Robotics",
  "normalized": "acme robotics",
  "kind": "name",
  "status": "resolved",
  "match": { "name": "Acme Robotics", "domain": "acme.example", "profile_url": "https://www.linkedin.com/company/acme-robotics", "logo": "https://...", "country": "DE", "score": 100, "verified": false },
  "candidates": [],
  "candidate_details": [],
  "cached": false,
  "as_of": "2026-12-02",
  "credits_spent": 0
}
```

`status`: `resolved`, `needs_confirmation`, `candidates`, `no_match`, `not_triggered`, `error`.

After the table and JSON, add at most three one-line notes: the score breakdown, the credits (estimate vs summed `creditCost`), and any caveat (unverified, ties, missing logo). Do not repeat the logo-mirroring advice in each result.

## Error Handling

| Condition | Action |
|---|---|
| Missing key | Throw `ConfigurationError` before any cache or network access (deployment bug). |
| 400 | Bad input (empty or over-long `q`, malformed URL): return `status="error"` with `reason`; do not retry. |
| 401 | Bad key — log server-side, never leak the key to the client; the form accepts the typed value as free text. |
| 403 | Out of credits or no access — stop verify calls, report what finished; the form accepts the typed value as free text. |
| 404 (verify only, free) | Profile URL no longer resolves: drop `verified`, downgrade to `needs_confirmation`. Search tools return an empty list instead of 404 → `no_match` or candidates; cache negatives for 24 h. |
| 409 (verify only, free) | Stored profile older than `maxAgeSeconds`: keep the unverified result, or retry with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label `as_of` with that age. |
| 429 | Back off 1s/2s/4s; for interactive forms give up after 1 retry and accept free text. |
| 5xx | Retry once after 5s server-side; otherwise accept free text and re-resolve asynchronously. Every request aborts after 30 s; errors are not cached. |
| Empty/null match | Never invent a domain; return `no_match` or candidates. |
