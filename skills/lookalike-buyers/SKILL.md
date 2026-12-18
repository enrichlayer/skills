---
name: lookalike-buyers
description: Finds lookalike decision-makers from 1–3 seed ideal buyers by harvesting Enrich Layer people_also_viewed peers, scoring overlap across seeds, filtering by title and exclusions, and verifying only the top finalists — at roughly 1 credit per seed plus 1 per finalist. Use when the user says "find more buyers like this", "lookalike buyers", "people similar to my best champion", or "clone my ideal buyer".
---

# Lookalike Buyers

Expand a few proven buyers into a short, verified list of similar decision-makers using the profile co-view graph instead of a costly broad search.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `seeds` | Yes | — | 1–3 ideal buyers: profile URLs, X URLs, or first name + last name + company domain. Recommend 2–3 seeds: a single seed gives every candidate `overlap_count = 1`, so ranking by overlap is not meaningful. |
| `target_titles` | No | Inferred from seeds | Title/function keywords, e.g. `CFO`, `VP Finance`, `Controller`. |
| `exclude_companies` | No | — | Current customers or competitors (names or domains). |
| `exclude_titles` | No | `intern`, `student`, `assistant` | Title keywords to drop. When seeds are executives/founders, also add content/editorial titles (`content strategist`, `technical writer`, `UX writer`). |
| `top_n` | No | 5 | Finalists to verify (max 15). |
| `verify_companies` | No | `false` | Add firmographic ICP checks for finalists' employers. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | When |
|---|---|---|
| `enrich_credit_balance()` | 0 | Quote before paid calls. |
| `enrich_person_lookup(first_name=..., last_name=..., company_domain=...)` | 2 (charges on null; 3 with `enrich_profile="enrich"`) | Only for name-only seeds. |
| `enrich_person_profile(profile_url=..., use_cache="if-present")` | 1 per seed | Harvest `people_also_viewed[]`. |
| `enrich_person_profile(twitter_profile_url=..., use_cache="if-present")` | 1 per seed | Seeds given as X URLs. |
| `enrich_person_profile(profile_url=..., use_cache="if-present")` | 1 per finalist | Verify current role and employer. |
| `enrich_company_profile(url=..., extra="include", use_cache="if-present")` | 2 per unique company | Only when `verify_companies` is true. |

- Estimate: `seeds × 1 (+2 per name-only seed) + top_n × 1 (+2 per unique finalist company)`. Example: 3 seeds, `top_n=5`, no company checks = **8 credits** — a fraction of `enrich_person_search` at 3 credits per returned URL.
- Candidate triage between the seed and finalist steps costs 0 credits. Quote the finalist cost again before step 6.

## Workflow

1. Cap seeds at 3; with only 1 seed, note that every candidate will have `overlap_count = 1` and recommend 2–3 seeds. `enrich_credit_balance()`; quote the seed cost; confirm.
2. Resolve name-only seeds with `enrich_person_lookup(first_name=<first>, last_name=<last>, company_domain=<domain>)`. Unresolved seeds are reported and skipped.
3. **Harvest:** `enrich_person_profile(profile_url=<seed>, use_cache="if-present")` per seed. Collect `people_also_viewed[]` (`link`, `name`, `summary`, `location`; up to ~57 per profile). Record each seed's current title and function from `experiences[]` with `ends_at == null`.
4. **Triage (0 credits):** normalize `link` (lowercase, strip query strings and trailing slashes), drop the seeds themselves, and deduplicate peers by normalized `link` only (never by display name — distinct LinkedIn URLs can share a name), merging duplicates across seeds into `overlap_count`. Parse the `"Title at Company"` snippet in `people_also_viewed[].summary`; drop candidates matching `exclude_companies` or `exclude_titles`.
5. **Score:** `overlap_count` first (seen by ≥ 2 seeds ranks highest), then title/function keyword match to `target_titles` (or the seeds' seniority and function), then location match. Keep the top `top_n` (max 15). Quote `top_n × 1` (+ company checks) and confirm.
6. **Verify finalists:** `enrich_person_profile(profile_url=<candidate>, use_cache="if-present")`. Confirm the current role from `experiences[]` with `ends_at == null` — `people_also_viewed[].summary` can be stale. Drop finalists whose verified role or employer fails the filters, and say so.
7. **Company check** (optional): `enrich_company_profile(url=<employer url>, extra="include", use_cache="if-present")` once per unique employer; report industry and size against the ICP.
8. **Hooks:** one line per verified finalist grounded in verified `experiences[]` and dated `activities[]`. Date each activity for 0 credits from its LinkedIn activity ID: `link` containing `urn:li:activity:<id>` → `BigInt(id) >> 22n` = Unix epoch ms → UTC `YYYY-MM-DD` (for reshares and likes this is the original post date, an upper bound on age). Prefer activities from the last 90 days and cite the decoded date; activities without a decodable ID are `undated`, rank below dated ones, and are never called recent. **Never quote the person `summary` verbatim.**

## Output Format

**Unenriched Graph Pool** — `N` unique peers harvested from `S` seeds; `K` seen by ≥ 2 seeds; `E` excluded.

| Candidate | Snippet (unverified) | Overlap Count | Match Reason |
|---|---|---|---|

**Verified Finalists**

| Name | Verified Title | Company | Location | Overlap | Hook | Profile |
|---|---|---|---|---|---|---|

JSON:

```json
{"seeds": [{"profile_url": "", "title": ""}], "pool_size": 0, "finalists": [{"profile_url": "", "name": "", "verified_title": "", "company": {"name": "", "linkedin_url": ""}, "overlap_count": 0, "hook": "", "hook_date": "YYYY-MM-DD | undated", "dropped_reason": null}], "credits_estimated": 0, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Condition | Action |
|---|---|
| Seed returns `people_also_viewed == []` | Report it; continue with other seeds. If all are empty, suggest `enrich_person_search` with a quoted cost. |
| Seed lookup returns null | Report `seed unresolved` (credits charged); continue. |
| Finalist role changed on verification | Move to dropped with `stale snippet` reason; do not backfill without confirmation. |
| Fewer candidates than `top_n` | Verify all available and say so. |
| HTTP 429 | Back off and retry once. |
| Insufficient credits | Stop before finalist verification and return the unenriched pool. |
