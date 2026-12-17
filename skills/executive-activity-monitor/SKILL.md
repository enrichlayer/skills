---
name: executive-activity-monitor
description: Monitors 1–15 target buyers, champions, executives, or key accounts using Enrich Layer person activities.posts and the dated company post archive, surfaces net-new posts since an optional prior snapshot, and writes link-verified engagement hooks. People need a profile URL (name + company domain resolves only through a valid work email). Use when the user says "what are my execs posting", "monitor these champions", "activity watchlist", or "give me hooks from recent posts".
---

# Executive Activity Monitor

Watch a short list of people and accounts through their dated post feeds and turn real, linked posts into timely outreach or engagement hooks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `people` | One of | — | Profile URLs (preferred), or full name + company domain. v3 has no person lookup by name; name-only people are resolved only through a `valid` work email (step 2). |
| `accounts` | One of | — | Company profile URLs. 1–15 targets total across `people` + `accounts`. |
| `prior_snapshot` | No | — | JSON from a previous run (`seen_links[]` per target). Enables net-new detection. |
| `window_days` | No | 30 | Look-back for dated company posts and person `activities.posts[]`. |
| `min_likes` | No | `0` | Drop company posts with fewer `likes` (e.g. `25` filters low-engagement promo posts on busy feeds). |
| `monitor_funding` | No | `false` | Adds a `get_company_profile` call with `funding="include"` per account. |
| `max_age_seconds` | No | `604800` | Oldest stored profile accepted (7 days, so this week's posts show up). `2592000` (30 days) avoids most live fetches. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | When |
|---|---|---|
| `get_person_profile(profile=<url>, activities="include", maxAgeSeconds=604800)` | 1 per person (`activities` is free); +9 if fetched live | Every person. |
| `find_work_emails(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when the person is not found) | Only for people given by name instead of URL. |
| `get_person_profile(email=<valid candidate>, activities="include", maxAgeSeconds=604800)` | 1; +9 if fetched live | Instead of the URL call, for a name-only person with a `valid` candidate. |
| `get_company_posts(url=<url>, page=1, pageSize=50)` | 0 | Every account: dated post archive, newest first. |
| `get_company_profile(url=<url>, funding="include", maxAgeSeconds=604800)` | 1, +1 when `funding` returns data; +9 if fetched live | Only when `monitor_funding` is true. |
| `get_more(cursor=...)` | Same as the lookup that produced it (0 for post pages) | Only if `activities.posts` is left out of `data` and named in `more`. |

- Estimate (stored copy): `people × 1` + `name-only people × 1` + (`monitor_funding` ? `accounts × 2` : 0). Example: 8 people + 4 accounts = **8 credits**; with `monitor_funding` = **16 credits**.
- Worst case: +9 per profile fetched live. `maxAgeSeconds=604800` makes live fetches likely for profiles not refreshed this week: 8 people + 4 accounts = up to **80 credits** (up to **124** with `monitor_funding`). Quote both numbers and wait for confirmation.
- There is no credit-balance tool. Report the actual total from the summed `creditCost` of every answer next to the estimate. 404s and errors are free.

## Workflow

1. Deduplicate and cap at 15 targets. Quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
2. **Name-only people:** v3 has no person lookup by name and company. With a confirmed company domain, call `find_work_emails(full_name=<name>, domain=<domain>, limit=3)`. Only a candidate whose `validity` is `"valid"` is used: `get_person_profile(email=<candidate>, activities="include", maxAgeSeconds=604800)`, labelled "resolved via work email". No candidate, or only `catchall` / `invalid` ones → mark `unresolved — profile URL needed`, say v3 cannot look this person up by name, and skip them. Never guess a profile URL or username.
3. **People:** `get_person_profile(profile=<url>, activities="include", maxAgeSeconds=604800)`. Read `activities.posts[]` (`title`, `url`, `publishedDate`, `likes`, `comments`, up to 100) and `activities.articles[]` when present; never invent articles. Stamp the profile with `meta.updatedAt`. **Never quote the person `about` text verbatim.**
   - **Dating:** use `publishedDate` as given (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`; a partial date sorts last within its period). When `publishedDate` is missing and `url` contains `urn:li:activity:<id>` (or `activity-<id>`), decode it for 0 credits: `Number(BigInt(id) >> 22n)` = Unix epoch ms → UTC `YYYY-MM-DD`, labelled `decoded (original post date)`; for reshares this is the original post's date, an upper bound on activity age. Neither available → `undated`.
   - Apply `window_days` to person posts exactly like company posts; out-of-window posts are listed as context, never as signals.
