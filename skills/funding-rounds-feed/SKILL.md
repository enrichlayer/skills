---
name: funding-rounds-feed
description: Builds a dated, round-by-round funding feed — one row per round with stage, amount, lead flags, and cleaned investor syndicate — for companies the user supplies (URLs, domains, names, or a CSV/CRM export) or for the similar companies of a few seed companies, with 0-credit window, country, industry, stage, round-size, and investor filters plus a most-active-investors rollup. Market-wide discovery by funding date, industry, or location is not available on v3; the user supplies the company list. Use when asked for "funding rounds at these companies", "who in this list raised a Series A between [dates]", "deals that [investor] did in my accounts", or a "funding feed".
---

# Funding Rounds Feed

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Turn Enrich Layer company funding records into a deal feed: every row is one funding round (company, stage, amount, date, investors), not one company.

**Reduced scope on v3:** v3 has no filtered company search, so the skill cannot find "every company in US fintech that raised in a window" by itself. It reads round history for companies the user supplies (watchlist, CSV/CRM export) or for the `similarCompanies[]` of seed companies the user names, then filters those rounds by window, country, industry, stage, size, and investor at 0 credits. The feed covers only the companies scanned, never the whole market.

Two modes:

- **Watchlist mode** (default) — round history for a list of companies the user gives: profile URLs, domains, names, or a CSV/CRM export.
- **Seed mode** — the user names 1–5 seed companies in the target market; the skill reads their profiles, takes their `similarCompanies[]` as candidates, and reads round history for the candidates the user approves. Candidates are suggestions, not a market census.

Stage, round size, investor, window, country, and industry are **post-filters** applied to the returned `funding.rounds[]` and profile fields (0 credits).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | No | `watchlist` | `watchlist` or `seeds`. |
| `companies` | Watchlist | — | 1–25 company profile URLs, domains, or names, or a CSV/CRM export with one of those columns. |
| `seeds` | Seeds | — | 1–5 company profile URLs or domains in the target market. |
| `max_companies` | No | 10 | Seed mode: candidates read per batch. |
| `window_start` / `window_end` | Yes | — | `YYYY-MM-DD`. Rounds are kept only when `announcedDate` falls inside. |
| `country` | No | — | ISO alpha-2; post-filter on `location.country` (the HQ). |
| `industry` | No | — | Post-filter: matches when the term or a synonym appears (case-insensitive) in `industries[].value`, `categories[].name`, or `specialties[]`. Synonyms, e.g. fintech → `FinTech`, `Financial Services`, `Banking`, `Payments`, `Lending`, `Credit Cards`. |
| `stages` | No | all | e.g. `Seed`, `Series A`; matched against the stage bucket from Step 5. |
| `round_size_min` / `round_size_max` | No | — | USD, applied to the round's `moneyRaisedUsd`. |
| `investor` | No | — | Investor name; keeps only rounds whose cleaned `investors[]` contains it. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Used for |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | Watchlist: resolve a domain to a profile URL (`linkedinUrl`); keep the match whose `domain.resolved` equals the domain. |
| `enrichlayer_company_search(q=<name>)` | 0 | Watchlist: resolve a company name to a profile URL. |
| `enrichlayer_company_enrich(url=<url>, funding="include")` | 1 base + 1 when `funding` returns rounds = 2 (1 when no funding on file); +9 per live fetch | Round history (`funding.rounds[]`), `name`, `websiteUrl`, `domain`, `location`, `industries[]`, `categories[]`, `similarCompanies[]`, `meta.updatedAt`. |
| `enrichlayer_results_more(cursor=...)` | Same as the profile lookup (2) | Only when `funding.rounds` is named in `more` (left out of a long answer). |

