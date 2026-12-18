# Sector Landscape

Market maps from a sector phrase and a few companies you already know: the skill proposes 4–6 sub-categories, verifies your seed companies, expands each segment through Enrich Layer's similar companies, adds logos and funding, and outputs Markdown tables plus one HTML grid (inline CSS; logos load remotely, with initials as fallback).

## Example prompts

- "Map the AI code review tools landscape. Seeds: reviewly.example for PR review, diffwise.example for static analysis."
- "Market map of European B2B payments infrastructure from this CSV of companies."
- "Who are the players in vertical SaaS for dental clinics? Start from acme.example and give me an HTML grid."

## Credit estimate

~70 credits for 5 sub-categories × 6 companies (2 seeds + 4 similar-company candidates each): one company profile with funding per company at up to 2 credits from stored copies, plus about 1 credit per seed to read its full similar-companies list. Worst case ~340 if every profile must be fetched live (+9 each). Name and domain resolution and logos are free; misses are free. The estimate is confirmed before running and the actual total is reported at the end.

## On v3

Works: seed verification, similar-company expansion, funding, logos, HQ and size filters, the HTML grid. Needs your input: v3 has no sector or filtered company search, so you supply 1–3 seed companies per segment, and there is no market-size count.

## Output preview

**Sub-category: Automated PR review**

| Company | Founded | Employees | Total raised (sum of rounds) | Last round | Source | As of |
|---|---|---|---|---|---|---|
| Reviewly | 2021 | 48 | $14,000,000 | Series A (2025-06) | seed | 2026-12-15 |
| Diffwise | 2022 | 19 | not on file | — | similar (via Reviewly) | 2026-12-15 |

`sector-landscape.html` renders one card per sub-category with logo tiles.
