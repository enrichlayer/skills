---
name: lookalike-buyers
description: Finds lookalike decision-makers from 1–3 seed ideal buyers by harvesting Enrich Layer relatedProfiles peers, scoring overlap across seeds, filtering by title and exclusions, and verifying only the top finalists — at roughly 1 credit per seed plus 1 per finalist from stored copies. Use when the user says "find more buyers like this", "lookalike buyers", "people similar to my best champion", or "clone my ideal buyer".
---

# Lookalike Buyers

Expand a few proven buyers into a short, verified list of similar decision-makers using the profile co-view graph (`relatedProfiles[]`) instead of a broad people search. Person search is not available on v3 yet, so when the graph comes back empty the skill asks for more seeds rather than searching.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seeds` | Yes | — | 1–3 ideal buyers: profile URLs, X URLs, or first name + last name + company domain. Recommend 2–3 seeds: a single seed gives every candidate `overlap_count = 1`, so ranking by overlap is not meaningful. |
| `target_titles` | No | Inferred from seeds | Title/function keywords, e.g. `CFO`, `VP Finance`, `Controller`. |
| `exclude_companies` | No | — | Current customers or competitors (names, domains or company profile URLs). |
| `exclude_titles` | No | `intern`, `student`, `assistant` | Title keywords to drop. When seeds are executives/founders, also add content/editorial titles (`content strategist`, `technical writer`, `UX writer`). |
| `top_n` | No | 5 | Finalists to verify (max 15). |
| `verify_companies` | No | `false` | Add firmographic ICP checks for finalists' employers. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Every answer carries `creditCost`; sum it for the actual total. There is no credit-balance tool.

| Tool | Credits (stored copy) | When |
|---|---|---|
| `get_person_profile(profile=<seed url>)` | 1 per seed | Harvest `relatedProfiles[]` and the seed's current role. |
| `get_person_profile(twitter=<seed x url>)` | 1 per seed | Seeds given as X URLs. |
| `find_work_emails(first_name=..., last_name=..., domain=..., limit=3)` | 1 (0 when not found) | Only for name-only seeds. |
| `get_person_profile(email=<valid candidate>)` | 1 | Name-only seeds, only with a candidate whose `validity` is `valid`. |
| `get_more(cursor=...)` | 1 per page | Only if a seed's `relatedProfiles` is left out of `data` and named in `more`. |
| `get_person_profile(profile=<finalist url>, activities="include")` | 1 per finalist (`activities` free) | Verify current role and employer; dated posts for hooks. |
| `get_company_profile(url=<employer url>)` | 1 per unique company | Only when `verify_companies` is true; `industries[]`, `companySize`, `location` are in the base profile. |

- Estimate: `seeds × 1 (+1 per name-only seed) + top_n × 1 (+1 per unique finalist company)`. Example: 3 seeds, `top_n=5`, no company checks = **8 credits** from stored copies. Worst case +9 per profile fetched live (not looked up in the last 30 days): 8 + 8 × 9 = **80 credits**.
- With company checks for 5 distinct employers: 13 credits stored, up to 13 + 13 × 9 = 130 worst case.
- 404s and errors are free. Candidate triage between the seed and finalist steps costs 0 credits. Quote the finalist cost again before step 6.

## Workflow

1. Cap seeds at 3; with only 1 seed, note that every candidate will have `overlap_count = 1` and recommend 2–3 seeds. Quote the seed cost (stored-copy estimate and live-fetch worst case); wait for confirmation.
2. **Name-only seeds:** `find_work_emails(first_name=<first>, last_name=<last>, domain=<domain>, limit=3)`. If a candidate has `validity` `valid`, call `get_person_profile(email=<that address>)` and label the seed "resolved via work email". If none is `valid` (only `catchall`, `invalid` or nothing), report the seed as unresolved and ask for its profile URL; never look up an unverified address as if it were the person's.
3. **Harvest:** `get_person_profile(profile=<seed>)` (or `twitter=<seed>`) per seed. Collect `relatedProfiles[]` (`url`, `name`, `headline`, `location`). Record each seed's current title and function from the `experience[]` entry with no `endDate` (`title`, `seniority`, `jobFunction`, `isDecisionMaker`). If `relatedProfiles` is listed in `more` instead of `data`, quote the extra 1 credit per page before `get_more(cursor=...)`.
4. **Triage (0 credits):** normalize `url` (lowercase, strip query strings, trailing slashes and `www.`), drop the seeds themselves, and deduplicate peers by normalized `url` only (never by display name — distinct profile URLs can share a name), merging duplicates across seeds into `overlap_count`. Parse the `"Title at Company"` snippet in `relatedProfiles[].headline`; drop candidates matching `exclude_companies` or `exclude_titles`.
5. **Score:** `overlap_count` first (seen by ≥ 2 seeds ranks highest), then title/function keyword match to `target_titles` (or the seeds' `seniority` and `jobFunction`), then location match. Keep the top `top_n` (max 15). Quote `top_n × 1` (+ company checks) with the live-fetch worst case and confirm.
6. **Verify finalists:** `get_person_profile(profile=<candidate>, activities="include")`. Confirm the current role from the `experience[]` entry with no `endDate` (`title`, `company.name`, `company.url`) — `relatedProfiles[].headline` can be stale. Drop finalists whose verified role or employer fails the filters (match employers by normalized `company.url`), and say so. Stamp each with `meta.updatedAt`.
7. **Company check** (optional): `get_company_profile(url=<experience[].company.url>)` once per unique employer; report primary `industries[]`, `companySize.range` and `location` (`type: "hq"`) against the ICP.
8. **Hooks:** one line per verified finalist grounded in verified `experience[]` and dated `activities.posts[]` (`title`, `url`, `publishedDate`). Use `publishedDate` when present; otherwise date the post for 0 credits from its activity ID: `url` containing `urn:li:activity:<id>` → `BigInt(id) >> 22n` = Unix epoch ms → UTC `YYYY-MM-DD` (for reshares this is the original post date, an upper bound on age). Prefer posts from the last 90 days and cite the date; posts with neither are `undated`, rank below dated ones, and are never called recent. **Never quote the person's `about` text verbatim.**

Not available on v3 yet: person search. If every seed returns no `relatedProfiles`, the skill says so and asks the user for more seed profile URLs (or a CSV of candidate profile URLs to verify); it does not guess names or run extra paid lookups to fill the pool.

## Output Format

**Unenriched Graph Pool** — `N` unique peers harvested from `S` seeds; `K` seen by ≥ 2 seeds; `E` excluded.

| Candidate | Headline (unverified) | Overlap Count | Match Reason |
|---|---|---|---|

**Verified Finalists**

| Name | Verified Title | Company | Location | Overlap | Hook | Profile | Data as of |
|---|---|---|---|---|---|---|---|

**Credits:** estimated `X` (stored copies; worst case `Y` if fetched live) · actual `Z` (sum of `creditCost`).

JSON:

```json
{"seeds": [{"url": "", "title": "", "resolved_via": "profile | twitter | work email"}], "pool_size": 0, "finalists": [{"url": "", "fullName": "", "verified_title": "", "company": {"name": "", "url": ""}, "location": {"city": "", "country": ""}, "overlap_count": 0, "hook": "", "hook_date": "YYYY-MM-DD | undated", "updatedAt": "", "dropped_reason": null}], "credits_estimated": 0, "credits_worst_case": 0, "credits_actual": 0, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Condition | Action |
|---|---|
| Seed returns no `relatedProfiles` (field missing) | Report it; continue with other seeds. If all are empty, say person search is not available on v3 yet and ask for more seed profile URLs. |
| Name-only seed has no `valid` work email candidate | Report `seed unresolved` (0 credits when not found); ask for the profile URL; continue. |
| Finalist role changed on verification | Move to dropped with `stale snippet` reason; do not backfill without confirmation. |
| Fewer candidates than `top_n` | Verify all available and say so. |
| 400 | Fix the parameter (one identifier per call, sections as `"include"`) and retry once. |
| 401 | Stop; the MCP connection needs re-authorization. |
| 403 | Out of credits or no access: stop, return the unenriched pool and any finalists verified so far, with the actual credits spent. |
| 404 | Profile not found (free): mark the seed or finalist `not found` and continue. |
| 409 | Stored copy older than `maxAgeSeconds` and no fresh fetch: retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. Not charged. |
| 429 | Back off and retry once. |
| 5xx | Retry once; if it fails again, mark the item `unavailable` and continue. Not charged. |