- **Watchlist estimate:** `2 × N` at the stored-copy price (domain and name resolution are free): 4 domains = `4 × 2` = **8 credits**; 25 companies = **50 credits**. Worst case if every profile is fetched live: `11 × N` (4 companies = 44).
- **Seed estimate:** `2 × S` for the seeds plus `2 × C` for the candidates read: 2 seeds + 10 candidates = `4 + 20` = **24 credits** (worst case 132). The candidate batch is quoted again, with the candidate names, before it runs.
- **Overflow allowance (both modes):** +2 per company whose round list overflows into `more` (typically 10–20% of large companies), quoted as a range: "seed quote 24, up to 28 with two overflow reads". An overflowing company that clearly cannot match an early-only stage filter (public, or `funding.summary.lastRoundType` already at Series C or later / IPO) is reported "rounds not read (0 credits)" instead of paying for `enrichlayer_results_more`.
- Companies with no funding on file cost 1, not 2, so the actual total is often below the estimate. 404s and errors are free.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy price, plus the live-fetch worst case) and wait for confirmation before any paid call. Report **spent** as the sum of each answer's `creditCost`.
- Ask only for `funding`: no `activities`, `extra`, `exits`, or `acquisitions`, so the answer stays small and `funding.rounds` usually stays in `data` (large companies with 20+ rounds often overflow). A list that is in `data` is complete; if `funding.rounds` is named in `more` instead, it was left out, not empty — never report "no funding on file" for it.

## Workflow

1. **Check scope.** If the user asks for a market feed ("all US fintech Series A rounds in 2024") without a company list, say plainly: "v3 cannot search companies by industry, location, or funding date yet." Offer the two inputs that work — a list or export of companies, or 1–5 seed companies for seed mode — and do not guess company names to fill the gap. If `stages` are only early stages, say that the feed covers only the supplied companies, so its stage mix reflects the list, not the market.
2. **Collect companies (0 credits).**
   - *Watchlist:* dedupe inputs. Domains → `enrichlayer_company_logo_search(q=<domain>)`; keep the result whose `domain.resolved` equals the domain, else mark "not found". Names → `enrichlayer_company_search(q=<name>)`; pick by domain, location, and size, and when several match, list them and ask instead of choosing. Profile URLs are used as given.
   - *Seeds:* resolve seeds the same way.
