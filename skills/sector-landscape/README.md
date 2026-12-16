# Sector Landscape

Market maps from a single phrase: the skill proposes 4–6 sub-categories, finds real companies for each with Enrich Layer company search, expands via similar companies, adds free logos and funding, and outputs Markdown tables plus one offline HTML grid.

## Example prompts

- "Map the AI code review tools landscape."
- "Market map of European B2B payments infrastructure."
- "Who are the players in vertical SaaS for dental clinics? Give me an HTML grid."

## Credit estimate

~255 credits for 5 sub-categories × 6 companies with 3 similar-company expansions each: search 120 (with an `employee_count_min` floor of 11 so tiny shells stay out; `total_result_count` sizes each segment for free — shown as "companies with a presence in <country>" when a country is set, because it counts any office, not HQ; companies headquartered elsewhere are dropped from the map) plus a 3-credit funding check per company via `enrich_company_profile` (`extra.total_funding_amount` first). Logos are free. Confirmed before running.

## Output preview

**Sub-category: Automated PR review**

| Company | Founded | Employees | Total raised | Last round | Source | As of |
|---|---|---|---|---|---|---|
| Reviewly | 2021 | 48 | $14,000,000 | Series A (2025-06) | search | 2026-12-15 |
| Diffwise | 2022 | 19 | not on file | — | similar | 2026-12-15 |

`sector-landscape.html` renders one card per sub-category with logo tiles.
