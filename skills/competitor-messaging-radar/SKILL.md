---
name: competitor-messaging-radar
description: Compares what 2–6 competitors are saying publicly (dated company posts and engagement, optional executive activity) with what they are hiring for (live job postings and sampled job descriptions) to separate positioning themes from hiring-backed product and GTM bets. Use when a product marketer asks "how is competitor messaging shifting", "what are competitors about to launch", or "messaging vs. hiring for acme.example and globex.example".
---

# Competitor Messaging Radar

Public posts show how a competitor wants to be seen; job descriptions show what they are actually building. This skill puts both side by side so you can spot positioning shifts and the product or go-to-market bets they are staffing before they announce them.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `competitors` | Yes | — | 2–6 LinkedIn company URLs or domains. |
| `window_days` | No | `60` | Only count `updates[]` posted in this window. |
| `min_likes` | No | `0` | e.g. `25` to drop low-engagement promos. |
| `sample_jds` | No | `2` | Newest job descriptions to sample per competitor. |
| `job_keyword` | No | — | Optional `keyword` filter for `enrich_job_search`. |
| `exec_urls` | No | — | Optional executive profile URLs for `activities[]`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per competitor |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s) | 1 per run |
| `enrich_company_lookup(enrich_profile="skip")` | 2 (charged even on null) | 2 per domain input |
| `enrich_company_profile(use_cache="if-recent")` | 1 + 1 = 2 (fresh ~100 `updates[]` + `search_id`) | 2 |
| `enrich_job_search` | 2 per page (single page per call) | 2 |
| `enrich_job_profile` | 2 per job | 2 × `sample_jds` |
| `enrich_person_profile(use_cache="if-recent")` | 2 per exec | opt-in |

- **Estimate (4 competitors by URL, 2 JDs each):** `2 + 2 + 4` = 8 per competitor → **32 credits** (+2 per domain to resolve, +2 per exec). Mandatory pre-flight and confirmation when > 20 credits.

## Workflow

1. `enrich_credit_balance()`; quote the estimate; confirm (> 20 credits).
2. Resolve domains: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")`. Null → mark "not found"; do not retry. **Verify the resolved domain** once the step-3 profile is fetched: take the host of its `website` (lowercase, strip protocol, `www.`, path) and accept only if `host === domain || host.endsWith("." + domain)`; otherwise mark "domain mismatch — confirm LinkedIn URL" and skip that competitor (lookups resolved to the wrong company 7 of 26 times live).
3. Per competitor: `enrich_company_profile(url=<url>, use_cache="if-recent")`. Keep `updates[]` whose `posted_on {day, month, year}` falls within `window_days` and whose `total_likes` ≥ `min_likes`. Keep linkless updates (cite by `posted_on` + first sentence and display `"no link"`). Cluster post text into positioning themes (e.g. AI, security, pricing, partner launches). Keep `search_id`.
4. Per competitor: `enrich_job_search(search_id=<search_id>, when="past-month", keyword=<job_keyword>)` (omit `keyword` if not given). Single page; `"10+"` when `next_page_no` present; parse ISO `list_date`; retry once on 503. Empty → `"0 LinkedIn postings in past-month (may recruit off-LinkedIn)"`. Sample up to `sample_jds` newest via `enrich_job_profile(url=<job url>)`: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings) from `job_description` (it arrives as HTML or Markdown), render `total_applicants == 200` as `"200+"`, ignore `job_functions` and `apply_url`; extract product, stack, and GTM initiatives.
5. Optional `exec_urls`: `enrich_person_profile(profile_url=<exec url>, use_cache="if-recent")`. Label every `activities[]` item `undated (age unknown)`; never quote `summary` verbatim.
6. Compare: a **hiring-backed product bet** is a capability or initiative that appears in sampled JDs or role titles but not in in-window `updates[]`. Cite the JD and date for every bet; never invent roadmap claims.

## Output Format

```markdown
## Competitor Messaging Radar — window 60d — as of 2026-12-16
Credits: quoted 32, spent N

### Messaging vs. Hiring Matrix
| Competitor | Top post themes (in-window) | Posts kept | Open roles (past-month) | JD themes | Gap |
|---|---|---|---|---|---|
| Acme | AI copilots, SOC 2 | 9 | 10+ | data residency, EU sales | data residency not messaged |

### Resonant Posts (by total_likes)
| Competitor | Posted on | Likes | First sentence | Link |
|---|---|---|---|---|
| Globex | 2026-11-20 | 412 | "Introducing Globex Flow..." | no link |

### Hiring-Backed Product Bets
| Competitor | Bet | Evidence (JD title, list_date) | Mentioned in updates? |
|---|---|---|---|

### Executive Activity (opt-in)
| Exec | Activity title | Age |
|---|---|---|
| Jordan Example | Shared post on agent pricing | undated (age unknown) |
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return completed competitors. |
| 404 / null lookup | Mark competitor "not found"; continue. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 on `enrich_job_search` | Retry once; then mark hiring "unavailable". |
| No `updates[]` in window | "No posts in last N days"; suggest widening `window_days`. |
| 0 job postings | `"0 LinkedIn postings in past-month (may recruit off-LinkedIn)"`. |
| Missing `search_id` | Skip job search for that competitor and note it. |
