---
name: competitor-messaging-radar
description: Compares what 2–6 competitors are saying publicly (dated company posts and engagement, optional executive posts) with their hiring signals (open posting count, headcount trend) and any job descriptions the user pastes, to separate positioning themes from hiring-backed bets. Job titles and descriptions are not available on v3 yet, so JD-based bets need user-supplied JD text. Use when a product marketer asks "how is competitor messaging shifting", "what are competitors hiring for vs. talking about", or "messaging vs. hiring for acme.example and globex.example".
---

# Competitor Messaging Radar

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Public posts show how a competitor wants to be seen; hiring shows what they are actually building. This skill puts both side by side so you can spot positioning shifts and the bets they are staffing before they announce them.

**Reduced scope on v3:** job search and job profiles are not available on v3 yet, so the skill cannot list a competitor's open roles or read their job descriptions. It reports the open posting count (`jobs.count`) and headcount trend from the company profile, and finds hiring-backed bets only in job descriptions the user pastes or exports themselves. The messaging side (dated posts, engagement, themes, executive posts) works in full.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `competitors` | Yes | — | 2–6 company profile URLs or domains. |
| `window_days` | No | `60` | Only count posts whose `publishedDate` falls in this window. |
| `min_likes` | No | `0` | e.g. `25` to drop low-engagement promos. |
| `jd_texts` | No | — | Job description text the user pasted or exported (per competitor, with title and posting date if known). The only source for JD themes and hiring-backed bets on v3. |
| `exec_urls` | No | — | Optional executive profile URLs for `activities.posts[]`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per competitor |
|---|---|---|
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | per domain input |
| `enrichlayer_company_enrich(url=<url>)` | 1 base (no paid sections asked); +9 when fetched live | 1 |
| `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)` | 0 (further pages 0) | 0 |
| `enrichlayer_people_profile_enrich(profile=<exec url>, activities="include")` | 1 base; `activities` 0; +9 when fetched live | opt-in |

- **Estimate (4 competitors, no execs):** 1 per competitor → **4 credits** from stored copies. Worst case if every profile must be fetched live: 4 × 10 = **40 credits**.
- **With 2 executives:** 4 + 2 = **6 credits**; worst case 6 × 10 = **60 credits**.
- Domain resolution, post archives, pasted JDs, 404s and errors cost 0.
- Never page `employeeCountOverTime` with `enrichlayer_results_more`; each page costs the same as the profile lookup.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored and worst case) and wait for confirmation before the paid calls. Report the actual total from the summed `creditCost`.

## Workflow

