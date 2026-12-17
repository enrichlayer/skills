---
name: portfolio-pulse
description: Monitor a portfolio of companies for headcount trend, open-job count, dated company posts, and new funding, saving dated local snapshots and diffing them against the previous run; leadership departures are checked only for leader profile URLs the user supplies. Use when asked for a "portfolio pulse", "monthly portfolio check-in", or "what changed across my portfolio".
---

# Portfolio Pulse

Produce a periodic, dated health check across a list of portfolio companies and highlight what changed since the last snapshot.

Reduced scope on v3: there is no employee list, so leadership arrivals cannot be discovered, and departures are checked only for leader profile URLs the user supplies. Hiring is the open-posting count (`jobs.count`), not a dated list of jobs.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Portfolio domains or company URLs | Yes | — | 1–25 companies |
| Window | No | 90 days | Headcount baseline point, post and funding cutoffs, departure cutoff |
| `leader_urls` | No | none | Opt-in leadership check: profile URLs of current leaders per company (from the prior snapshot, a CRM export, or the user). Without them, leadership is "not checked" |
| `maxAgeSeconds` | No | 2592000 (30 days) | Pass 604800 only when the user wants this week's data (live fetches cost +9 each) |
| Snapshot dir | No | `.enrichlayer/portfolio-snapshots/` | One file per run: `<YYYY-MM-DD>.json` |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Call | Cost |
|---|---|---|
| `search_company_logos` | `search_company_logos(q=<domain>)` — first run only; keep the match whose `domain.resolved` equals the domain; cache `linkedinUrl` in the snapshot | 0 |
| `search_companies` | `search_companies(q=<company name>)` — fallback when the domain has no exact match | 0 |
| `get_company_profile` | `get_company_profile(url=..., funding="include", extra="include", activities="include", maxAgeSeconds=2592000)` | 1 base + 1 `funding` + 1 `extra` when each returns data = 1–3; `activities` 0 |
| `get_company_posts` | `get_company_posts(url=..., page=1, pageSize=50)` — only when all 10 posts in `activities.posts[]` fall inside the window | 0 |
| `get_person_profile` | `get_person_profile(profile=<leader URL>, maxAgeSeconds=2592000)` — opt-in, one per supplied leader | 1 per leader |

**Estimate (stored copies):** up to **3 credits per company** (1 when no funding or extra data comes back). 10 companies ≈ 30 credits, 25 ≈ 75. Leadership check adds 1 per supplied leader (5 leaders × 10 companies = 50). Worst case: +9 per profile fetched live (not refreshed in 30 days, or `maxAgeSeconds=604800`), so 10 companies can reach 120. Resolution and post archives are free; 404s and errors are not charged. There is no balance tool: quote the estimate, wait for confirmation (> 5 paid calls or > 20 credits), and report the actual total from the summed `creditCost`.

## Workflow

