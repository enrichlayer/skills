---
name: lookalike-accounts
description: Finds and ranks lookalike accounts from 3-5 seed customer domains using free Enrich Layer domain resolution and the seeds' similarCompanies[] overlap (ranked by multi-seed frequency), verifying each finalist with a company profile; filtered firmographic search is not available on v3, so a thin graph is filled from a user-supplied candidate list instead. Use when the user says "find companies like my best customers", "lookalike accounts", or "more accounts like these domains".
---

# Lookalike Accounts

Resolve your best customers, rank the companies their `similarCompanies[]` lists point to most often, verify the finalists with a profile call, and score each with explicit match reasons. Filtered company search (industry, size, country) is not available on v3 yet: when the graph is thin, the skill scores a candidate list you supply instead of searching.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_domains` | Yes | — | 3–5 customer domains, e.g. `acme.example`. |
| `country` | No | Most common seed HQ country | Two-letter code; used for scoring only (no search on v3). |
| `max_results` | No | 15 | 1–25 lookalikes returned; also the number of finalists verified. |
| `exclude_domains` | No | seeds | Existing customers to drop. |
| `candidate_list` | No | — | Company names, domains or profile URLs (or a CSV/CRM export) to score when the graph yields fewer than `max_results`. Replaces filtered search. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (S seeds, F finalists) |
|---|---|---|
| `search_company_logos(q=<domain>)` | 0 | S + excluded domains + domains in `candidate_list` |
| `search_companies(q=<name>)` | 0 | names in `candidate_list` only |
| `get_company_profile(url=...)` (no sections) | 1 base; +9 when fetched live; 404 free | S + F |

- Estimate (stored copies): `S + F`. Default 5 seeds + 15 finalists = 20 credits; 3 seeds + 10 finalists = 13. Worst case if every profile has to be fetched live: +9 each (5 + 15 → 200).
- No sections are requested: `industries[]`, `specialties[]`, `categories[]`, `companySize`, `location` and `similarCompanies[]` come with the base profile. Do not add `funding`, `extra`, `exits` or `acquisitions`; the score does not use them.
- There is no credit-balance tool. Quote the estimate before the first paid call and wait for confirmation (the default run is more than five paid calls). Report the actual total as the sum of `creditCost`.
- Domain resolution is free and a 404 costs nothing, so an unresolved seed spends 0 credits. Never retry a miss with spelling guesses.

## Workflow

1. Normalise seed domains (lowercase, strip `www.`, protocol, paths) and deduplicate. Require 3–5; with fewer, ask for more before any call.
2. Resolve each seed: `search_company_logos(q="acme.example")` → keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. No exact match → mark "unresolved" and continue. Resolve `exclude_domains` the same way (free) so they can be dropped before any paid call.
3. Quote the estimate (`S + max_results` credits, stored-copy price, plus the live-fetch worst case) and wait for confirmation.
4. For each resolved seed: `get_company_profile(url=<linkedinUrl>)`. Capture the primary entry of `industries[]`, `specialties[]`, `categories[].name`, `description`, `companySize.range`, `location.country`, `similarCompanies[]`, `meta.updatedAt`. Continue only if ≥ 2 seeds resolved.
5. **Primary engine — similar-company graph.** Collect every `similarCompanies[]` entry across seeds; key by normalized `url` (strip trailing slash and `www.`); count how many seeds list each (multi-seed frequency) and keep its `name`, `industries[]` and `location.rawLocationString` as returned. Drop seeds and excluded URLs. Rank by frequency (desc). Companies listed by ≥ 2 seeds are **strong graph lookalikes**.
6. Shared traits: most common primary industry; specialties shared by ≥ 2 seeds; seed size band = lowest `companySize.range[0]` to highest `companySize.range[1]`; most common `location.country` (unless `country` is given).
7. **Thin graph.** If the graph yields fewer than `max_results` candidates, say: "Filtered company search is not available on v3 yet, so I can't search by industry, size or country." Offer two options and wait: (a) the user supplies a `candidate_list`; resolve it free with `search_company_logos` (domains) or `search_companies` (names; pick by domain, location and size, and say when several match) and add each as `source: "user list"`; or (b) return the graph lookalikes only. Do not build a search from guessed company names.
8. **Verify finalists.** `similarCompanies[]` entries are suggestions, not verified matches. Take the top F = min(`max_results`, candidates) and call `get_company_profile(url=<url>)` for each (quoted in step 3). Use the returned `industries[]`, `specialties[]`, `companySize.range`, `location.country`, `domain.resolved`. Drop any finalist whose `domain.resolved` is in `exclude_domains`. A 404 drops the candidate (free).
9. Score 0–100: graph frequency 15 pts per seed listing (max 60); same primary industry 15; shared specialties 5 each (max 10); `companySize.range` overlaps the seed band 10; same country 5. A field missing from the profile is "not on file" and scores 0 on that component (never guessed). Each point source becomes a match reason.
10. Never fabricate signals or fields; stamp every row with the profile's `meta.updatedAt`.

## Output Format

| Rank | Company | Profile URL | Industry | Size | Score | Match reasons | As of |
|---|---|---|---|---|---|---|---|

JSON:

```json
{"seeds": [{"domain": "", "profile_url": "", "status": "resolved|unresolved|not found"}], "lookalikes": [{"rank": 1, "company": "", "profile_url": "", "domain": "", "score": 0, "seed_frequency": 2, "source": "similarCompanies | user list", "industry": "", "company_size": [11, 50], "specialties": [], "match_reasons": ["listed as similar by 2 seeds", "same industry"], "as_of": "YYYY-MM-DD"}], "not_available_on_v3": ["filtered company search"], "credits_estimated": 20, "credits_used": 0}
```

CSV: `rank,company,profile_url,domain,industry,company_size,score,match_reasons,as_of`

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the input once; otherwise skip and flag. Not charged. |
| 401 | Invalid key — reconnect the MCP server. |
| 403 | Out of credits or no access — stop and return lookalikes scored so far with the credits used. |
| 404 | Profile not found (free) — drop that seed or candidate and note it. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh copy — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the row with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then skip and flag. Not charged. |
| No exact domain match | Seed marked unresolved (0 credits); continue if ≥ 2 seeds resolved, else stop. |
| Thin graph (< `max_results` candidates) | State that filtered search is not on v3 yet; ask for a `candidate_list` or return graph results only. |
