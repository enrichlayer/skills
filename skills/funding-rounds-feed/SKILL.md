---
name: funding-rounds-feed
description: Builds a dated, round-by-round funding feed — one row per round with stage, amount, and cleaned investor syndicate — for a market (date window, industry, location, total-raised floor) or for a watchlist of companies, with 0-credit stage, round-size, and investor post-filters plus a most-active-investors rollup. Use when asked for "funding rounds in <sector/country>", "who raised a Series A between <dates>", "deals that <investor> did", "recent rounds at these companies", or a "funding feed".
---

# Funding Rounds Feed

Turn Enrich Layer company funding records into a deal feed: every row is one funding round (company, stage, amount, date, investors), not one company. Two modes:

- **Market mode** — finds companies through `enrich_company_search` funding filters, then reads each company's round history. The funding search index lags live profiles by about 12 months, so market mode is reliable for windows that end ≥ 12 months ago.
- **Watchlist mode** — reads round history for a list of companies you name. Profiles are live, so this is the way to see rounds from the last 12 months.

Stage, round size, and investor are **post-filters** applied to the returned `funding_data[]` (0 credits): the search API cannot filter by stage, by a single round's size, or by investor.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | No | `market` | `market` or `watchlist`. |
| `window_start` / `window_end` | Yes | — | `YYYY-MM-DD`. Rounds are kept only when `announced_date` falls inside. |
| `industry` | Market | — | Maps to `industry` on `enrich_company_search`. |
| `country` | Market | — | ISO alpha-2; also used as the `hq.country` post-filter. |
| `region` / `city` | No | — | Optional search filters; `city` is quoted when multi-word (`"San Francisco"`). |
| `stages` | No | all | e.g. `Seed`, `Series A`; matched against normalized `funding_type`. |
| `round_size_min` / `round_size_max` | No | — | USD, applied to the round's `money_raised`. |
| `investor` | No | — | Investor name; keeps only rounds whose cleaned `investor_list[]` contains it. |
| `companies` | Watchlist | — | 1–25 company profile URLs or domains. |
| `max_companies` | No | `"10"` | Market `page_size` per search page (quoted string, 1–100). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s behind charges) | Pre-flight. |
| `enrich_company_search` (`enrich_profiles` left at default `skip`) | 3 per URL returned; an empty result costs 0 | Market mode: companies that raised in the window. |
| `enrich_company_lookup(enrich_profile="skip")` | 2 (charged on 200 even on null) | Watchlist mode: resolve a domain to a profile URL. |
| `enrich_company_profile(funding_data="include", use_cache="if-present")` | 1 + 1 = 2 | Round history (`funding_data[]`) and `hq` per company. |

- **Market estimate:** `5 × C` (C = companies returned): `max_companies="10"` ≈ **50 credits per page**. Each further page (`next_token`) is quoted again before it runs.
- **Watchlist estimate:** `2 × N` (+ 2 per domain that needs resolving): 20 domains ≈ `20×2 + 20×2 = 80` credits.
- Quote the estimate after `enrich_credit_balance` and wait for confirmation before any paid call.

## Workflow

1. **Pre-flight.** `enrich_credit_balance()`; quote the estimate for the chosen mode; confirm. In market mode, if `window_end` is less than 12 months before today, warn up front: the funding-date search index lags about 12 months, so the newest part of the window will likely return nothing (at 0 credits). Offer watchlist mode for recent rounds.
2. **Collect companies.**
   - *Market:* `enrich_company_search(industry=<industry>, country=<country>, funding_raised_after=<window_start>, funding_raised_before=<window_end>, page_size="10")`, adding `region` / `city` when given. When `round_size_min` is set, also pass `funding_amount_min=<round_size_min>` as a quoted string — a company that raised a round of at least that size has raised at least that much in total. Never pass `round_size_max` as `funding_amount_max`: that filter is on total raised, so it would drop companies with an earlier larger round. Record `total_result_count` and `next_token`.
   - *Watchlist:* dedupe inputs; for domains, `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")` (charged on null — never retry a null; mark it "not found").
3. **Read round history.** `enrich_company_profile(url=<company url>, funding_data="include", use_cache="if-present")` per company.
   - Market mode: drop companies whose `hq.country` differs from `country` (the search `country` filter matches any office); list them in an excluded footnote.
   - Empty `funding_data[]` → list as "no funding on file".
