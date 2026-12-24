---
name: portfolio-pulse
description: Monitor a portfolio of companies for headcount trend, open-job count, dated company posts, and new funding, saving dated local snapshots and diffing them against the previous run; leadership departures are checked only for leader profile URLs the user supplies. Use when asked for a "portfolio pulse", "monthly portfolio check-in", or "what changed across my portfolio".
---

# Portfolio Pulse

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Produce a periodic, dated health check across a list of portfolio companies and highlight what changed since the last snapshot.

Leadership arrivals are found on request with `enrichlayer_people_search` (see [Finding people](#finding-people)); departures are checked only for leader profile URLs the user supplies, because the search cannot filter by leaving date. Hiring is the open-posting count (`jobs.count`), not a dated list of jobs.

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
| `enrichlayer_people_search(filters=..., pageSize=10)` | Finds leadership arrivals when none are supplied (teasers only) | 0; each person returned uses one of the plan's free results |
| `enrichlayer_company_logo_search` | `enrichlayer_company_logo_search(q=<domain>)` — first run only; keep the match whose `domain.resolved` equals the domain; cache `linkedinUrl` in the snapshot | 0 |
| `enrichlayer_company_search` | `enrichlayer_company_search(q=<name or domain label>)` — fallback when the domain match is missing or ambiguous (step 4) | 0 |
| `enrichlayer_company_enrich` | `enrichlayer_company_enrich(url=..., funding="include", extra="include", activities="include", maxAgeSeconds=2592000)` | 1 base + 1 `funding` + 1 `extra` when each returns data = 1–3; `activities` 0 |
| `enrichlayer_results_more` | `enrichlayer_results_more(cursor=...)` — only for a list named in the profile's `more` (step 6, step 9); never the same cursor twice. `employeeCountOverTime` pages come oldest-first (~680 points each), so the window needs every page: pages = ceil(`more` item count / 680) | Charged like the profile lookup (~1 per page; read `creditCost`) |
| `enrichlayer_company_posts` | `enrichlayer_company_posts(url=..., page=1, pageSize=50)` — only when all 10 posts in `activities.posts[]` fall inside the window; max 2 pages | 0 |
| `enrichlayer_people_profile_enrich` | `enrichlayer_people_profile_enrich(profile=<leader URL>, maxAgeSeconds=2592000)` — opt-in, one per supplied leader | 1 per leader |

**Estimate (stored copies):** up to **3 credits per company** (1 when no funding or extra data comes back), **plus 1–2 per company with more than ~100 employees**, whose `employeeCountOverTime` is normally in `more` and must be paged in full (step 6); 3 large companies ≈ 13. Without paging (> 10 companies): 10 ≈ 30, 25 ≈ 75. The up-front quote must include this paging allowance. Leadership check adds 1 per supplied leader (5 leaders × 10 companies = 50). Worst case: +9 per profile fetched live (not refreshed in 30 days, or `maxAgeSeconds=604800`), so 10 companies can reach 120. Resolution and post archives are free; 404s and errors are not charged. `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate, wait for confirmation (> 5 paid calls or > 20 credits), and report the actual total from the summed `creditCost`.

## Workflow

1. Confirm a file-writing tool is available; if not, tell the user before any paid call (the snapshot will be printed instead) and get their go-ahead. Load the most recent prior snapshot in the snapshot dir (if any) and reuse its resolved `url` and `leader_urls`.
2. Dates: `today`, `window_start = today − window days`.
3. Quote the estimate (stored, including the paging allowance, and live worst case); wait for confirmation.
4. For unresolved domains: `enrichlayer_company_logo_search(q=<domain>)`. One match with `domain.resolved` equal to the domain → use it. Several such matches (other companies host pages on the domain) → keep only the one whose `companyName` equals the domain label (`notion.so` → "notion"), case-insensitive. None, or no exact-label match → `enrichlayer_company_search(q=<domain label, or the user's name for it>)`; accept only a single exact-name match. Otherwise list the top candidates (name, `employeeCount`, URL), ask the user to pick, and keep running the other companies meanwhile. Never pick a guess.
5. `enrichlayer_company_enrich(url=..., funding="include", extra="include", activities="include", maxAgeSeconds=2592000)` → `companySize.employeeCount`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `velocity`, `lastComputedAt`), `jobs.count`, `funding.rounds[]`, `funding.summary` (`lastRoundDate`, `lastRoundType`, `totalFundingAmountUsd`), `stock.ipoStatus`, `activities.posts[]`, `meta.updatedAt`, and `more` (lists left out of `data`).
6. Headcount from `employeeCountOverTime[]` (each point's own `date`; never interpolate):
   - **Paging:** if the series is named in `more`, `enrichlayer_results_more` returns it oldest-first, so read every page (ceil(item count / 680)). For ≤ 10 companies, page it fully and report the cost; for > 10 (default), do not page — use `employeeCount` with `quarterlyGrowthRate` labelled with `lastComputedAt`, and say exact points were not fetched. If the series is missing entirely, use `employeeCount` against the prior snapshot's value and say so.
   - **Unstable segments:** a step of > 20% between consecutive points starts an unstable segment, which runs until values return within 10% of the pre-jump level, or to the end of the series. Exclude unstable points from baseline and latest-point selection, and list each segment (dates, values) in Data notes.
   - **Window Δ:** latest stable point vs the stable point nearest `window_start`, growth % labelled with both dates. In Data notes quote the two points bracketing `window_start` (date, value) and the chosen point's distance in days (`baseline_gap_days`). If the baseline sits at a local high/low, also give the window's min and max with dates. If the latest point is inside an unstable segment, compute no Δ and keep the raw in-window points for step 13.
   - **API trend label:** print `API trend label: <trend> (annual <annualGrowthRate>, quarterly <quarterlyGrowthRate>, velocity <velocity>, computed <lastComputedAt>)`. If the label's direction conflicts with the window Δ or the quarterly rate, say so in Data notes. Never use the label for status.
7. Posts: keep `activities.posts[]` with `publishedDate` ≥ `window_start` as evidence of launches, hires, and announcements. If all 10 are inside the window, page `enrichlayer_company_posts(url=..., page=1, pageSize=50)` (free), at most 2 pages; if the window is still not covered, say "≥ N posts in window". Count in-window posts (`posts_in_window`) and pick up to 3 notable posts per company (acquisitions, launches, results, leadership).
8. Hiring: open roles = `jobs.count` (postings on the company profile now; no titles or dates). 0 means none listed there — the company may recruit elsewhere. A missing field is "not on file", not 0. A round maximum such as 1,000 is shown as "1,000 (may be capped)". If the profile also returns a dated job-count history, name that field as returned and use its point nearest `window_start` for a window delta on first runs (show both dates).
9. Funding: new rounds = `funding.rounds[]` with `announcedDate` ≥ `window_start` or absent from the prior snapshot (match on `fundingType` + `announcedDate`). If `rounds` is named in `more`, page it only when `funding.summary.lastRoundDate` ≥ `window_start`; otherwise rely on `lastRoundDate`/`lastRoundType` (stored in the snapshot and diffed). Clean investor names per the rules (strip U+FEFF/U+200E/U+200F, merge aliases, collapse duplicate rounds).
10. Leadership (opt-in, only with `leader_urls`; without them make no `enrichlayer_people_profile_enrich` call): `enrichlayer_people_profile_enrich(profile=<url>, maxAgeSeconds=2592000)` per leader. Match `experience[]` entries whose `company.url` equals the portfolio URL (normalize trailing slash and `www.`). Any matching entry with no `endDate` → still employed (internal retitles are not departures). Otherwise a departure if the latest matching `endDate` ≥ `window_start`; label year-only end dates "approx (year-only)". Arrivals (on request): search by title and role start date (see [Finding people](#finding-people)); never use `relatedProfiles` or guessed names.
11. Write `.enrichlayer/portfolio-snapshots/<today>.json`. If a file for today exists, overwrite only after confirming.
12. Diff vs prior snapshot: headcount delta, new funding rounds (or changed `lastRoundDate`/`lastRoundType`), open-role delta (`jobs.count` now vs prior), new posts (`publishedDate` later than the prior snapshot's `as_of`), verified departures (by profile URL).
13. Status per company — rules rely on headcount, funding, and jobs. **Unrated (unstable headcount data)** if the latest point is in an unstable segment (step 6): no headcount-based flag; list it under Needs attention with the raw points (jobs/funding/departure flags still reported as evidence). Otherwise **Red** if headcount ↓ > 10% in window; **Amber** if headcount ↓ 3–10%, `jobs.count` ↓ > 50% vs prior, or no funding round in 24 months with headcount ↓; **Green** otherwise. A verified departure from `leader_urls` may add a flag: Chief/Founder → Red, VP → Amber. Explain each flag with its dated evidence. Headcount can lag announced layoffs — say so on any Green.

Never fabricate signals or fields; stamp every claim with its own date or `meta.updatedAt`.

### Finding people

Use this when the user asks for new leaders. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR president OR head)", "startDate": {"after": "<window_start>"}, "company": {"name": "<company name>"}}}, pageSize=5)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per company. A new start date can be a promotion; check `experience[]` before calling someone an external hire. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Markdown table: `Company | Status | Employees (Δ window, point dates) | Open roles (jobs.count, Δ vs last) | New funding | Leaders left (supplied URLs, verified) | Posts in window (N, or ≥ N) | Latest post (title ≤ 60 chars, publishedDate) | As of (meta.updatedAt)`, then:

- **Notable posts in window**: up to 3 per company (title, publishedDate, url).
- **Needs attention**: only Red/Amber/Unrated companies (Unrated with raw in-window points), unresolved domains, and "not refreshed" items. If none, say "None".
- **Data notes**: per company the bracketing points and baseline gap, unstable segments, API trend label and any conflict, unpaged series, possible caps, and other quirks.
- "Leadership arrivals: <N found by people search | not checked>".
- `Credits: estimated N for X companies, actual M for Y companies run (profiles a, enrichlayer_results_more pages b, leaders c); not run: <list>`.

Snapshot file schema (`notable_posts`: up to 3, verbatim `title`, `publishedDate`, `url`; `posts_in_window_is_minimum` true when the window was not fully covered; `growth_pct` null when unrated). Write it complete — never trim companies or fields:

```json
{"as_of": "YYYY-MM-DD", "window_days": 90, "window_start": "YYYY-MM-DD", "unresolved": [{"domain": "", "reason": ""}], "companies": [{"domain": "", "url": "", "updatedAt": "", "employeeCount": 0, "headcount_now": {"date": "", "value": 0}, "headcount_window_start": {"date": "", "value": 0}, "baseline_gap_days": 0, "growth_pct": 0.0, "unstable_segments": [{"from": "", "to": "", "points": [{"date": "", "value": 0}]}], "headcount_trend": {"trend": "", "annualGrowthRate": 0.0, "quarterlyGrowthRate": 0.0, "velocity": "", "lastComputedAt": ""}, "jobs_count": 0, "posts_in_window": 0, "posts_in_window_is_minimum": false, "latest_post_date": "", "notable_posts": [{"publishedDate": "", "title": "", "url": ""}], "funding_rounds": [{"fundingType": "", "announcedDate": "", "moneyRaisedUsd": 0}], "lastRoundDate": "", "lastRoundType": "", "totalFundingAmountUsd": 0, "ipoStatus": "", "leader_urls": [], "departures": [{"name": "", "title": "", "profile_url": "", "endDate": ""}], "status": "green|amber|red|unrated", "flags": [], "notes": []}], "credits_estimated": 0, "credits_actual": 0}
```

Leave `funding_rounds` absent (not `[]`) when `rounds` was in `more` and not paged.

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
| User asks for new leaders / arrivals | Search by title and role start date (see [Finding people](#finding-people)); offer to add the people they pick to `leader_urls`. |
| No prior snapshot | Report baseline only; diffs start next run. |
| Snapshot cannot be written | Print the full snapshot JSON in a code block in the final answer so the user can save it as `<today>.json`; never drop it. |
| Domain ambiguous after step 4 | Record in `unresolved` with the candidates; run the rest; list it under "not run" in the credit line. |
| Corrupt snapshot file | Ignore it, warn, and do not overwrite it. |
