---
name: lookalike-buyers
description: Finds lookalike decision-makers from 1–3 seed ideal buyers by harvesting Enrich Layer relatedProfiles peers, scoring overlap across seeds, filtering by title and exclusions, and verifying only the top finalists — at roughly 1 credit per seed plus 1 per finalist from stored copies (+1 per finalist for optional post hooks). Use when the user says "find more buyers like this", "lookalike buyers", "people similar to my best champion", or "clone my ideal buyer".
---

# Lookalike Buyers

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Expand a few proven buyers into a short, verified list of similar decision-makers using the profile co-view graph (`relatedProfiles[]`) instead of a broad people search. When the graph is thin, the skill searches for people with the seeds' traits using `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seeds` | Yes | — | 1–3 ideal buyers: profile URLs, X URLs, or first name + last name + company domain. Recommend 2–3 seeds: a single seed gives every candidate `overlap_count = 1`, so ranking by overlap is not meaningful. |
| `target_titles` | No | Inferred from seeds | Title/function keywords, e.g. `CFO`, `VP Finance`, `Controller`. |
| `exclude_companies` | No | — | Current customers or competitors (names, domains or company profile URLs). |
| `exclude_titles` | No | `intern`, `student`, `assistant`, `retired`, `former`, `ex-` | Title keywords to drop. When seeds are executives/founders, also add content/editorial titles (`content strategist`, `technical writer`, `UX writer`). |
| `top_n` | No | 5 | Finalists to verify (max 15). |
| `verify_companies` | No | `false` | Add firmographic ICP checks for finalists' employers. |
| `post_hooks` | No | `false` | Fetch finalists' posts for dated hooks (+1 credit per finalist). Otherwise hooks are role-based. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Every answer carries `creditCost`; sum it for the actual total. `enrichlayer_credits_check` reads the remaining balance for free.

