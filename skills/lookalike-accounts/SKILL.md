---
name: lookalike-accounts
description: Finds and ranks lookalike accounts from 3-5 seed customer domains using Enrich Layer company resolution, LinkedIn similar-company overlap, and boolean company search. Use when the user says "find companies like my best customers", "lookalike accounts", or "more accounts like these domains".
---

# Lookalike Accounts

Resolve your best customers, find where their similar-company graphs and firmographics overlap, and rank lookalikes with explicit match reasons.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_domains` | Yes | — | 3–5 customer domains, e.g. `acme.com`. |
| `country` | No | Most common seed HQ country | ISO alpha-2 for the search step. |
| `max_results` | No | 15 | 1–25 search results. |
| `exclude_domains` | No | seeds | Existing customers to drop. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run (S seeds, N results) |
|---|---|---|
| `enrich_credit_balance` | 0 | 1 |
| `enrich_company_lookup(enrich_profile="enrich")` | 2 (charges on 200 even on null match) | 2 × S (+ enrich cost per profile) |
| `enrich_company_profile(categories="include", funding_data="include")` | 3 | 3 × S |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × N |

- Estimate ≈ `6 × S + 4 × N` (5 seeds, 15 results ≈ 90). Mandatory `enrich_credit_balance` pre-flight; confirm with the user before any batch over 20 credits.
- Charge-on-null guard: `enrich_company_lookup` bills even when it returns no match — validate each domain format first and never retry a null domain with spelling guesses.
- Search returns a single page; use `next_token` only after re-confirming credits.

## Workflow

1. Normalise seed domains (lowercase, strip `www.`, protocol, paths) and deduplicate. Require 3–5.
2. `enrich_credit_balance`; show estimate; confirm if > 20.
3. For each seed: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → LinkedIn URL. Null → record "unresolved" and continue.
4. For each resolved seed: `enrich_company_profile(url=<linkedin_url>, categories="include", funding_data="include")`. Capture `industry`, `specialities[]`, `categories`, `description`, `company_size`, `hq.country`, `similar_companies[]`, latest `funding_data[].funding_type`.
5. Overlap graph: count how many seeds list each `similar_companies[].link`. Companies listed by ≥ 2 seeds are **graph lookalikes**.
6. Shared traits: most common `industry`; specialities shared by ≥ 2 seeds; 2–4 distinctive description keywords. Build boolean `description` = `"kw1" OR "kw2"` and `specialities` from shared terms.
7. `enrich_company_search(country, industry=<shared industry>, specialities=<shared>, description=<boolean>, employee_count_min=<min seed size × 0.5>, employee_count_max=<max seed size × 2>, page_size=max_results, enrich_profiles="enrich")`.
8. Merge graph lookalikes + search results; drop seeds and `exclude_domains`.
9. Score 0–100: graph overlap 15 pts per seed listing (max 45); same industry 20; shared specialities 5 each (max 20); headcount within seed band 10; same country 5. Each point source becomes a match reason.
10. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Company | LinkedIn | Industry | Size | Score | Match reasons | As of |
|---|---|---|---|---|---|---|---|

JSON:

```json
{"seeds": [{"domain": "", "linkedin_url": "", "status": "resolved|unresolved"}], "lookalikes": [{"rank": 1, "company": "", "linkedin_url": "", "score": 0, "match_reasons": ["listed as similar by 2 seeds", "shared speciality: invoicing"], "as_of": "YYYY-MM-DD"}], "credits_used": 0}
```

CSV: `rank,company,linkedin_url,industry,company_size,score,match_reasons,as_of`

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect MCP server. |
| 403 | Insufficient credits — return lookalikes scored so far. |
| 404 | Profile not found — drop that seed and note it. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; then skip and flag. |
| Null lookup | Seed marked unresolved (2 credits spent); continue if ≥ 2 seeds resolved, else stop. |
| Empty search | Fall back to graph lookalikes only; suggest dropping `specialities`. |
| `enrich_work_email` pending | Not used by this skill. |