1. Load the most recent prior snapshot in the snapshot dir (if any) and reuse its resolved `url` and `leader_urls`.
2. Dates: `today`, `window_start = today − window days`.
3. Quote the estimate (stored and live worst case); wait for confirmation.
4. For unresolved domains: `search_company_logos(q=<domain>)`. No match with `domain.resolved` equal to the domain → `search_companies(q=<company name>)` if the user gave a name, otherwise ask for the company URL. Never pick a guess.
5. `get_company_profile(url=..., funding="include", extra="include", activities="include", maxAgeSeconds=2592000)` → `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics` (`quarterlyGrowthRate`, `trend`, `lastComputedAt`), `jobs.count`, `funding.rounds[]`, `funding.summary` (`lastRoundDate`, `lastRoundType`, `totalFundingAmountUsd`), `stock.ipoStatus`, `activities.posts[]`, `meta.updatedAt`.
6. Headcount: take the latest point of `employeeCountOverTime[]` and the point nearest `window_start`; growth % between those two values, labelled with both points' own `date` values (never interpolate). If the series is missing, use `companySize.employeeCount` against the prior snapshot's value and say so. Show `headcountGrowthMetrics.trend` as context.
7. Posts: keep `activities.posts[]` with `publishedDate` ≥ `window_start` as evidence of launches, hires, and announcements. If all 10 are inside the window, page `get_company_posts(url=..., page=1, pageSize=50)` (free) until a post predates `window_start`.
8. Hiring: open roles = `jobs.count` (postings on the company profile now; no titles or dates). 0 means none listed there — the company may recruit elsewhere. A missing field is "not on file", not 0.
9. Funding: new rounds = `funding.rounds[]` with `announcedDate` ≥ `window_start` or absent from the prior snapshot (match on `fundingType` + `announcedDate`). Clean investor names per the rules (strip U+FEFF/U+200E/U+200F, merge aliases, collapse duplicate rounds).
10. Leadership (opt-in, only with `leader_urls`): `get_person_profile(profile=<url>, maxAgeSeconds=2592000)` per leader. Match `experience[]` entries whose `company.url` equals the portfolio URL (normalize trailing slash and `www.`). Any matching entry with no `endDate` → still employed (internal retitles are not departures). Otherwise a departure if the latest matching `endDate` ≥ `window_start`; label year-only end dates "approx (year-only)". Arrivals are not available on v3 (no employee list or role lookup): say so and do not search for them via `relatedProfiles` or guessed names.
11. Write `.enrichlayer/portfolio-snapshots/<today>.json`. If a file for today exists, overwrite only after confirming.
12. Diff vs prior snapshot: headcount delta, new funding rounds, open-role delta (`jobs.count` now vs prior), new posts since the prior snapshot, verified departures (by profile URL).
13. Status per company — rules rely on headcount, funding, and jobs: **Red** if headcount ↓ > 10% in window; **Amber** if headcount ↓ 3–10%, `jobs.count` ↓ > 50% vs prior, or no funding round in 24 months with headcount ↓; **Green** otherwise. A verified departure from `leader_urls` may add a flag: Chief/Founder → Red, VP → Amber. Explain each flag with its dated evidence. Headcount can lag announced layoffs — say so on any Green.

Never fabricate signals or fields; stamp every claim with its own date or `meta.updatedAt`.

## Output Format

Markdown table: `Company | Status | Employees (Δ window, point dates) | Open roles (jobs.count, Δ vs last) | New funding | Leaders left (supplied URLs, verified) | Latest post (publishedDate) | As of (meta.updatedAt)`, then a "Needs attention" bullet list, then one line: "Leadership arrivals: not available on v3 (no employee list)", and `Credits: estimated N, actual M (summed creditCost)`.

Snapshot file schema:

```json
{"as_of": "YYYY-MM-DD", "window_days": 90, "companies": [{"domain": "", "url": "", "updatedAt": "", "employeeCount": 0, "headcount_now": {"date": "", "value": 0}, "headcount_window_start": {"date": "", "value": 0}, "growth_pct": 0.0, "headcount_trend": "", "jobs_count": 0, "posts": [{"publishedDate": "", "title": "", "url": ""}], "funding_rounds": [{"fundingType": "", "announcedDate": "", "moneyRaisedUsd": 0}], "totalFundingAmountUsd": 0, "leader_urls": [], "departures": [{"name": "", "title": "", "profile_url": "", "endDate": ""}], "status": "green|amber|red", "flags": []}], "credits_estimated": 0, "credits_actual": 0}
```

A CSV with the summary table columns is available on request.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (URL format, numbers unquoted, sections `"include"`); do not retry unchanged. |
| 401 | Invalid key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop, save a partial snapshot marked `"partial": true`, report what finished. |
| 404 | Company or leader not found (free) — keep prior values, flag "not refreshed". |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data's age. |
| 429 | Back off 2s/4s/8s; then continue with remaining companies. |
| 5xx | Retry once; mark the metric null for this run. |
| Leader still has an entry at the company with no `endDate` | Not a departure — internal move. |
| Leader's experience fails the company-URL match | Ignore it (same-name company or subsidiary). |
| User asks for new leaders / arrivals | Say arrivals need an employee list, which v3 does not have yet; offer to add profile URLs they supply to `leader_urls`. |
| No prior snapshot | Report baseline only; diffs start next run. |
| Corrupt snapshot file | Ignore it, warn, and do not overwrite it. |