| Tool | Credits (stored copy) | When |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds people similar to the seeds when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich(profile=<seed url>)` | 1 per seed | Harvest `relatedProfiles[]` and the seed's current role. |
| `enrichlayer_people_profile_enrich(twitter=<seed x url>)` | 1 per seed | Seeds given as X URLs. |
| `enrichlayer_work_contact_find(first_name=..., last_name=..., domain=..., limit=3)` | 1 (0 when not found) | Only for name-only seeds. |
| `enrichlayer_people_profile_enrich(email=<valid candidate>)` | 1 | Name-only seeds, only with a candidate whose `validity` is `valid`. |
| `enrichlayer_people_profile_enrich(profile=<finalist url>)` | 1 per finalist | Verify current role and employer from `experience[]`. No sections. |
| `enrichlayer_people_profile_enrich(profile=<finalist url>, activities="include")` | 1 per finalist (`activities` free, base charged again) | Optional step 8b, only when the user wants post hooks. |
| `enrichlayer_results_more(cursor=...)` | 1 per page | Only for a list left out of `data` and named in `more`: a seed's `relatedProfiles`; a finalist's `experience` when `exclude_companies` or `verify_companies` needs `company.url`; a finalist's `activities.posts` when the user approves paging. Quote first; never call a cursor twice. |
| `enrichlayer_company_enrich(url=<employer url>)` | 1 per unique company | Only when `verify_companies` is true; `industries[]`, `companySize`, `location` are in the base profile. |

- Estimate: `seeds × 1 (+1 per name-only seed) + top_n × 1 (+ top_n × 1 for post hooks) (+1 per unique finalist company) (+1 per finalist per paged list)`. Example: 3 seeds, `top_n=5`, no company checks or post hooks = **8 credits** from stored copies (13 with post hooks). Worst case +9 per profile or company fetched live (not looked up in the last 30 days): 8 + 8 × 9 = **80 credits**. Always compute the worst case from this formula for the actual seeds and `top_n` (1 seed, `top_n=5`: 6 stored, 6 + 6 × 9 = 60 worst case).
- With company checks for 5 distinct employers: 13 credits stored, up to 13 + 13 × 9 = 130 worst case.
- 404s and errors are free. Candidate triage between the seed and finalist steps costs 0 credits. Quote the finalist cost again before step 6.

## Workflow

**Credit cap:** if the user gives a cap, compare it with the worst case before each paid step. If the worst case exceeds it, say so, track the running sum of `creditCost`, and stop before any call where spent + 10 would exceed the cap; report how many finalists fit.

1. Cap seeds at 3; with only 1 seed, note that every candidate will have `overlap_count = 1` and recommend 2–3 seeds. Quote the seed cost (stored-copy estimate and live-fetch worst case); wait for confirmation.
2. **Name-only seeds:** `enrichlayer_work_contact_find(first_name=<first>, last_name=<last>, domain=<domain>, limit=3)`. If a candidate has `validity` `valid`, call `enrichlayer_people_profile_enrich(email=<that address>)` and label the seed "resolved via work email". If none is `valid` (only `catchall`, `invalid` or nothing), report the seed as unresolved and ask for its profile URL; never look up an unverified address as if it were the person's.
3. **Harvest:** `enrichlayer_people_profile_enrich(profile=<seed>)` (or `twitter=<seed>`) per seed. Collect `relatedProfiles[]` (`url`, `name`, `headline`, `location`). Record each seed's current title and function from the `experience[]` entry with no `endDate` (`title`, `seniority`, `jobFunction`, `isDecisionMaker`). If the seed's `experience` is named in `more`, take the title from `jobTitle` + `currentCompanies[]` and do not page. If `relatedProfiles` is listed in `more` instead of `data`, quote the extra 1 credit per page before `enrichlayer_results_more(cursor=...)`.
4. **Triage (0 credits):** normalize `url` (lowercase, strip query strings, trailing slashes and `www.`), drop the seeds themselves, and deduplicate peers by normalized `url` only (never by display name — distinct profile URLs can share a name), merging duplicates across seeds into `overlap_count`. Parse the `"Title at Company"` snippet in `relatedProfiles[].headline`; drop candidates matching `exclude_companies` or `exclude_titles`.
5. **Score:** when `target_titles` is not given, derive keywords from each seed's current title: the full phrase and its head noun (e.g. `Founding Partner`, `Partner`), and state them in the output. Rank deterministically by (a) `overlap_count` (seen by ≥ 2 seeds ranks highest), (b1) full-phrase title match, then (b2) head-noun match, (c) same metro or state as a seed, (d) same country as a seed, (e) original order in the seed's `relatedProfiles[]`. Keep the top `top_n` (max 15). The Match Reason column names the deciding criterion for every pick and every near-miss (e.g. "lost to X on (e) list order"); never call a pick a judgment call. Quote `top_n × 1` (+ company checks, + `top_n × 1` if post hooks are wanted) with the live-fetch worst case and confirm.
6. **Verify finalists:** `enrichlayer_people_profile_enrich(profile=<candidate>)` with no sections, so `experience[]` stays in `data`. Confirm the current role from the `experience[]` entry with no `endDate` (`title`, `company.name`, `company.url`) — `relatedProfiles[].headline` can be stale. Drop finalists whose verified role or employer fails the filters (match employers by normalized `company.url`), and say so. Stamp each with `meta.updatedAt`. If `experience` is named in `more` instead of `data`, verify from top-level `jobTitle` + `currentCompanies[]`, label the row `verified (summary fields)`, and omit `company.url`. With more than one `currentCompanies[]` entry, report the one that also appears in the `headline`; if none matches, show the first as `<name> (+N others, employer unconfirmed)`. Page `experience` with `enrichlayer_results_more` (1 credit per finalist, quoted first) only when `exclude_companies` or `verify_companies` needs `company.url`.
7. **Company check** (optional): `enrichlayer_company_enrich(url=<experience[].company.url>)` once per unique employer; report primary `industries[]`, `companySize.range` and `location` (`type: "hq"`) against the ICP.
8. **Hooks:** one line per verified finalist.
   - **Role hooks (default, 0 extra credits):** from `headline`, verified `experience[]`, `jobTitle`, `currentCompanies[]` and paraphrased `about`; prefer `headline`, and never present a past role as current. Label `posts not fetched` unless 8b runs.
   - **8b. Post hooks (optional):** only when the user asks for them (`post_hooks`), quote `top_n × 1` credits (worst case +9 each) and confirm, then call `enrichlayer_people_profile_enrich(profile=<finalist>, activities="include")` and use dated `activities.posts[]` (`title`, `url`, `publishedDate`). Use `publishedDate` when present; otherwise date the post for 0 credits from its activity ID: `url` containing `urn:li:activity:<id>` → `BigInt(id) >> 22n` = Unix epoch ms → UTC `YYYY-MM-DD` (for reshares this is the original post date, an upper bound on age). Prefer posts from the last 90 days and cite the date; posts with neither are `undated`, rank below dated ones, and are never called recent. With no post, `activities.articles[]` may be used. Label any hook older than 90 days `old (YYYY-MM-DD)`. If `activities.posts` is named in `more`, label the role hook `posts not paged (N available, 1 credit)` and page once only on approval; if the answer has no `activities.posts` at all, label it `no posts on file`. Never present a role hook as an activity hook. **Never quote the person's `about` text verbatim.**

If every seed returns no `relatedProfiles`, the skill says so and searches with the seeds' traits (see [Finding people](#finding-people)), or takes more seed profile URLs from the user. It does not guess names.

### Finding people

Use this when the seeds return no or too few `relatedProfiles`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(cfo OR (chief financial officer))", "company": {"industry": "<seed employer's industry>", "employeeCount": {"min": 50, "max": 500}}}, "location": {"countryCode": ["US"]}}, pageSize=10)`: build the filters from the seeds' current roles.
   Every filter must come from a seed or from the user; show the filters before searching. Label these people "found by search", with no overlap score. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

