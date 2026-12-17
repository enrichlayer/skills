---
name: funding-rounds-feed
description: Builds a dated, round-by-round funding feed — one row per round with stage, amount, and cleaned investor syndicate — for a market (date window, industry, location, total-raised floor) or for a watchlist of companies, with 0-credit stage, round-size, and investor post-filters plus a most-active-investors rollup. Use when asked for "funding rounds in <sector/country>", "who raised a Series A between <dates>", "deals that <investor> did", "recent rounds at these companies", or a "funding feed".
---

# Funding Rounds Feed

Turn Enrich Layer company funding records into a deal feed: every row is one funding round (company, stage, amount, date, investors), not one company. Two modes:

- **Market mode** — finds companies through `enrich_company_search` funding filters, then reads each company's round history. The funding search index lags live profiles by about 12 months, so market mode is reliable for windows that end ≥ 12 months ago. Search cannot filter by stage, so an early-stage ask returns mostly later-stage companies unless you narrow the cohort (see `founded_after_year` / `total_raised_max`).
- **Watchlist mode** — reads round history for a list of companies you name. Profiles are live (rounds from the last few months were present when tested), so this is the way to see recent rounds.

Stage, round size, and investor are **post-filters** applied to the returned `funding_data[]` (0 credits): the search API cannot filter by stage, by a single round's size, or by investor.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | No | `market` | `market` or `watchlist`. |
| `window_start` / `window_end` | Yes | — | `YYYY-MM-DD`. Rounds are kept only when `announced_date` falls inside. |
| `industry` | Market | — | Maps to `industry` on `enrich_company_search`; it matches broadly (a `Financial Services` search also returned profiles labelled `Banking`, `Capital Markets`, and `Software Development`). |
| `country` | Market | — | ISO alpha-2; also used as the `hq.country` post-filter. |
| `region` / `city` | No | — | Optional search filters; `city` is quoted when multi-word (`"San Francisco"`). |
| `founded_after_year` | No | — | Market-mode cohort narrowing for early-stage asks (passed as a quoted string). Labelled trade-off: drops older companies that raised early rounds late. |
| `total_raised_max` | No | — | Market-mode cohort narrowing, passed as `funding_amount_max` (a cap on **total** raised, not on one round). Labelled trade-off: drops companies whose later rounds pushed their total above the cap. |
| `stages` | No | all | e.g. `Seed`, `Series A`; matched against the stage bucket from Step 5. |
| `round_size_min` / `round_size_max` | No | — | USD, applied to the round's `money_raised`. |
| `investor` | No | — | Investor name; keeps only rounds whose cleaned `investor_list[]` contains it. |
| `companies` | Watchlist | — | 1–25 company profile URLs or domains. |
| `max_companies` | No | `"10"` | Market `page_size` per search page (quoted string, 1–100). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight only. The balance is account-wide and can move from other users of the same key, so it cannot measure one run's spend. |
| `enrich_company_search` (`enrich_profiles` left at default `skip`) | 3 per URL returned; an empty result costs 0 | Market mode: companies that raised in the window. |
| `enrich_company_lookup(enrich_profile="skip")` | 2 (charged on 200 even on null) | Watchlist mode: resolve a domain to a profile URL (returns only `url`). |
| `enrich_company_profile(funding_data="include", use_cache="if-present")` | 1 + 1 = 2 | Round history (`funding_data[]`), `name`, `website`, and `hq` per company. |

- **Market estimate:** `5 × C` (C = companies returned): `max_companies="10"` ≈ **50 credits per page**. Each further page is quoted again before it runs. Expect few early-stage rows per page in a broad market (a live US Financial Services page of 10 gave 1 Seed/Series A round without the stage-family fix, 4 with it) — say so when quoting.
- **Watchlist estimate:** `2 × N` (+ 2 per domain that needs resolving): 4 domains = `4×2 + 4×2 = 16` credits.
- Quote the estimate after `enrich_credit_balance` and wait for confirmation before any paid call. Report **spent** as the sum of each call's charged credits (the MCP server appends `Credits charged for this call: N`), never as a balance difference.
- Profile responses are large (67–212 KB, mostly `updates[]` and `similar_companies`) and `funding_data` comes near the end. If your client truncates tool output, read `funding_data` from the full response and check that it is the company you asked for (its `name` / `website`) before using it; never conclude "no funding on file" from a truncated response.