4. **Accounts:** `get_company_posts(url=<url>, page=1, pageSize=50)`. Read `posts[]` (`title`, `url`, `publishedDate`, `likes`, `comments`) and `total`. Posts are newest first, undated last: request `page=2` (free) only when the oldest dated post on page 1 is still inside `window_days`. Keep posts within `window_days` and with `likes >= min_likes`; report how many `min_likes` filtered out. When `monitor_funding`, also call `get_company_profile(url=<url>, funding="include", maxAgeSeconds=604800)` and compare `funding.summary.lastRoundDate`, `lastRoundType` and `funding.rounds[]` against the snapshot; a round announced inside `window_days` is a signal. No `funding` section → "funding not on file".
5. **Delta:** if `prior_snapshot` is supplied, an item is net-new when its key is not in that target's `seen_links[]`. The key is the post `url`; linkless posts are keyed by `publishedDate` + the first sentence of `title` (posts with no `title`, such as bare reposts, by `publishedDate` alone). Without a snapshot (first run), only in-window dated posts are current signals; say no baseline existed. Out-of-window and `undated` posts are recorded in `seen_links[]` for the next run but produce no signal and no hook.
6. **Rank signals:** company posts by recency then `likes`; person posts by date then `likes`; `undated` posts rank below every dated item (never invent a date). Never drop an item just because `url` is missing — keep it under its fallback key and show `"no link"` in the Link column.
7. **Hooks:** for each target with an in-window signal, write a 1–2 sentence opener that references ONLY the text of a real post `title`, its date, and its exact `url` (or `"no link"`). Never write a hook on an out-of-window or `undated` post on a first run; with a snapshot, a net-new `undated` post may be hooked only as "your post on …" with no recency claim. No signal → no hook.
8. Emit a new snapshot (`seen_links[]` per target) and the actual credit total (sum of `creditCost`) next to the estimate.

## Output Format

**Top Signal Posts**

| Target | Type (person post / company post / funding round) | Date (`publishedDate`, decoded activity ID, or `announcedDate`) | Snippet (paraphrased) | Link | Likes |
|---|---|---|---|---|---|

**Quiet / Unchanged Watchlist**

| Target | Reason (`activities.posts` not on file, no in-window posts, only `undated` posts, no delta from prior snapshot, or `unresolved — profile URL needed`) |
|---|---|

**Link-Verified Hooks**

| Target | Hook | Source Link |
|---|---|---|

JSON snapshot:

```json
{"as_of": "YYYY-MM-DD", "targets": [{"id": "https://www.linkedin.com/in/example-cfo", "type": "person", "profile_updated_at": "meta.updatedAt", "seen_links": [""], "new_signals": [{"title": "", "url": "", "date": "YYYY-MM-DD | undated", "date_source": "publishedDate|activity_id_decode|announcedDate", "in_window": true}]}], "credits_estimated": 0, "credits_worst_case": 0, "credits_actual": 0}
```

## Error Handling

| Condition | Action |
|---|---|
| `activities.posts` not on file / no in-window company posts | List under Quiet; no hook. Report as "not on file", never as zero posts. |
| `find_work_emails` finds no `valid` candidate | Mark `unresolved — profile URL needed`; state that v3 has no person lookup by name; skip that person (0 credits when not found). |
| Post without `publishedDate` or decodable ID | Label `undated`; no hook on a first run; rank below dated items. |
| `publishedDate` is `YYYY` or `YYYY-MM` | Show it as given and sort it last within that period; treat window checks on a partial date as approximate. |
| 400 | Bad parameter (e.g. malformed URL); fix the input or skip that target and report it. |
| 401 | Authentication failed; stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access; stop, report what finished and the credits spent so far. |
| 404 | Mark `not found` (free); keep it in the snapshot so it is retried next run. |
| 409 | A fresh copy could not be fetched; retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the posts with that age (not charged). |
| 429 / 5xx | Back off and retry once; report skipped targets. |
| More than 15 targets | Process the first 15; list the rest as deferred. |