**Summary:** `V` of `top_n` verified from `S` seeds; title keywords used (given or derived).

**Verified Finalists**

| Name | Verified Title | Company | Location | Overlap | Match Reason | Hook (label) | Profile | Data as of |
|---|---|---|---|---|---|---|---|---|

**Dropped**

| Name | Reason (`stale snippet`, `excluded employer`, `not found`, `unavailable`) | Replaced by |
|---|---|---|

**Credits:** estimated `X` (stored copies; worst case `Y` if fetched live) · actual `Z` (sum of `creditCost`).

**Next steps:** required costed options, e.g. "page posts for 3 finalists: 3 credits; verify next candidate: 1 credit (10 worst case)".

**Unenriched Graph Pool** — `N` unique peers harvested from `S` seeds; `K` seen by ≥ 2 seeds; `E` excluded. One row per kept peer (never collapse rows); `N` − `E` must equal the row count.

| Candidate | Headline (unverified) | Overlap Count | Match Reason |
|---|---|---|---|

JSON:

```json
{"seeds": [{"url": "", "title": "", "resolved_via": "profile | twitter | work email"}], "pool_size": 0, "finalists": [{"url": "", "fullName": "", "verified_title": "", "verified_from": "experience | summary fields", "company": {"name": "", "url": ""}, "location": {"city": "", "country": ""}, "overlap_count": 0, "match_reason": "", "hook": "", "hook_source": "post | article | role", "hook_label": "posts not fetched | posts not paged (N available, 1 credit) | no posts on file | old (YYYY-MM-DD) | null", "hook_date": "YYYY-MM-DD | undated", "updatedAt": "", "dropped_reason": null}], "title_keywords": [], "credits_estimated": 0, "credits_worst_case": 0, "credits_actual": 0, "next_steps": [{"action": "", "credits": 0}], "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Condition | Action |
|---|---|
| Seed returns no `relatedProfiles` (field missing) | Report it; continue with other seeds. If all are empty, search with the seeds' traits (see [Finding people](#finding-people)) or ask for more seed profile URLs. |
| Name-only seed has no `valid` work email candidate | Report `seed unresolved` (0 credits when not found); ask for the profile URL; continue. |
| Finalist `experience` or `activities.posts` named in `more` | `experience`: verify from `jobTitle` + `currentCompanies[]` as `verified (summary fields)`; `enrichlayer_results_more` (1 credit, quoted) only if `company.url` is needed for exclusions or company checks. Posts: role hook labelled `posts not paged (N available, 1 credit)`; page once only on approval. |
| Worst case exceeds the user's credit cap | Say so before the step; stop before any call where spent + 10 > cap and report how many finalists fit. |
| Finalist role changed on verification | Move to dropped with `stale snippet`. If the user pre-approved a budget or cap and spent + 10 ≤ cap, verify the next-ranked candidate automatically (repeat until `top_n` verified or the pool or cap is exhausted) and say so; otherwise ask. |
| Fewer candidates than `top_n` | Verify all available and say so. |
| 400 | Fix the parameter (one identifier per call, sections as `"include"`) and retry once. |
| 401 | Stop; the MCP connection needs re-authorization. |
| 403 | Out of credits or no access: stop, return the unenriched pool and any finalists verified so far, with the actual credits spent. |
| 404 | Profile not found (free): mark the seed or finalist `not found` and continue. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh fetch: retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. Not charged. |
| 429 | Back off and retry once. |
| 5xx | Retry once; if it fails again, mark the item `unavailable` and continue. Not charged. |