3. **Quote and confirm.** Quote the estimate for the resolved count (stored-copy price and live-fetch worst case); wait for confirmation.
4. **Read round history.** `enrichlayer_company_enrich(url=<company url>, funding="include")` per company. Keep the default freshness; pass `maxAgeSeconds=604800` only when the user asks for this week's data, and quote the +9 live-fetch cost per company first.
   - Watchlist identity check: parse `domain.resolved` (or `websiteUrl`, lower-cased, `https://` added when missing, `www.` dropped) and compare suffix-safely with the input domain (`host === domain || host.endsWith("." + domain)`). If the host matches but `name` does not resemble the domain (its match key — lower-case, no spaces or punctuation — neither contains nor is contained in the domain's first label), keep it and flag "name mismatch: <name>". If the host does not match, mark "lookup mismatch" and exclude it.
   - Seed mode: from each seed's `similarCompanies[]`, drop candidates whose `location.rawLocationString` or `industries[]` clearly contradict `country` / `industry` (keep ambiguous ones), dedupe against the seeds, take up to `max_companies`, show the "Companies scanned" block (Output Format) with the quote `2 × C` (+ overflow allowance), confirm, then read each candidate the same way.
   - **Early-stage plausibility check (seed mode, 0 credits).** When `stages` holds only Pre-Seed/Seed/Series A, check before quoting the candidate batch: each seed's latest specific bucket in its own `funding.rounds[]` (Series C or later, or `IPO / post-IPO`, = late-stage), its `companySize.employeeCount`, and for each candidate the `enrichlayer_company_logo_search(q=<candidate name>)` match whose `linkedinUrl` equals the candidate URL (its employee count and company type, when returned). Order candidates smallest first and drop `PUBLIC_COMPANY` candidates. If the seeds are late-stage or most candidates exceed ~500 employees, warn with the candidate list: "similar companies track the seed's size; this batch is unlikely to contain Seed/Series A rounds in the window", recommend earlier-stage seeds or a company list, and require explicit confirmation of that warning — a credit pre-approval does not cover it.
   - Country / industry post-filter: drop companies whose `location.country` differs from `country`, or whose `industries[]`, `categories[]`, and `specialties[]` hold none of the `industry` term or its synonyms; list them in an excluded footnote. A company with none of those three fields on file is "industry unconfirmed — kept, flagged". State the matched field per company (e.g. "fintech via categories: Payments"). Missing `location.country` is "HQ unknown" — keep and flag it.
   - No `funding` in `data` (and not in `more`) → list as "no funding on file".
5. **Build round rows** from each `funding.rounds[]` entry: `fundingType` (shown as returned), `moneyRaised` with `currency`, `moneyRaisedUsd` (missing → `undisclosed`), `announcedDate` (shown as precise as given: `YYYY`, `YYYY-MM`, or `YYYY-MM-DD`), `investorsCount`, `investors[]` (`name`, `type`, `url`, `isLead`). A round without `announcedDate` is "undated" and never placed in the window (footnote only, not in the JSON).
   - Clean `investors[].name`: strip every Unicode format character (category `Cf`, e.g. U+FEFF, U+200E, U+200F) and turn curly apostrophes into straight ones. Two names are the same investor only when (a) they share a non-null `url`, (b) their match keys are equal — lower-case with spaces and punctuation removed, so `ConnectOne Bank` = `Connectonebank` and `Ontario Teachers’ Pension Plan` = `Ontario Teachers' Pension Plan` — or (c) they are a known alias pair, displayed as the first name: `Sequoia Capital`/`Sequoia`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `Coatue`/`Coatue Management`, `GGV Capital`/`Notable Capital`, `Fidelity`/`Fidelity Investments`, `Franklin Templeton`/`Franklin Templeton Investments`, `NEA`/`New Enterprise Associates`, `National Treasury Management Agency (NTMA)`/`Ireland National Treasury Management Agency`. Never strip suffixes such as `Capital`, `Ventures`, or `Management` to merge names: that merges distinct firms (`Bain Capital` / `Bain Capital Ventures`, `Sands Capital Ventures` / `Sands Capital Management`). Dedupe investors within each round; a merged investor is lead if either record has `isLead: true`.
   - Type strictly from `type`: an organization value → `firm`, a person value → `angel`, missing or anything else → `unknown`. Lead only from `isLead: true`; never inferred.
   - Investors listed: compare `investorsCount` with the raw length of `investors[]` (before deduping names). Only when the list is non-empty and shorter, show "N of M listed"; never report a gap that comes from removing duplicate names. When deduping changes the count, show "N distinct (M recorded)". Table cell: leads first, then up to 6 more names, then "+k more"; the full list goes in the JSON. No `investors[]` → `"investor list undisclosed"` (with "M investors" when `investorsCount` is set).
6. **Stage bucket** (used for the stage filter and the rollup; the raw `fundingType` is always shown). `fundingType` mixes vocabularies (`Seed Round` and `SEED`, `Series A` and `Early Stage VC (Series A)`), so classify case-insensitively, in this order:
   - Contains `series <letter>` anywhere, optionally followed by digits (including inside parentheses, e.g. `Later Stage VC (Series D)`, `Later Stage VC (Series B2)`, `SERIES F EXTENSION`) → `Series <LETTER>`.
   - Contains `pre-seed` / `pre seed` → `Pre-Seed`; otherwise contains `seed` (`Seed`, `Seed Round`, `SEED`, `SEED+`, `MICRO-SEED`) → `Seed`.
   - `Early Stage VC`, `EARLY VC` → `Venture (early, series unspecified)`; `Later Stage VC`, `LATE VC`, `GROWTH EQUITY VC` → `Venture (late, series unspecified)`; `Venture Round`, `Equity Only`, `Equity Funding`, `Corporate Round` → `Venture (stage unspecified)`. Step 7 rules for "`Venture (… unspecified)`" apply to all three.
   - Contains `debt` (`Debt Financing`, `DEBT`, `Post-IPO Debt`) → `Debt`; contains `ipo` → `IPO / post-IPO`; anything else (`Grant`, `Accelerator/Incubator`, `Convertible Note`, `Private Equity Round`, `General Corporate Purpose`, `Unknown`, …) → `Other (<fundingType>)`.
7. **Collapse duplicate records** (before the window filter, so a pair straddling the window edge resolves to one row). The same round is often recorded twice, once per vocabulary. Within one company, merge two records only when either:
   - **A:** they are within 7 days, one is `Venture (… unspecified)` with no `investors[]`, and its `moneyRaisedUsd` is missing or equal to the other's; or
   - **B:** they are within 45 days, both have **non-empty** cleaned investor sets with one containing the other, they are in the same stage bucket or one is `Venture (… unspecified)`, and their `moneyRaisedUsd` values are not both set and different.
   Compare day-gaps only between full `YYYY-MM-DD` dates; a `YYYY` or `YYYY-MM` date never satisfies a day window. Merge, never discard: keep the record with the specific stage bucket (if both are equally specific, the one with more investors listed, then the earlier one) for date, type, investors, and `investorsCount`; take `moneyRaised` / `moneyRaisedUsd` from the other record only when the kept one is missing. Investors that appear only in the other record are not added; name them in the note "merged duplicate record (<other type> <date>; also listed: …)". Two records with empty investor lists are never merged on that basis alone.
   Flag without merging — "possible duplicate of <type> <date>" — any other same-company pair within 45 days where one record is `Venture (… unspecified)` and they share an investor or it has no `investors[]` (flag "possible duplicate of <type> <date> (<amount>)"), or that sits in adjacent seed buckets (`Pre-Seed`/`Seed`) — follow-on rounds with two specific stages (`Series E` then `Series F`) are not flagged just because existing investors joined again — and any same-bucket pair within 90 days with the same `moneyRaisedUsd`.
8. **Apply post-filters (0 credits).**
   - Window: keep rows with `window_start ≤ announcedDate ≤ window_end`. A `YYYY` or `YYYY-MM` date is kept when its whole period lies inside the window; when it straddles an edge, list it under "date too coarse for the window" instead of guessing.
   - Stage: keep rows whose bucket is in `stages`. When a stage filter is set, list in-window `Venture (… unspecified)` rows in a separate "stage not specified" table instead of dropping them; count other out-of-stage rows in the footnote. When `stages` holds only Pre-Seed/Seed/Series A/Series B, `Venture (late, series unspecified)` rows go to the out-of-stage footnote, not the table (and `Venture (early, …)` rows likewise for a late-only filter). A row flagged as a possible duplicate of a round outside `stages` also goes to the footnote.
   - Round size: keep rows whose `moneyRaisedUsd` is within the bounds. Rows with an undisclosed amount are listed separately as "amount undisclosed — size filter not applied", never silently counted as in range.
   - Investor: normalize `investor` with the Step 5 alias rules and keep rows whose cleaned investor set contains it. List rounds with names that contain the filter but are not the same investor (filter `Goldman Sachs`, investor `Goldman Sachs Alternatives`) under "similar names, not included". State that this is limited to the scanned companies — v3 cannot search rounds by investor — so the result is a sample, not that investor's full deal list.
9. **Most-active investors rollup (0 credits).** Over the kept rows, count per normalized investor: rounds, rounds led (`isLead: true`), distinct companies, and stage buckets. Merge two names across rounds only when Step 5 treats them as the same investor; list look-alikes — two names that start with the same distinctive word (not `The` or a generic word such as `Growth`, `Capital`, `Ventures`, `Partners`, `Global`), e.g. `Curql` / `Curql Collective`, `ICONIQ Capital` / `ICONIQ Growth`, even within one round (`Evantic` / `Evantic Capital`) — under "possibly the same firm" without merging. Sort by rounds, then companies, then name. Add "investors as recorded in the funding data".
10. **Sort and stamp.** Sort rows by `announcedDate` descending. Header line — watchlist: "N rounds from M of K watchlist companies"; seeds: "N rounds from M companies (S seeds + C similar companies scanned)", followed by the "Companies scanned" block. Stamp each company with its `meta.updatedAt`; `asOf` is the run date. Offer the next seed batch with its own quote. Never invent round amounts, valuations, lead investors, or round IDs.

## Output Format

```markdown
## Funding Rounds Feed — Seed + Series A, US, 2024-07-01 → 2025-06-30 — watchlist mode — run 2026-12-17
Credits: quoted 20 (worst case 110 if every profile is fetched live), spent 18 (sum of creditCost) · 4 rounds from 4 of 10 watchlist companies

| Date | Company | Stage | Type as recorded | Amount (USD) | Investors (type) | Profile |
|---|---|---|---|---|---|---|
| 2025-02-06 | Acme | Series A | Series A | 27,000,000 | Example Ventures (firm, lead), Sample Capital (firm) | https://www.linkedin.com/company/acme-example |
| 2024-12-31 | Globex | Series A | Early Stage VC (Series A) | 7,590,000 (EUR 7,000,000) | investor list undisclosed | https://www.linkedin.com/company/globex-example |
| 2024-09-09 | Initech | Seed | Seed Round | 2,500,000 | Example Ventures (firm), Jordan Example (angel) (2 of 5 listed) | https://www.linkedin.com/company/initech-example |

### Stage not specified (in window)
| Date | Company | Type as recorded | Amount (USD) | Investors |
|---|---|---|---|---|
| 2025-03 | Hooli | Venture Round | undisclosed | Jordan Example (angel) |

### Most active investors in this feed
| Investor | Type | Rounds | Led | Companies | Stages |
|---|---|---|---|---|---|
| Example Ventures | firm | 2 | 1 | 2 | Seed, Series A |

Excluded: Umbrella — HQ DE (outside US); 2 companies with no funding on file; 14 in-window rounds outside requested stages; 1 undated round; 1 duplicate record merged (Acme LATE VC 2024-08-01 into Venture Round 2024-08-14).
Note: covers only the companies supplied — v3 cannot search companies by industry, location, or funding date yet. Data as of each profile's meta.updatedAt (oldest 2026-11-30). Investors and lead flags as recorded in the funding data.
```

**Seed mode — mandatory block**, shown with the quote before the candidate batch and repeated in the final answer (even when the run was pre-approved):

```markdown
Companies scanned — Seeds: Acme, Globex; Candidates read (from Acme): Initech, Hooli, …; Candidates dropped: Umbrella (public company), Vandelay (HQ DE) / not read: Stark (beyond max_companies)
```

JSON: every row shown in the main table, the "Stage not specified" table, and the "amount undisclosed" table, with `flags` carrying `stageNotSpecified` / `amountUndisclosed` / `possibleDuplicate`. Out-of-stage, out-of-window, and undated rounds are excluded.

```json
[{"announcedDate": "YYYY-MM-DD", "company": "", "url": "", "fundingType": "", "stageBucket": "", "moneyRaised": null, "currency": null, "moneyRaisedUsd": null, "amountLabel": "disclosed | undisclosed", "investorsCount": null, "investorsListed": 0, "investors": [{"name": "", "type": "firm|angel|unknown", "url": null, "isLead": false}], "mergedFrom": [], "flags": [], "mode": "watchlist|seeds", "input": "domain, name, or URL given | null", "updatedAt": "meta.updatedAt", "asOf": "YYYY-MM-DD"}]
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the call once; if it fails again, mark the company "invalid input". Not charged. |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop and return the rows built so far with credits spent. |
| 404 | Mark the company "not found" (free); do not retry. |
| 409 | Fresh copy not available and the stored one is older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the rows with that age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once after a pause, then mark the company "temporarily unavailable". |
| Market ask with no company list | Say v3 cannot search companies by industry, location, or funding date yet; ask for a list, export, or seed companies. Never guess companies. |
| No `enrichlayer_company_logo_search` match whose `domain.resolved` equals the domain | Mark "not found"; never pick the closest match. |
| Several `enrichlayer_company_search` matches for a name | List them and ask; do not pay for all of them. |
| `location.country` differs from `country` | Drop from the feed; list in the excluded footnote. Missing → keep, flag "HQ unknown". |
| Profile domain does not match the input domain | "lookup mismatch" — exclude and list; domain matches but `name` differs → keep and flag "name mismatch". |
| `funding.rounds` named in `more` | Left out of a long answer, not empty — quote `enrichlayer_results_more(cursor=...)` (2 credits, within the overflow allowance) or report "rounds not read" (0 credits; default when the company clearly cannot match an early-only stage filter); never "no funding on file". |
| No `funding` in the profile | "no funding on file"; never report `0` rounds as fact. |
| Round without `announcedDate` | List as "undated"; exclude from the window and the JSON. |
| No `investors[]` | `"investor list undisclosed"`; never guess investors or leads. |
| `investor` matches no kept round | Say so, state how many companies were scanned, and show the unfiltered feed. |
