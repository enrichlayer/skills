---
name: sector-landscape
description: Map a market sector into 4–6 sub-categories and populate each with real companies, logos, and funding from Enrich Layer, delivered as Markdown tables plus a self-contained HTML landscape grid. Use when asked to "map the <sector> landscape", "market map of", or "who are the players in <space>".
---

# Sector Landscape

Turn a sector phrase into a structured, sourced market map with logos and funding, ready to share as one offline HTML file.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Sector phrase | Yes | — | e.g. "AI code review tools" |
| Sub-categories | No | auto (4–6) | User may supply or edit before searching |
| Geography | No | global | `country` (ISO-2) / `region` |
| Companies per sub-category | No | 6 | `page_size` per search |
| Similar-company expansion | No | on, ≤ 3 per sub-category | From `similar_companies[]` |
| Minimum employees | No | `11` | `employee_count_min` floor on every search so 2–10 person shells never appear as examples (lower only if the user wants pre-seed players). |
| Output path | No | `sector-landscape.html` | |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrich_credit_balance` | — | 0 |
| `enrich_company_search` | `description`, `industry`, `specialities`, `country`, `employee_count_min`, `enrich_profiles="enrich"`, `page_size` | 4 per result (3 + 1 enrich); `total_result_count` gives market size at no extra cost |
| `enrich_company_profile` | `url`, `funding_data="include"`, `extra="include"`, `use_cache="if-present"` | 3 each (funding verification for every kept company and expansion candidate) |
| `enrich_employee_count` | not used by default; if added, `use_cache="if-present"`, `coy_name_match="exclude"` | 1 |
| `enrich_company_picture` | `company_profile_url` | 0 |

**Estimate (5 sub-categories × 6 results, 3 expansions each):** search 120 + funding-verification profiles (30 + 15) × 3 = 135 → **~255 credits**. Always pass `use_cache="if-present"` (the `if-recent` default adds 1 per profile). Pre-flight `enrich_credit_balance`, quote, confirm. Search results are not cursor-paged automatically; only use `next_token` if the user asks for more.

## Workflow

1. Propose 4–6 mutually exclusive sub-categories with a one-line definition and 2–4 search keywords each. Let the user edit them before spending credits.
2. Pre-flight `enrich_credit_balance`; quote; confirm.
3. Per sub-category: `enrich_company_search(description="<keyword phrase>", industry=<optional>, specialities=<optional>, country=<optional>, employee_count_min="11", enrich_profiles="enrich", page_size="6")`. Record `total_result_count` per sub-category as the market-size figure (state the filters it reflects). `description` and `specialities` take unquoted Boolean search: uppercase `OR`/`AND`/`NOT` with multi-word terms grouped in parentheses, e.g. `(code AND review) OR (pull AND request)` — no regex and no quoted phrases.
4. Assign each result to exactly one sub-category; dedupe by profile URL; drop results whose description clearly doesn't fit (say why). **HQ filter when `country` is set:** search `country` matches any office, so drop results whose enriched `hq.country` differs from `country` (0 extra credits; list them as "HQ outside <country>"). Apply the same check to expansion candidates in step 5.
5. Expansion: from each kept profile's `similar_companies[]`, pick up to 3 unseen candidates per sub-category whose name/industry fit, then `enrich_company_profile(url=..., funding_data="include", extra="include", use_cache="if-present")` to confirm fit and get funding. Reject non-fits and companies below the employee floor.
6. Logos: `enrich_company_picture(company_profile_url=...)` for every kept company (0 credits). Missing logo → initials tile.
7. Funding: verify every kept search result with `enrich_company_profile(url=..., funding_data="include", extra="include", use_cache="if-present")` (search results can carry empty `funding_data[]`). Total raised = `extra.total_funding_amount` first; only if missing, sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed rounds)"` (individual rounds are often `null`). Last round type and date. No funding on file → "not on file", never 0.
8. Per sub-category summary: `total_result_count` — labelled **"companies with a presence in <country>"** when `country` is set (it counts any office, not HQ), or "companies matching" when global — count shown, median employees, total funding, most recent round.
9. Build the HTML: a single file with inline CSS only (no CDN, no external fonts), a responsive CSS grid with one card per sub-category, each containing company tiles (logo `<img>` pointing at the returned picture URL or initials, name, employees, total raised). Header shows sector, geography, and `as_of`. HTML-escape all text.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Per sub-category Markdown table:

| Company | Founded | Employees | Total raised | Last round (date) | Source (search/similar) | As of |
|---|---|---|---|---|---|---|

Plus `sector-landscape.html` and JSON:

```json
{"as_of": "YYYY-MM-DD", "sector": "", "geography": "", "subcategories": [{"name": "", "definition": "", "keywords": [], "total_result_count": 0, "companies": [{"name": "", "url": "", "logo_url": "", "founded_year": 0, "employees": 0, "total_raised_usd": null, "total_raised_source": "extra.total_funding_amount | partial (N undisclosed rounds) | not on file", "last_round": {"type": "", "date": ""}, "source": "search|similar"}]}]}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits — stop; render the map with completed sub-categories, marked partial. |
| 404 | Profile/picture missing — keep company, use initials tile. |
| 429 | Back off 2s/4s/8s; continue. |
| 503 | Retry once; skip that company with a note. |
| Shell company / empty `funding_data[]` | Drop if under the employee floor; otherwise show funding as "not on file". |
| Empty sub-category | Show it as empty with the keywords tried; suggest alternatives — never pad with invented companies. |
