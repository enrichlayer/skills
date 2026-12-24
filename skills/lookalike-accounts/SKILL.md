---
name: lookalike-accounts
description: Finds and ranks lookalike accounts from 1-5 seed companies (names or domains) using free Enrich Layer domain resolution and the seeds' similarCompanies[] overlap (ranked by multi-seed frequency), verifying each finalist with a company profile; filtered firmographic search is not available on v3, so a thin graph is filled from a user-supplied candidate list instead. Use when the user says "find companies like my best customers", "find me 10 companies like [company]", "lookalike accounts", or "more accounts like these domains".
---

# Lookalike Accounts

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Resolve your best customers, rank the companies their `similarCompanies[]` lists point to most often, verify the finalists with a profile call, and score each with explicit match reasons. Filtered company search (industry, size, country) is not available on v3 yet: when the graph is thin, the skill scores a candidate list you supply instead of searching.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_domains` | Yes | — | 1–5 companies as domains or names, e.g. `acme.example`. One is enough ("companies like Acme"); 3–5 give a sharper ranking. |
| `country` | No | HQ country shared by ≥ 2 seeds (step 6) | Two-letter code; used for scoring only (no search on v3). |
| `max_results` | No | 15 | 1–25 lookalikes returned; also the number of finalists verified. |
| `exclude_domains` | No | seeds | Existing customers to drop. |
| `candidate_list` | No | — | Company names, domains or profile URLs (or a CSV/CRM export) to score when the graph yields fewer than `max_results`. Replaces filtered search. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (S seeds, F finalists) |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | S + excluded domains + domains in `candidate_list` |
| `enrichlayer_company_search(q=<name>)` | 0 | names in `candidate_list` only |
| `enrichlayer_company_enrich(url=...)` (no sections) | 1 base; +9 when fetched live; 404 free | S + F |

- Estimate (stored copies): `S + F`. Default 5 seeds + 15 finalists = 20 credits; 3 seeds + 10 finalists = 13. Worst case if every profile has to be fetched live: +9 each (5 + 15 → 200).
- No sections are requested: `industries[]`, `specialties[]`, `categories[]`, `companySize`, `location` and `similarCompanies[]` come with the base profile. Do not add `funding`, `extra`, `exits` or `acquisitions`; the score does not use them.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate before the first paid call and wait for confirmation (the default run is more than five paid calls). Report the actual total as the sum of `creditCost`.
- **Pre-approved cap.** If the user pre-approves a cap, still print the estimate and the worst case, then proceed without waiting; if the worst case exceeds the cap, say so in the quote. Keep a running sum of `creditCost` and stop before the next profile call if sum + 10 would exceed the cap, returning the rows scored so far and the calls skipped.
- Domain resolution is free and a 404 costs nothing, so an unresolved seed spends 0 credits. Never retry a miss with spelling guesses.

## Workflow

1. Normalise seed domains (lowercase, strip `www.`, protocol, paths) and deduplicate. Accept 1–5 and never ask for more seeds before running; with one seed, say once that more seeds sharpen the ranking. A seed given as a company name is resolved the same way as a domain in step 2, keeping the match with that exact name (highest `employeeCount` when several share it).
2. Resolve each seed: `enrichlayer_company_logo_search(q="acme.example")` → keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. If several matches share the exact domain, take the one with the highest `employeeCount` and note the alternative in one line. No exact match → mark "unresolved" and continue. Resolve `exclude_domains` the same way (free) so they can be dropped before any paid call.
3. Quote the estimate (`S + max_results` credits, stored-copy price, plus the live-fetch worst case) and wait for confirmation (or apply the pre-approved cap rule).
4. For each resolved seed: `enrichlayer_company_enrich(url=<linkedinUrl>)`. Capture the primary entry of `industries[]`, `specialties[]`, `categories[].name`, `description`, `companySize.range`, `location.country`, `similarCompanies[]`, `meta.updatedAt`. Continue if at least one seed resolved. With one resolved seed, every candidate has frequency 1/1, the seed's own specialties count as the shared specialties, and its `location.country` is the seed country.
5. **Primary engine — similar-company graph.** Collect every `similarCompanies[]` entry across seeds; key by normalized `url` (strip trailing slash and `www.`); count how many seeds list each (multi-seed frequency) and keep its `name`, `industries[]` and `location.rawLocationString` as returned. Drop seeds and excluded URLs. Rank by frequency (desc). Companies listed by ≥ 2 seeds are **strong graph lookalikes**.
6. Shared traits:
   - Seed industry: most common primary industry.
   - Shared specialties: specialties on ≥ 2 seeds. Compare after normalising: lowercase and strip everything except letters and digits (`E-commerce` = `ecommerce`). No synonym or semantic matching beyond that.
   - Seed size band: lowest `companySize.range[0]` to highest `companySize.range[1]`. A missing or null `range[1]` means open-ended (10,001+); the band then has no upper limit.
   - Seed country: `country` if given; else the `location.country` shared by the most seeds, if ≥ 2 seeds share it and no other country ties. Otherwise there is no seed country: award 0 country points to every row, say so in one line, and offer to re-score with a `country` input. Never break the tie by seed order.
7. **Thin graph.** If the graph yields fewer than `max_results` candidates, say: "Filtered company search is not available on v3 yet, so I can't search by industry, size or country." Offer two options and wait: (a) the user supplies a `candidate_list`; resolve it free with `enrichlayer_company_logo_search` (domains) or `enrichlayer_company_search` (names; pick by domain, location and size, and say when several match) and add each as `source: "user list"`; or (b) return the graph lookalikes only. Do not build a search from guessed company names.
8. **Verify finalists.** `similarCompanies[]` entries are suggestions, not verified matches. Take the top F = min(`max_results`, candidates) and call `enrichlayer_company_enrich(url=<url>)` for each (quoted in step 3). Use the returned `industries[]`, `specialties[]`, `companySize.range`, `location.country`, `domain.resolved`. Drop any finalist whose `domain.resolved` is in `exclude_domains`. A 404 drops the candidate (free).
9. Score 0–100:
   - Graph frequency: `round(60 × listing seeds / resolved seeds)` (listed by all seeds = 60; user-list rows = 0).
   - Industry: 15 if the candidate's primary industry equals the seed industry; 8 if the seed industry appears anywhere in its `industries[]` (reason: "seed industry listed as secondary").
   - Specialties: 5 per shared specialty, normalised as in step 6 (max 10). Show the candidate's own spelling in the reason.
   - Size: 10 if the candidate's `companySize.range` intersects the seed band; treat null upper bounds as infinity.
   - Country: 5 if `location.country` equals the seed country (0 for all when there is none).

   A field missing from the profile is "not on file" and scores 0 on that component (never guessed). Each point source becomes a match reason. **Sort** by seed frequency desc, then score desc, then company name.
10. Never fabricate signals or fields; stamp every row with the profile's `meta.updatedAt`.

## Output Format

Default deliverable: the table plus a notes block of at most 5 lines (seed traits, ties/caveats, credits estimated vs used, v3 gaps). Emit JSON or CSV only when asked.

| Rank | Company | Domain | HQ | Profile URL | Industry | Size | Seeds | Score | Match reasons | As of |
|---|---|---|---|---|---|---|---|---|---|---|

`Seeds` shows listing seeds / resolved seeds (e.g. `3/3`).

JSON (on request):

```json
{"seeds": [{"domain": "", "profile_url": "", "status": "resolved|unresolved|not found"}], "lookalikes": [{"rank": 1, "company": "", "profile_url": "", "domain": "", "hq_country": "", "score": 0, "seed_frequency": 2, "source": "similarCompanies | user list", "industry": "", "company_size": [11, 50], "shared_specialties": [], "match_reasons": ["listed as similar by 2 seeds", "same industry"], "as_of": "YYYY-MM-DD"}], "not_available_on_v3": ["filtered company search"], "credits_estimated": 20, "credits_used": 0}
```

`shared_specialties` contains only specialties shared with ≥ 2 seeds; an empty list means no overlap, not an empty profile.

CSV (on request): `rank,company,profile_url,domain,hq_country,industry,company_size,seed_frequency,score,shared_specialties,match_reasons,as_of`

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