## Workflow

1. **Pre-flight.** `enrich_credit_balance()`; quote the estimate for the chosen mode; confirm. In market mode, if `window_end` is less than 12 months before today, warn up front: the funding-date search index lags about 12 months, so the newest part of the window will likely return nothing (at 0 credits). Offer watchlist mode for recent rounds. If `stages` are only early stages (Pre-Seed, Seed, Series A) and neither `founded_after_year` nor `total_raised_max` is set, say that most results will be later-stage companies and offer those two narrowing inputs with their trade-offs.
2. **Collect companies.**
   - *Market:* `enrich_company_search(industry=<industry>, country=<country>, funding_raised_after=<window_start>, funding_raised_before=<window_end>, page_size="10")`, adding `region` / `city`, `founded_after_year`, and `funding_amount_max=<total_raised_max>` when given. When `round_size_min` is set, also pass `funding_amount_min=<round_size_min>` as a quoted string — a company that raised a round of at least that size has raised at least that much in total. Never pass `round_size_max` as `funding_amount_max`: that filter is on total raised. Each result is `{linkedin_profile_url, profile: null, last_updated: null}`. Record `total_result_count`; the next page is a full `next_page` URL — take its `next_token` query parameter and call `enrich_company_search` again with the same filters plus `next_token`.
   - *Watchlist:* dedupe inputs; for domains, `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")` (charged on null — never retry a null; mark it "not found").
