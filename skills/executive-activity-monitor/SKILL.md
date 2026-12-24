---
name: executive-activity-monitor
description: Monitors 1–15 target buyers, champions, executives, or key accounts using Enrich Layer person activities.posts and the dated company post archive, surfaces net-new posts since an optional prior snapshot, and writes link-verified engagement hooks. People are given by profile URL, or by name + company. Use when the user says "what are my execs posting", "monitor these champions", "activity watchlist", or "give me hooks from recent posts".
---

# Executive Activity Monitor

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Watch a short list of people and accounts through their dated post feeds and turn real, linked posts into timely outreach or engagement hooks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `people` | One of | — | Profile URLs (preferred), or full name + company (step 2). |
| `accounts` | One of | — | Company profile URLs. 1–15 targets total across `people` + `accounts`. |
| `prior_snapshot` | No | — | JSON from a previous run (`seen_links[]` per target). Enables net-new detection. |
| `window_days` | No | 30 | Look-back for dated company posts and person `activities.posts[]`. In window means `publishedDate` >= today − `window_days`, inclusive, in UTC. |
| `min_likes` | No | `0` | Drop company posts with fewer `likes` (e.g. `25` filters low-engagement promo posts on busy feeds). |
| `top_n` | No | `5` | Maximum signals shown per target in Top Signal Posts. |
| `sender_context` | No | — | One line on what the user sells and to whom; used to angle hooks. |
| `monitor_funding` | No | `false` | Adds an `enrichlayer_company_enrich` call with `funding="include"` per account. |
| `max_age_seconds` | No | `604800` | Oldest stored profile accepted (7 days, so this week's posts show up). `2592000` (30 days) avoids most live fetches. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | When |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds a person by name and company when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich(profile=<url>, activities="include", maxAgeSeconds=604800)` | 1 per person (`activities` is free); +9 if fetched live | Every person. |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when the person is not found) | Only for people given by name instead of URL. |
| `enrichlayer_people_profile_enrich(email=<valid candidate>, activities="include", maxAgeSeconds=604800)` | 1; +9 if fetched live | Instead of the URL call, for a name-only person with a `valid` candidate. |
| `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)` | 0 | Every account: dated post archive, newest first. |
| `enrichlayer_company_enrich(url=<url>, funding="include", maxAgeSeconds=604800)` | 1, +1 when `funding` returns data; +9 if fetched live | Only when `monitor_funding` is true. |
| `enrichlayer_results_more(cursor=...)` | Same as the lookup that produced it: 1 after a stored-copy profile. Whether a page after a live-fetched profile costs 1 or 10 is unconfirmed: report that page's `creditCost` | When `activities.posts` is left out of `data` and named in `more` (typical for active posters). |

- Estimate (stored copy), quoted as a range: `people × 1` + up to `people × 1` for `enrichlayer_results_more` + `name-only people × 1` + (`monitor_funding` ? `accounts × 2` : 0). Example: 8 people + 4 accounts = **8–16 credits**; with `monitor_funding` = **16–24 credits**.
- Worst case: +9 per profile fetched live, plus the +1 `enrichlayer_results_more` per person. `maxAgeSeconds=604800` makes live fetches likely for profiles not refreshed this week: 8 people + 4 accounts = up to **88 credits** (up to **132** with `monitor_funding`). Quote both numbers and wait for confirmation.
- `enrichlayer_credits_check` reads the remaining balance for free. Report the actual total from the summed `creditCost` of every answer next to the estimate. 404s and errors are free.

## Workflow

1. Deduplicate and cap at 15 targets. Quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
2. **Name-only people:** search by name and company (see [Finding people](#finding-people)). If that finds nobody and the company domain is confirmed, call `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)`. Only a candidate whose `validity` is `"valid"` is used: `enrichlayer_people_profile_enrich(email=<candidate>, activities="include", maxAgeSeconds=604800)`, labelled "resolved via work email". No candidate, or only `catchall` / `invalid` ones → mark `unresolved — profile URL needed`, and skip them. Never guess a profile URL or username.
3. **People:** `enrichlayer_people_profile_enrich(profile=<url>, activities="include", maxAgeSeconds=604800)`. Read `activities.posts[]` (`title`, `url`, `publishedDate`, `likes`, `comments`, up to 100) and `activities.articles[]` when present; never invent articles. Stamp the profile with `meta.updatedAt`. **Never quote the person `about` text verbatim.**
   - **Dating:** use `publishedDate` as given (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`; a partial date sorts last within its period). When `publishedDate` is missing and `url` contains `urn:li:activity:<id>` (or `activity-<id>`), decode it for 0 credits: `Number(BigInt(id) >> 22n)` = Unix epoch ms → UTC `YYYY-MM-DD`, labelled `decoded (original post date)`; for reshares this is the original post's date, an upper bound on activity age. Neither available → `undated`.
   - If `activities.posts` is named in `more`, read it with `enrichlayer_results_more(cursor=...)` (paid, see Tools).
   - Apply `window_days` to person posts exactly like company posts; out-of-window posts go in the optional Context line, never in signals.
4. **Accounts:** `enrichlayer_company_posts(url=<url>, page=1, pageSize=50)`. Read `posts[]` (`title`, `url`, `publishedDate`, `likes`, `comments`) and `total`. Posts are newest first, undated last: request `page=2` (free) only when the oldest dated post on page 1 is still inside `window_days`. Keep posts within `window_days` and with `likes >= min_likes`; report how many `min_likes` filtered out. Report the newest `publishedDate` in the archive as its coverage date; if it is more than 3 days before today, say posts after that date may not be on file yet, and never claim the window is fully covered beyond it. When `monitor_funding`, also call `enrichlayer_company_enrich(url=<url>, funding="include", maxAgeSeconds=604800)` and compare `funding.summary.lastRoundDate`, `lastRoundType` and `funding.rounds[]` against the snapshot; a round announced inside `window_days` is a signal. No `funding` section → "funding not on file".
5. **Delta:** if `prior_snapshot` is supplied, an item is net-new when its key is not in that target's `seen_links[]`. The key is compact: the numeric activity ID when `url` contains `urn:li:activity:<id>`, otherwise the full `url`; linkless posts are keyed by `publishedDate` + the first sentence of `title` (posts with no `title`, such as bare reposts, by `publishedDate` alone). Without a snapshot (first run), only in-window dated posts are current signals; say no baseline existed. `seen_links[]` holds the key of **every post read**, including out-of-window, `undated` and `min_likes`-filtered ones; never trim it. Those produce no signal and no hook.
6. **Rank signals:** `undated` posts rank below every dated item (never invent a date). Show at most `top_n` signals per target: when more qualify, select the `top_n` by `likes` within the window, then display them by date descending. Always state "showing N of M qualifying posts" per target; when M exceeds 30, suggest raising `min_likes`. Never drop an item just because `url` is missing — keep it under its fallback key and show `"no link"` in the Link column.
7. **Hooks:** at most 2 per target with an in-window signal, each a complete 1–2 sentence opener that references ONLY the text of a real post `title`, its date, and its exact `url` (or `"no link"`). No bracket placeholders (`[X]`, `[your angle]`): with `sender_context`, tie the post to that offer; without it, write a question-style opener about the post only. Company-post hooks are phrased for a contact at that account ("I saw Acme's 3 Dec post on …"), not to the page. Skip condolence or personal-tribute posts and say so. Never write a hook on an out-of-window or `undated` post on a first run; with a snapshot, a net-new `undated` post may be hooked only as "your post on …" with no recency claim. No signal → no hook.
8. Emit a new snapshot and the actual credit total (sum of `creditCost`) next to the estimate.

### Finding people

Use this for people given by name and company. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Search only with the name and company the user gave. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches: show them and let the user choose. None: the person may have left or be listed under another name, so ask for a profile URL or email. Save the profile URL in the snapshot so later runs need no search. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Start with the window: `Window: <start> to <end> (UTC, inclusive)`.

**Top Signal Posts** (per target: "showing N of M qualifying posts"; per account: archive coverage date)

| Target | Type (person post / company post / funding round) | Date (`publishedDate`, decoded activity ID, or `announcedDate`) | Snippet (paraphrased) | Link | Likes |
|---|---|---|---|---|---|

**Context (out of window, no hook)** — optional; one line per notable post with date and link.

**Quiet / Unchanged Watchlist** — targets only, never individual posts. Empty → "None: all targets had in-window signals".

| Target | Reason (`activities.posts` not on file, no in-window posts, only `undated` posts, no delta from prior snapshot, or `unresolved — profile URL needed`) |
|---|---|

**Link-Verified Hooks**

| Target | Hook | Source Link |
|---|---|---|

JSON snapshot (`seen_links`: compact keys of every post read; `new_signals`: every in-window signal that passed the filters, not just the `top_n` shown):

```json
{"as_of": "YYYY-MM-DD", "window_start": "YYYY-MM-DD", "targets": [{"id": "https://www.linkedin.com/in/example-cfo", "type": "person", "profile_updated_at": "meta.updatedAt", "seen_links": ["7401234567890123456"], "new_signals": [{"title": "", "url": "", "date": "YYYY-MM-DD | undated", "date_source": "publishedDate|activity_id_decode|announcedDate", "likes": 0}]}, {"id": "https://www.linkedin.com/company/example", "type": "account", "archive_newest_post_date": "YYYY-MM-DD", "filtered_by_min_likes": 0, "seen_links": [], "new_signals": []}], "credits_estimated": "0–0", "credits_worst_case": 0, "credits_actual": 0}
```

## Error Handling

| Condition | Action |
|---|---|
| `activities.posts` not on file / no in-window company posts | List under Quiet; no hook. Report as "not on file", never as zero posts. |
| `enrichlayer_work_contact_find` finds no `valid` candidate | Mark `unresolved — profile URL needed`; skip that person (0 credits when not found). |
| Post without `publishedDate` or decodable ID | Label `undated`; no hook on a first run; rank below dated items. |
| `publishedDate` is `YYYY` or `YYYY-MM` | Show it as given and sort it last within that period; treat window checks on a partial date as approximate. |
| 400 | Bad parameter (e.g. malformed URL); fix the input or skip that target and report it. |
| 401 | Authentication failed; stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access; stop, report what finished and the credits spent so far. |
| 404 | Mark `not found` (free); keep it in the snapshot so it is retried next run. |
| 409 | A fresh copy could not be fetched; retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the posts with that age (not charged). |
| 429 / 5xx | Back off and retry once; report skipped targets. |
| More than 15 targets | Process the first 15; list the rest as deferred. |