1. Quote the estimate (stored-copy and live-fetch worst case); wait for confirmation.
2. Resolve domains: `enrichlayer_company_logo_search(q=<domain>)`. Keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. No match → mark "not found"; do not guess a URL. **Verify** once the step-3 profile is back: take the host of `websiteUrl` (lowercase, strip protocol, `www.`, path) and accept only if `host === domain || host.endsWith("." + domain)`; otherwise mark "domain mismatch — confirm company URL" and skip that competitor. For URL inputs skip resolution and domain verification; show the returned `name` and `websiteUrl` so the user can confirm.
3. Per competitor: `enrichlayer_company_enrich(url=<url>)`. Keep `name`, `websiteUrl`, `jobs.count`, `headcountGrowthMetrics` (`trend`, `quarterlyGrowthRate`, `annualGrowthRate`, `lastComputedAt`), and `meta.updatedAt`. Use `companySize.employeeCountOverTime[]` only when it is present in `data`: take the latest point and the point closest to 90 days earlier, each with its own `date` (never interpolate). If it is listed in `more`, do NOT call `enrichlayer_results_more`; report `headcountGrowthMetrics` only and write "point history not loaded (N points, paid paging)". If `trend` disagrees in sign with `quarterlyGrowthRate` or `annualGrowthRate`, or adjacent points differ by more than 10%, label the cell "volatile — low confidence" and do not characterise the direction. A missing field is "not on file", never 0.
4. Per competitor: `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)`. Posts are newest first, undated last. Request the next page (free) only while the oldest dated post on the page is still inside `window_days` and `page × pageSize < total`. Date each post by `publishedDate`; when it is missing, derive it from the `urn:li:activity:<id>` in `url` (`Number(BigInt(id) >> 22n)` = epoch ms); otherwise label "undated" and exclude it from in-window counts. Keep posts in window with `likes` ≥ `min_likes`. Keep posts without a `url` (cite by date + first sentence of `title`, display `"no link"`). Collapse posts with near-identical titles (cross-posts and translations) and report "kept (unique)". Cluster `title` text into at most 5 positioning themes per competitor (e.g. AI, security, pricing, partner launches), each with post count and total likes; split the window into an earlier and a later half to mark each theme rising, steady or fading. List the top 3 posts per competitor by likes.
5. Hiring signals: report `jobs.count` as "open postings on the company profile" (0 → "none listed on the profile; may recruit elsewhere"). It gives no titles, locations or descriptions; do not infer roles from it. **Not available on v3 yet: job search and job profiles.** If `jd_texts` were supplied, strip HTML tags and Markdown markers, then extract product, stack and GTM initiatives, citing the title and date the user gave. Without `jd_texts`, leave JD themes empty and say so; do not search for or guess job postings.
6. Optional `exec_urls`: `enrichlayer_people_profile_enrich(profile=<exec url>, activities="include")`. Use `activities.posts[]` with `publishedDate` (apply `window_days`); summarize from `headline` and posts; never quote `about` verbatim.
7. Compare: a **hiring-backed bet** is a capability or initiative that appears in user-supplied JDs but not in in-window posts. Cite the JD title and date for every bet. A rising `headcountGrowthMetrics.trend` or a high `jobs.count` is context, not a bet. Never invent roadmap claims.

## Output Format

```markdown
## Competitor Messaging Radar — window 60d — as of 2026-12-16
Credits: quoted 4 (worst case 40), spent N (sum of creditCost)

### Messaging vs. Hiring Matrix
| Competitor | Top post themes (in-window) | Posts kept (unique) | Open postings (jobs.count) | Headcount trend | JD themes (user-supplied) | Gap |
|---|---|---|---|---|---|---|
| Acme | AI copilots (12 posts, 3.1k likes, rising); SOC 2 (4, 410, steady) | 16 | 42 | growing, +6% quarterly (2026-12-01); 1,210 (2026-09-15) → 1,280 (2026-12-15) | data residency, EU sales | data residency not messaged |
| Globex | pricing (5, 900, fading) | 5 | 3 | volatile — low confidence; point history not loaded (853 points, paid paging) | not supplied | — |

When no `jd_texts` are supplied, drop the JD themes and Gap columns and replace the bets table with the single line "Hiring-backed bets: not available on v3 yet — paste job descriptions to fill".

### Resonant Posts (top 3 per competitor by likes)
| Competitor | Published | Likes | Comments | First sentence | Link |
|---|---|---|---|---|---|
| Globex | 2026-11-20 | 412 | 37 | "Introducing Globex Flow..." | no link |

### Hiring-Backed Bets (from user-supplied JDs)
| Competitor | Bet | Evidence (JD title, date given) | Mentioned in posts? |
|---|---|---|---|

Job titles and descriptions are not available on v3 yet; this table only uses JD text you supplied.

### Hiring Mentions in Posts (optional; context, not bets)
| Competitor | Mention (first sentence) | Published | Link |
|---|---|---|---|

Only in-window posts; every item needs its date and link ("no link" if the post has no `url`).

### Executive Posts (opt-in)
| Exec | Post (first sentence) | Published | Likes |
|---|---|---|---|
| Jordan Example | Shared thoughts on agent pricing | 2026-12-02 | 88 |
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL, `pageSize` out of range) — fix and retry once. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop and return completed competitors with the spent total. |
| 404 | Free. Mark competitor or exec "not found"; continue. |
| 409 | Fresh copy unavailable; retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data's age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then mark that competitor's section "unavailable". |
| No posts in window | "No posts in last N days"; suggest widening `window_days`. |
| `jobs.count` missing | "Open postings not on file". |
| No `jd_texts` | JD themes and bets "not available on v3 yet — paste job descriptions to fill". |
