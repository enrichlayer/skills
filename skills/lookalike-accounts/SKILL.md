---
name: lookalike-accounts
description: Finds and ranks lookalike accounts from 3-5 seed customer domains using Enrich Layer company resolution and LinkedIn similar-company overlap (ranked by multi-seed frequency), with boolean company search only as a fallback. Use when the user says "find companies like my best customers", "lookalike accounts", or "more accounts like these domains".
---

# Lookalike Accounts

Resolve your best customers, rank the companies their `similar_companies[]` graphs point to most often, and only fall back to firmographic search when the graph is thin — every lookalike carries explicit match reasons.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seed_domains` | Yes | — | 3–5 customer domains, e.g. `acme.com`. |
| `country` | No | Most common seed HQ country | ISO alpha-2 for the search step. |
| `max_results` | No | 15 | 1–25 lookalikes returned (fallback search fills only the gap). |
| `exclude_domains` | No | seeds | Existing customers to drop. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per run (S seeds, N results) |
|---|---|---|
| `enrich_credit_balance` | 0 | 1 |
| `enrich_company_lookup(enrich_profile="enrich")` | 2 + 1 enrich = 3 (charges on 200 even on null match) | 3 × S |
| `enrich_company_profile(categories="include", funding_data="include", use_cache="if-present")` | 3 (+1 if the `if-recent` default applies) | 3 × S |
| `enrich_company_search(enrich_profiles="enrich")` (fallback only) | 3 per URL + 1 per enriched result | 4 × G (G = gap to fill, 0 when the graph suffices) |

- Estimate ≈ `6 × S` when `similar_companies[]` yields enough candidates (5 seeds ≈ 30), plus `4 × G` for a fallback search (worst case 5 seeds, 15-result fallback ≈ 90). Live seed profiles return ~10 strong peers each, so the fallback is usually unnecessary. No `enrich_employee_count` calls are needed; if one is added, pass `use_cache="if-present"` and `coy_name_match="exclude"`. Mandatory `enrich_credit_balance` pre-flight; confirm with the user before any batch over 20 credits.
- Charge-on-null guard: `enrich_company_lookup` bills even when it returns no match — validate each domain format first and never retry a null domain with spelling guesses.
- Search returns a single page; use `next_token` only after re-confirming credits.

## Workflow

1. Normalise seed domains (lowercase, strip `www.`, protocol, paths) and deduplicate. Require 3–5.
2. `enrich_credit_balance`; show estimate; confirm if > 20.
3. For each seed: `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` → LinkedIn URL. Null → record "unresolved" and continue.
4. For each resolved seed: `enrich_company_profile(url=<linkedin_url>, categories="include", funding_data="include", use_cache="if-present")`. Capture `industry`, `specialities[]`, `categories`, `description`, `company_size`, `hq.country`, `similar_companies[]`, latest `funding_data[].funding_type`.
5. **Primary engine — similar-company graph.** Collect every `similar_companies[]` entry across seeds; key by normalized `link`; count how many seeds list each (multi-seed frequency) and keep its `name`, `industry`, `location` as returned. Drop seeds and `exclude_domains`. Rank by frequency (desc), then by trait matches below. Companies listed by ≥ 2 seeds are **strong graph lookalikes**.
6. Shared traits: most common `industry`; specialities shared by ≥ 2 seeds; 2–4 distinctive description keywords.
7. **Fallback only** — if the graph yields fewer than `max_results` candidates, quote `4 × G` credits, confirm, then `enrich_company_search(country=<country>, industry=<shared industry>, specialities=<shared>, description="kw1" OR "kw2", employee_count_min=<max(11, min seed size × 0.5)>, employee_count_max=<max seed size × 2>, page_size=<G>, enrich_profiles="enrich")`. The `employee_count_min` floor (never below 11) keeps 2–10 person shells out.
8. Merge: graph candidates first, fallback results fill remaining slots; dedupe by LinkedIn URL.
9. Score 0–100: graph frequency 15 pts per seed listing (max 60); same industry 15; shared specialities 5 each (max 10); headcount within seed band 10; same country 5. `similar_companies[]` entries return only `name`, `link`, `industry`, `location` — graph candidates that were not enriched show Size and specialities as `"n/a (not fetched)"` and score 0 on those components (never guessed). If the user budgets it, enrich the top candidates with `enrich_company_profile(url=<link>, use_cache="if-present")` (1 credit each, quoted first) to fill them. Search-only results carry `source: "search fallback"`. Each point source becomes a match reason.
10. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

| Rank | Company | LinkedIn | Industry | Size | Score | Match reasons | As of |
|---|---|---|---|---|---|---|---|

JSON:

```json
{"seeds": [{"domain": "", "linkedin_url": "", "status": "resolved|unresolved"}], "lookalikes": [{"rank": 1, "company": "", "linkedin_url": "", "score": 0, "seed_frequency": 2, "source": "similar_companies | search fallback", "company_size": "n/a (not fetched)", "specialities": "n/a (not fetched)", "match_reasons": ["listed as similar by 2 seeds", "same industry"], "as_of": "YYYY-MM-DD"}], "credits_used": 0}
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
| Thin graph (< `max_results` candidates) | Offer the `enrich_company_search` fallback with the `employee_count_min` floor; quote `4 × G` first. |
| Empty fallback search | Return graph lookalikes only; suggest dropping `specialities`. |
| `enrich_work_email` pending | Not used by this skill. |