4. **Build round rows** from each `funding_data[]` entry: `funding_type`, `money_raised` (`null` → `undisclosed`), `announced_date` (`{day, month, year}` → `YYYY-MM-DD`), `number_of_investor`, `investor_list[]`. A round with no `announced_date` is "undated" and never placed in the window.
   - Clean `investor_list[].name`: strip every Unicode format character (category `Cf`, e.g. U+FEFF, U+200E, U+200F); map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `GGV Capital`/`Notable Capital`); drop a suffix (`Capital`, `Partners`, `Ventures`, `Management`, `LLC`, `LP`) only when the stripped base key collides with another name in the same round, so distinct firms such as `Bain Capital` and `Bain Capital Ventures` stay separate; dedupe investors within each round. Type strictly from data: `organization` → `firm`, `person` → `angel`, `null` → `unknown`.
   - **Collapse duplicate rounds:** two rounds of the same company dated within 45 days with an identical cleaned investor set are one round (keep the earlier record).
   - An empty `investor_list[]` → `"investor list undisclosed"`; if `number_of_investor` is set, show it as the disclosed count.
5. **Apply post-filters (0 credits).**
   - Window: keep rows with `window_start ≤ announced_date ≤ window_end`.
   - Stage: compare lower-cased `funding_type` with spaces, hyphens, and underscores removed (`Series A`, `series_a`, `series-a` all match `seriesa`). Rounds with types outside the requested stages are counted in the footnote, not shown.
   - Round size: keep rows whose `money_raised` is within the bounds. Rows with an undisclosed amount are listed separately as "amount undisclosed — size filter not applied", never silently counted as in range.
   - Investor: normalize `investor` with the Step 4 alias rules and keep rows whose cleaned investor set contains it. State that this is limited to the scanned companies — Enrich Layer cannot search rounds by investor — so the result is a sample, not that investor's full deal list.
6. **Most-active investors rollup (0 credits).** Over the kept rows, count per normalized investor: rounds, distinct companies, and stages. Sort by rounds, then companies. Never infer lead investors: `investor_list[]` has no lead flag.
7. **Sort and stamp.** Sort rows by `announced_date` descending. Header line: "N rounds from M companies (of `total_result_count` search matches)". Stamp the run date and say which mode produced the rows. Offer the next page (`next_token`) with its own quote. Never invent round amounts, valuations, lead investors, or round IDs.

## Output Format

```markdown
## Funding Rounds Feed — US fintech, 2024-07-01 → 2025-06-30 — market mode — run 2026-12-17
Credits: quoted 50, spent 48 · 12 rounds from 9 companies (of 214 search matches)

| Date | Company | Stage | Amount (USD) | Investors (type) | Profile |
|---|---|---|---|---|---|
| 2025-06-12 | Acme | Series A | 14,000,000 | Example Ventures (firm), Jordan Example (angel) | https://www.linkedin.com/company/acme-example |
| 2025-03-02 | Globex | Seed | undisclosed | investor list undisclosed | https://www.linkedin.com/company/globex-example |

### Most active investors in this feed
| Investor | Type | Rounds | Companies | Stages |
|---|---|---|---|---|
| Example Ventures | firm | 3 | 3 | Seed, Series A |

Excluded: Initech — HQ GB (outside US); Hooli — no funding on file; 4 rounds outside requested stages; 2 undated rounds.
Note: rounds announced in the last ~12 months are under-represented in market mode (search index lag); use watchlist mode for them.
```

JSON:

```json
[{"announced_date": "YYYY-MM-DD", "company": "", "linkedin_url": "", "funding_type": "", "money_raised": null, "amount_label": "disclosed | undisclosed", "number_of_investor": null, "investors": [{"name": "", "type": "firm|angel|unknown", "linkedin_profile_url": null}], "mode": "market|watchlist", "as_of": "YYYY-MM-DD"}]
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop and return the rows built so far with credits spent. |
| 404 / null lookup | Mark the company "not found" (lookup credits may still be charged); do not retry. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once after a pause, then mark the company "temporarily unavailable". |
| Empty market search | Report "index lag possible", not "no rounds": suggest moving `window_end` back to at least 12 months ago, widening the industry or location, or switching to watchlist mode. |
| `hq.country` differs from `country` | Drop from the feed; list in the excluded footnote. |
| Empty `funding_data[]` | "no funding on file"; never report `0` rounds as fact. |
| Round without `announced_date` | List as "undated"; exclude from the window. |
| Empty `investor_list[]` | `"investor list undisclosed"`; never guess investors. |
| `investor` matches no kept round | Say so, state how many companies were scanned, and show the unfiltered feed. |
