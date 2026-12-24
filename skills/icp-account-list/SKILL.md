---
name: icp-account-list
description: Ranks a user-supplied or seed-expanded list of companies against structured ICP criteria using Enrich Layer company profiles (HQ, size, industry, headcount growth from employeeCountOverTime, total funding, open postings count), with opt-in buyer verification from user-supplied profile URLs, work emails, and dated outreach drafts. Filtered company discovery is not available on v3 yet. Use when the user says "build an account list", "rank these companies against my ICP", "rank ICP accounts by growth and hiring", "ICP to outreach", or "find buyers and emails for these accounts".
---

# ICP Account List

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Take a candidate list of companies, check each against the ICP, and rank the matches by 6-month headcount growth and open postings, with funding verified from the company profile. Optionally verify one buyer per account and write a dated outreach draft, pausing for credit approval before each stage.

Reduced scope on v3: filtered company search (by country, industry, size, keywords, founding year) is not available on v3 yet. The skill does not discover accounts on its own: the user supplies the candidates (company names, domains, profile URLs or a CSV/CRM export) or a few seed companies whose `similarCompanies[]` become candidates, and the opt-in buyer stage uses supplied buyers or finds them with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | One of `accounts` / `seed_companies` | — | Company names, domains or profile URLs, pasted or from a CSV/CRM export. Replaces filtered search, which v3 does not have yet. |
| `seed_companies` | One of `accounts` / `seed_companies` | — | 1–5 company URLs or domains of known good-fit customers; their `similarCompanies[]` become candidates. |
| `country` | Yes | — | ISO 3166-1 alpha-2, e.g. `US`. Post-filter on `location.country` (HQ). |
| `industry` | No | from `.enrichlayer/gtm-context.md` | Post-filter on `industries[].value` and `categories[].name`. |
| `employee_count_min` / `employee_count_max` | No | `11` / — | Post-filter on `companySize.employeeCount` (fallback: latest `employeeCountOverTime` point, then `companySize.range`). Keep the `11` floor unless micro companies are requested. |
| `description` | No | — | Keywords matched against `description`, `specialties[]` and `categories[].name`. |
| `founded_after_year` | No | — | Post-filter on `foundedYear`. |
| `max_accounts` | No | 10 | 1–25 ranked rows. Caps the paid profile calls. |
| `job_keyword` | No | — | Not available on v3 yet: `jobs.count` has no titles. Say so and rank on the total count. |
| `include_buyers` | No | `false` | Opt-in Stage 3: verify one buyer per ranked account. |
| `buyers` | No | — | Per account: a profile URL, or a full name (resolved via work email). When left out, the skill searches by `buyer_role` (see [Finding people](#finding-people)). |
| `buyer_role` | No | — | Used only to check the supplied buyer's current `title`; never to search. |
| `draft_outreach` | No | `false` | Opt-in Stage 4: one ≤ 120-word draft per verified buyer. |
| `offer` | No | from GTM context | One-line value prop for drafts. |
| `find_email` | No | `false` | Opt-in `enrichlayer_work_contact_find` per buyer in Stage 4. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Prices are for a stored copy; any profile not looked up in the last 30 days is fetched live for +9. Errors and 404s are free. Every answer carries `creditCost`; sum it.

| Stage | Tool | Credits (stored) | Per run (N accounts, S seeds, K buyers) |
|---|---|---|---|
| Finds buyers at a qualified account when none are supplied (teasers only) | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | 1 per search |
| 1 | `enrichlayer_company_search(q=<name>)` / `enrichlayer_company_logo_search(q=<domain>)` | 0 | 0 |
| 1 (seeds) | `enrichlayer_company_enrich(url=<seed_url>)` | 1 | S |
| 1–2 | `enrichlayer_company_enrich(url=<url>, funding="include", extra="include")` (+ `activities="include"` when drafting, free) | 1 base + 1 `funding` + 1 `extra`, each only when non-empty | ≤ 3 × N |
| 2 | Growth and hiring from the same profile (`companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `jobs.count`) | 0 | 0 |
| 2 | `enrichlayer_results_more(cursor=<cursor>)` for `companySize.employeeCountOverTime` when it is listed in `more` | observed 1 per page | ≤ N |
| 3 (opt-in) | `enrichlayer_people_profile_enrich(profile=<buyer_url>, activities="include")` | 1 (`activities` free) | K |
| 3 (opt-in, name only) | `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` then `enrichlayer_people_profile_enrich(email=<valid candidate>, activities="include")` | 1 + 1 (0 when not found) | ≤ 2 × K |
| 4 (opt-in) | Drafts | 0 (reuse fetched profiles and posts) | 0 |
| 4 (opt-in) | `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when not found) | K |

- Section sources: `extra` supplies `funding.summary.totalFundingAmountUsd` (Total funding column); `funding` supplies `funding.rounds[]` (partial-sum fallback and funding hooks). `headcountGrowthMetrics`, `companySize` and `jobs.count` come with the base profile.
- Default list estimate = **≤ 4 × N credits** (N=10 → ≤ 40, including a series `enrichlayer_results_more` per account), plus S for seeds (3 seeds → 3). Worst case if every profile is fetched live: **≤ 13 × N + 10 × S** (N=10, S=3 → ≤ 160).
- Opt-in stages: buyers 1 per account by URL (K=5 → 5, worst 50 live), emails 1 per buyer (K=5 → 5). Full run N=10, K=5 with emails ≈ **50 credits** stored, ≤ 185 worst case.
- Pre-filter for free before paying: drop candidates whose `enrichlayer_company_search` / `enrichlayer_company_logo_search` result shows a `location.country` other than `country`, or an `employeeCount` above 2 × `employee_count_max` or below 0.5 × `employee_count_min` (anything closer is verified with the paid profile, since search counts can differ from it), and `similarCompanies[]` entries whose `location.rawLocationString` clearly names another country. Rows dropped after the profile call have cost up to 3 credits each.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate for each stage and wait for confirmation when it exceeds 20 credits or five paid calls.

## Workflow

1. Load defaults from `.enrichlayer/gtm-context.md` if present; user inputs override.
2. **Candidates.** Filtered company search is not available on v3 yet: say so once. Use `accounts` if given. Otherwise, for each seed, `enrichlayer_company_enrich(url=<seed_url>)` and collect `similarCompanies[]` (`name`, `url`, `industries[]`, `location.rawLocationString`). These are suggestions, not matches: every one is verified in step 4. With neither input, ask for a list or seeds; never guess company names.
3. **Resolve for free.** Names → `enrichlayer_company_search(q=<name>)`: pick by domain, location and size, and say when several match. Domains → `enrichlayer_company_logo_search(q=<domain>)`: keep the match whose `domain.resolved` equals the domain. Keep `linkedinUrl` as the profile URL. Unresolved → list as "not found", no charge. Apply the free pre-filters, then take at most `max_accounts × 1.5` candidates (rounded up) for paid verification and quote the estimate.
4. **Stage 1 — verify:** `enrichlayer_company_enrich(url=<profile_url>, funding="include", extra="include")` (add `activities="include"` when `draft_outreach=true`). Keep `name`, `websiteUrl`, `industries[]`, `categories[]`, `companySize`, `location`, `foundedYear`, `headcountGrowthMetrics`, `jobs.count`, `funding`, `meta.updatedAt`. Total funding = `funding.summary.totalFundingAmountUsd` first; only if missing, sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed rounds)"`. No funding section → "not on file" (never 0).
5. **ICP post-filter:** drop rows where `location.country` ≠ `country` (case-insensitive ISO alpha-2), `companySize.employeeCount` is outside the band (fallback: latest `employeeCountOverTime` point, then `companySize.range` only when no count exists; if `range` and count disagree, filter on the count, flag `size_range_mismatch` and show both), `foundedYear` ≤ `founded_after_year`, or industry/keywords do not match. Report `"dropped N rows: <reason>"` with names. No further calls on dropped rows. Keep the first `max_accounts` survivors.
6. **Stage 2 — growth (no extra calls):** from `companySize.employeeCountOverTime[]`, `now` = the latest point; `then` = the point nearest `t_minus_6m` (same day 6 months before `now`'s date). Show both points' own dates; never interpolate. If the nearest point is more than 45 days from `t_minus_6m`, label growth `"approx (<then date>)"`. Growth % = `(now − then) / then × 100`; `then` 0 or missing → `n/a`. If the series is listed in `more` instead of `data`, fetch it with `enrichlayer_results_more(cursor=...)` without re-asking while the approved estimate still covers it; mark growth `n/a` (flag `series_not_fetched`) only when it would exceed the approved amount. Name the rows that needed this read in the answer. Show `headcountGrowthMetrics.trend` in the Trend column (not scored); when it contradicts the sign of the 6m growth (e.g. "declining" with positive growth), flag `trend_conflict`.
7. **Stage 2 — hiring (no extra calls):** `jobs.count` is the number of open postings on the company profile, with no titles, dates or keyword filter. If `job_keyword` was given, say v3 cannot filter postings by function yet and use the total. `0` → `"0 postings on company profile (may recruit elsewhere)"` with flag `may_recruit_elsewhere`, never "not hiring". Missing → hiring `unknown`.
8. **Score (0–100)** with the shared bands also used by `account-prioritizer`:

   | Signal | High | Medium | Low | None |
   |---|---|---|---|---|
   | 6m growth | ≥ 20% → 50 | ≥ 5% and < 20% → 30 | ≥ 0% and < 5% → 10 | < 0% → 0 |
   | Open postings (`jobs.count`) | ≥ 10 → 40 | 3–9 → 25 | 1–2 → 10 | 0 → 0, flagged |

   Band growth on the unrounded value. ICP fit 10 pts (all post-filters matched, HQ in `country`). Unknown components score 0 and are flagged. Sort by score desc, then growth desc.
9. **Stage 3 — buyers (only if `include_buyers=true`):** use the `buyers` the user supplied, and find the rest by role (see [Finding people](#finding-people)). Quote `K` credits (worst `10 × K`) and confirm. Profile URL → `enrichlayer_people_profile_enrich(profile=<buyer_url>, activities="include")`. Name only → `enrichlayer_work_contact_find(full_name=<name>, domain=<websiteUrl domain>, limit=3)`, then `enrichlayer_people_profile_enrich(email=<candidate whose validity is "valid">, activities="include")`, labelled "resolved via work email"; no `valid` candidate → "buyer not verified", never look up `catchall` addresses. Strict check: keep the buyer only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the account URL (drops same-name companies and subsidiaries). If `buyer_role` is given and the current `title` does not match, keep the buyer and flag `title_mismatch`. Account with no supplied or picked buyer → "no buyer"; never infer one from `relatedProfiles[]` or guessed names.
10. **Stage 4 — drafts (only if `draft_outreach=true`):** apply the `signal-led-outreach` hook rules with no extra calls. Hooks must be within 90 days of today: buyer `activities.posts[].publishedDate` > company `activities.posts[].publishedDate` > funding round `announcedDate` > growth (with both point dates). A post without `publishedDate` is dated by decoding its URL (`urn:li:activity:<id>` → `BigInt(id) >> 22n` = epoch ms → UTC `YYYY-MM-DD`; for reshares an upper bound on age); undatable posts are `undated`, rank below every dated signal and are never called recent. `jobs.count` is undated and is never a hook. Draft ≤ 120 words citing one dated hook; never quote `about`. If `find_email=true`, quote K credits, then `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain>, limit=3)`: report the `valid` candidate as confirmed, `catchall` as "domain accepts any address (unconfirmed)", none → "not found" (free). Skip buyers whose email was already resolved in step 9.
11. Never fabricate signals or fields; stamp every claim with `meta.updatedAt` or the item's own date. Stop when the user declines a stage and return results so far. Report the actual total (summed `creditCost`) next to the estimate.

### Finding people

Use this in stage 3 for accounts without a supplied buyer. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(vp OR head OR chief) finance", "company": {"name": "<company name>"}}}, pageSize=3)`: title words from `buyer_role`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Top-ranked accounts only, one search each. A supplied name without a URL can be searched with `firstName` and `lastName` instead of `title`. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Rank | Company | Profile URL | HQ | Headcount (latest, date) | 6m growth (from → to dates) | Trend | Open postings | Total funding (USD) | Score | As of |
|---|---|---|---|---|---|---|---|---|---|---|

Footer: `Dropped N rows: <reason>`, `Not found: <names>` and `Series read via enrichlayer_results_more: <names>`. Opt-in stages add columns `Buyer | Title | Hook (date) | Email status | Subject`. Footer line: `Credits: estimated X, actual Y (summed creditCost)`.

CSV columns: `rank,company,profile_url,website_url,hq,headcount_now,headcount_now_date,headcount_6m_ago,headcount_6m_ago_date,growth_pct,headcount_trend,open_postings,total_funding_usd,total_funding_source,score,buyer_name,buyer_title,buyer_url,hook_date,email_status,subject,as_of`

JSON:

```json
{"source": "user_list | seed_similar_companies", "dropped": {"count": 0, "names": [], "reasons": []}, "not_found": [], "series_via_get_more": [], "rows": [{"rank": 1, "company": "", "profile_url": "", "hq_country": "", "employee_count": 0, "size_range": [0, 0], "headcount_now": {"value": 0, "date": "YYYY-MM-DD"}, "headcount_6m_ago": {"value": 0, "date": "YYYY-MM-DD"}, "growth_pct": 0.0, "headcount_trend": "", "open_postings": "0 postings on company profile (may recruit elsewhere) | 3 | unknown", "total_funding": {"amount_usd": null, "source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds)"}, "score": 0, "buyer": null, "draft": null, "work_email": {"status": "not_requested", "value": null}, "as_of": "YYYY-MM-DD", "flags": []}], "credits": {"estimated": 0, "actual": 0}}
```

With `include_buyers` / `draft_outreach`: `"buyer": {"name": "", "title": "", "profile_url": "", "resolved_via": "profile_url | work_email"}`, `"draft": {"hook": {"type": "buyer_post|company_post|funding|growth|undated_post", "date": "YYYY-MM-DD | undated"}, "subject": "", "body": ""}`.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — check the call against the tool's parameter list, fix and retry once. |
| 401 | Invalid API key — ask the user to reconnect. |
| 403 | Out of credits or no access — stop at the current stage and report partial results and credits spent. |
| 404 | Company or person not found — free; mark "not found" and continue. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — free; repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the row with its age, or retry later. |
| 429 | Back off (2s, 4s, 8s), max 3 retries per call. |
| 5xx | Retry once, then mark the field `unavailable`. |
| No candidates supplied | Say filtered company search is not available on v3 yet; ask for a list, CSV export or seed companies. |
| All rows dropped by post-filter | Report counts per reason; suggest widening the band or supplying more candidates or seeds. |
| `employeeCountOverTime` missing | Growth `n/a`, flagged; do not estimate from `companySize.range`. |
| `jobs.count` missing / 0 | `unknown` / `"0 postings on company profile (may recruit elsewhere)"`, flagged — not "not hiring". |
| `job_keyword` given | Say v3 cannot filter postings by function yet; rank on the total count. |
| Buyer fails current-role check | "no verified buyer"; do not substitute a same-name company's employee. |
| No buyer supplied | Search by `buyer_role` (see [Finding people](#finding-people)); none found or picked → "no buyer". Do not guess. |
| Email candidates only `catchall` / `invalid` | Report the verdict; never present as confirmed. |