3. **Read round history.** `enrich_company_profile(url=<company url>, funding_data="include", use_cache="if-present")` per company.
   - Watchlist identity check: parse the profile `website` (it may lack a scheme, e.g. `www.bilt.com`, or use mixed case, e.g. `SoFi.com`): lower-case it, add `https://` when missing, take the host, drop `www.`, and compare suffix-safely with the input domain (`host === domain || host.endsWith("." + domain)`). If the website matches but `name` does not resemble the domain (its match key — lower-case, no spaces or punctuation — neither contains nor is contained in the domain's first label) (a renamed or re-used page was seen live: `cursor.com` → a profile named `Grok Build` with `website: http://cursor.com`), keep it and flag "name mismatch: <name>". If the website does not match, mark "lookup mismatch" and exclude it.
   - Market mode: drop companies whose `hq.country` differs from `country` (the search `country` filter matches any office); list them in an excluded footnote. A null `hq.country` is "HQ unknown" — keep and flag it.
   - Empty `funding_data[]` → list as "no funding on file".
4. **Build round rows** from each `funding_data[]` entry: `funding_type` (shown as returned), `money_raised` (`null` → `undisclosed`), `announced_date` (`{day, month, year}` → `YYYY-MM-DD`), `number_of_investor`, `investor_list[]`. A round with `announced_date: null` is "undated" and never placed in the window (it appears only in the footnote, not in the JSON).
   - Clean `investor_list[].name`: strip every Unicode format character (category `Cf`, e.g. U+FEFF, U+200E, U+200F) and turn curly apostrophes into straight ones. Two names are the same investor only when (a) their match keys are equal — lower-case with spaces and punctuation removed, so `ConnectOne Bank` = `Connectonebank` and `Ontario Teachers’ Pension Plan` = `Ontario Teachers' Pension Plan` — or (b) they are a known alias pair, displayed as the first name: `Sequoia Capital`/`Sequoia`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `Coatue`/`Coatue Management`, `GGV Capital`/`Notable Capital`. Never strip suffixes such as `Capital`, `Ventures`, or `Management` to merge names: that merges distinct firms (`Bain Capital` / `Bain Capital Ventures`, `Sands Capital Ventures` / `Sands Capital Management`). Dedupe investors within each round. Type strictly from data: `organization` → `firm`, `person` → `angel`, `null` → `unknown`.
   - Investors listed: compare `number_of_investor` with the raw length of `investor_list[]` (before deduping names). Only when the list is non-empty and shorter, show "N of M listed" (live: Ramp Series G listed 19 of 28); never report a gap that comes from removing duplicate names. An empty `investor_list[]` → `"investor list undisclosed"` (with "M investors" when `number_of_investor` is set).
5. **Stage bucket** (used for the stage filter and the rollup; the raw `funding_type` is always shown). `funding_type` mixes two vocabularies (`Seed Round` and `SEED`, `Series A` and `Early Stage VC (Series A)`), so classify case-insensitively, in this order:
   - Contains `series <letter>` anywhere, optionally followed by digits (including inside parentheses, e.g. `Later Stage VC (Series D)`, `Later Stage VC (Series B2)`, `SERIES F EXTENSION`) → `Series <LETTER>`.
   - Contains `pre-seed` / `pre seed` → `Pre-Seed`; otherwise contains `seed` (`Seed`, `Seed Round`, `SEED`, `SEED+`, `MICRO-SEED`) → `Seed`.
   - `Venture Round`, `Early Stage VC`, `EARLY VC`, `Later Stage VC`, `LATE VC`, `GROWTH EQUITY VC`, `Equity Only`, `Equity Funding`, `Corporate Round` → `Venture (stage unspecified)`.
   - Contains `debt` (`Debt Financing`, `DEBT`, `Post-IPO Debt`) → `Debt`; contains `ipo` → `IPO / post-IPO`; anything else (`Grant`, `Accelerator/Incubator`, `Convertible Note`, `Private Equity Round`, `General Corporate Purpose`, `Unknown`, …) → `Other (<funding_type>)`.
6. **Collapse duplicate records** (before the window filter, so a pair straddling the window edge resolves to one row). The same round is often recorded twice, once per vocabulary. Within one company, merge two records only when either:
   - **A:** they are within 7 days, one is `Venture (stage unspecified)` with an empty `investor_list[]`, and its `money_raised` is null or equal to the other's (live: Ramp `Later Stage VC` 2026-10-09 next to `Series G` 2026-10-10; Harvey `Later Stage VC` 2026-03-23 next to `Series G` 2026-03-26); or
   - **B:** they are within 45 days, both have **non-empty** cleaned investor sets with one containing the other, they are in the same stage bucket or one is `Venture (stage unspecified)`, and their `money_raised` values are not both set and different (live: Nymbus `LATE VC` 2024-08-01 and `Venture Round` 2024-08-14, both {Gesa Credit Union}; two SoFi debt deals 45 days apart, $3.2B and $697.6M, with shared lenders are **not** merged).
   Merge, never discard: keep the record with the specific stage bucket (if both are equally specific, the one with more investors listed, then the earlier one) for date, type, investors, and `number_of_investor`; take `money_raised` from the other record only when the kept one is null. Investors that appear only in the other record are not added; name them in the note "merged duplicate record (<other type> <date>; also listed: …)". Two records with empty investor lists are never merged on that basis alone.
   Flag without merging — "possible duplicate of <type> <date>" — any other same-company pair within 45 days where one record is `Venture (stage unspecified)` and they share an investor, or that sits in adjacent seed buckets (`Pre-Seed`/`Seed`) — follow-on rounds with two specific stages (`Series E` then `Series F`) are not flagged just because existing investors joined again, and any same-bucket pair within 90 days with the same `money_raised` (live: two Ramp `Series E` records 46 days apart, both $500M; Tab Commerce `Seed` and `Pre-Seed` one day apart).
7. **Apply post-filters (0 credits).**
   - Window: keep rows with `window_start ≤ announced_date ≤ window_end` (search matches per company, so out-of-window rounds are normal).
   - Stage: keep rows whose bucket is in `stages`. When a stage filter is set, list in-window `Venture (stage unspecified)` rows in a separate "stage not specified" table instead of dropping them; count other out-of-stage rows in the footnote.
   - Round size: keep rows whose `money_raised` is within the bounds. Rows with an undisclosed amount are listed separately as "amount undisclosed — size filter not applied", never silently counted as in range.
   - Investor: normalize `investor` with the Step 4 alias rules and keep rows whose cleaned investor set contains it. List rounds with names that contain the filter but are not the same investor (filter `Goldman Sachs`, investor `Goldman Sachs Alternatives`) under "similar names, not included". State that this is limited to the scanned companies — Enrich Layer cannot search rounds by investor — so the result is a sample, not that investor's full deal list.
8. **Most-active investors rollup (0 credits).** Over the kept rows, count per normalized investor: rounds, distinct companies, and stage buckets. Merge two names across rounds only when Step 4 treats them as the same investor or they share a non-null `linkedin_profile_url`; list look-alikes — two names that start with the same distinctive word (not `The` or a generic word such as `Growth`, `Capital`, `Ventures`, `Partners`, `Global`), e.g. `Curql` / `Curql Collective`, `ICONIQ Capital` / `ICONIQ Growth`, even within one round (`Evantic` / `Evantic Capital`) — under "possibly the same firm" without merging. Sort by rounds, then companies, then name. Never infer lead investors: `investor_list[]` has no lead flag. Investor data is passed through as recorded (a law firm was seen listed as an investor); add "investors as recorded in the funding data".
9. **Sort and stamp.** Sort rows by `announced_date` descending. Header line — market: "N rounds from M companies (of `total_result_count` search matches)"; watchlist: "N rounds from M of K watchlist companies". `as_of` is the run date. Offer the next page (market) with its own quote. Never invent round amounts, valuations, lead investors, or round IDs.

## Output Format

```markdown
## Funding Rounds Feed — US Financial Services, Seed + Series A, 2024-07-01 → 2025-06-30 — market mode — run 2026-12-17
Credits: quoted 50, spent 50 (sum of per-call charges) · 4 rounds from 4 companies (of 1,234 search matches)

| Date | Company | Stage | Type as recorded | Amount (USD) | Investors (type) | Profile |
|---|---|---|---|---|---|---|
| 2025-02-06 | Acme | Series A | Series A | 27,000,000 | Example Ventures (firm), Sample Capital (firm) | https://www.linkedin.com/company/acme-example |
| 2024-12-31 | Globex | Series A | Early Stage VC (Series A) | 7,590,000 | investor list undisclosed | https://www.linkedin.com/company/globex-example |
| 2024-09-09 | Initech | Seed | Seed Round | 2,500,000 | Example Ventures (firm), Jordan Example (angel) (2 of 5 listed) | https://www.linkedin.com/company/initech-example |

### Stage not specified (in window)
| Date | Company | Type as recorded | Amount (USD) | Investors |
|---|---|---|---|---|
| 2025-03-02 | Hooli | Venture Round | undisclosed | Jordan Example (angel) |

### Most active investors in this feed
| Investor | Type | Rounds | Companies | Stages |
|---|---|---|---|---|
| Example Ventures | firm | 2 | 2 | Seed, Series A |

Excluded: Umbrella — HQ DE (outside US); 14 in-window rounds outside requested stages; 1 undated round; 1 duplicate record merged (Acme LATE VC 2024-08-01 into Venture Round 2024-08-14).
Note: rounds announced in the last ~12 months are under-represented in market mode (search index lag); use watchlist mode for them. Investors as recorded in the funding data; no lead investors are inferred.
```

JSON (dated rows only):

```json
[{"announced_date": "YYYY-MM-DD", "company": "", "linkedin_url": "", "funding_type": "", "stage_bucket": "", "money_raised": null, "amount_label": "disclosed | undisclosed", "number_of_investor": null, "investors_listed": 0, "investors": [{"name": "", "type": "firm|angel|unknown", "linkedin_profile_url": null}], "merged_from": [], "flags": [], "mode": "market|watchlist", "input": "domain or URL given (watchlist) | null", "as_of": "YYYY-MM-DD"}]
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
| `hq.country` differs from `country` | Drop from the feed; list in the excluded footnote. `hq.country` null → keep, flag "HQ unknown". |
| Profile `website` does not match the input domain | "lookup mismatch" — exclude and list; website matches but `name` differs → keep and flag "name mismatch". |
| Truncated profile response | Read `funding_data` from the full response; never report "no funding on file" from a cut response. |
| Empty `funding_data[]` | "no funding on file"; never report `0` rounds as fact. |
| Round without `announced_date` | List as "undated"; exclude from the window and the JSON. |
| Empty `investor_list[]` | `"investor list undisclosed"`; never guess investors. |
| `investor` matches no kept round | Say so, state how many companies were scanned, and show the unfiltered feed. |
