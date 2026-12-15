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
| Output path | No | `sector-landscape.html` | |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Params | Cost |
|---|---|---|
| `enrich_credit_balance` | — | 0 |
| `enrich_company_search` | `description`, `industry`, `specialities`, `country`, `enrich_profiles="enrich"`, `page_size` | 4 per result (3 + 1 enrich) |
| `enrich_company_profile` | `url`, `funding_data="include"` | 2 each with `use_cache="if-present"`; 3 when the `if-recent` default applies (expansion candidates and funding refresh) |
| `enrich_company_picture` | `company_profile_url` | 0 |

**Estimate (5 sub-categories × 6 results, 3 expansions each):** search 120 + expansion profiles 30 = **~150 credits** (~165 when the `use_cache="if-recent"` default adds 1 per profile; pass `use_cache="if-present"` to avoid it). Pre-flight `enrich_credit_balance`, quote, confirm. Search results are not cursor-paged automatically; only use `next_token` if the user asks for more.

## Workflow

1. Propose 4–6 mutually exclusive sub-categories with a one-line definition and 2–4 search keywords each. Let the user edit them before spending credits.
2. Pre-flight `enrich_credit_balance`; quote; confirm.
3. Per sub-category: `enrich_company_search(description="<keyword phrase>", industry=<optional>, specialities=<optional>, country=<optional>, enrich_profiles="enrich", page_size="6")`. `description` and `specialities` accept regex-style patterns; keep them simple (e.g. `code review|pull request`).
4. Assign each result to exactly one sub-category; dedupe by profile URL; drop results whose description clearly doesn't fit (say why).
5. Expansion: from each kept profile's `similar_companies[]`, pick up to 3 unseen candidates per sub-category whose name/industry fit, then `enrich_company_profile(url=..., funding_data="include")` to confirm fit and get funding. Reject non-fits.
6. Logos: `enrich_company_picture(company_profile_url=...)` for every kept company (0 credits). Missing logo → initials tile.
7. Funding: total raised = sum of `funding_data[].money_raised`; last round type and date. If the search profile lacked `funding_data`, report "—" rather than spending more unless the user asks.
8. Per sub-category summary: count, median employees, total funding, most recent round.
9. Build the HTML: a single file with inline CSS only (no CDN, no external fonts), a responsive CSS grid with one card per sub-category, each containing company tiles (logo `<img>` pointing at the returned picture URL or initials, name, employees, total raised). Header shows sector, geography, and `as_of`. HTML-escape all text.

Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Per sub-category Markdown table:

| Company | Founded | Employees | Total raised | Last round (date) | Source (search/similar) | As of |
|---|---|---|---|---|---|---|

Plus `sector-landscape.html` and JSON:

```json
{"as_of": "YYYY-MM-DD", "sector": "", "geography": "", "subcategories": [{"name": "", "definition": "", "keywords": [], "companies": [{"name": "", "url": "", "logo_url": "", "founded_year": 0, "employees": 0, "total_raised_usd": null, "last_round": {"type": "", "date": ""}, "source": "search|similar"}]}]}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — stop; ask to reconnect. |
| 403 | Out of credits — stop; render the map with completed sub-categories, marked partial. |
| 404 | Profile/picture missing — keep company, use initials tile. |
| 429 | Back off 2s/4s/8s; continue. |
| 503 | Retry once; skip that company with a note. |
| Empty sub-category | Show it as empty with the keywords tried; suggest alternatives — never pad with invented companies. |
