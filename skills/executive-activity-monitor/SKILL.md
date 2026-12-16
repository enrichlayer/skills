---
name: executive-activity-monitor
description: Monitors 1–15 target buyers, champions, executives, or key accounts using Enrich Layer person activities and dated company updates, surfaces net-new posts since an optional prior snapshot, and writes link-verified engagement hooks. Use when the user says "what are my execs posting", "monitor these champions", "activity watchlist", or "give me hooks from recent posts".
---

# Executive Activity Monitor

Watch a short list of people and accounts through their richest live feeds and turn real, linked posts into timely outreach or engagement hooks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `people` | One of | — | Profile URLs, or name + company domain (resolved first). |
| `accounts` | One of | — | Company profile URLs. 1–15 targets total across `people` + `accounts`. |
| `prior_snapshot` | No | — | JSON from a previous run (`seen_links[]` per target). Enables net-new detection. |
| `window_days` | No | 30 | Look-back for dated company `updates[]`. |
| `min_likes` | No | `0` | Drop company `updates[]` with fewer `total_likes` (e.g. `25` filters low-engagement promo posts on busy feeds). |
| `monitor_funding` | No | `false` | Adds `funding_data` to company calls (+1 credit each). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | When |
|---|---|---|
| `enrich_credit_balance()` | 0 | Quote the total before paid calls. |
| `enrich_person_lookup(first_name=..., last_name=..., company_domain=...)` | 2 (charges on null) | Only for people given by name instead of URL. |
| `enrich_person_profile(profile_url=..., use_cache="if-recent")` | 2 per person | Fresh `activities[]` (no `extra` needed). |
| `enrich_company_profile(url=..., use_cache="if-recent")` | 2 per account | Fresh `updates[]`. |
| `enrich_company_profile(url=..., funding_data="include", use_cache="if-recent")` | 3 per account | Instead of the row above when `monitor_funding` is true. |

- Estimate: `people × 2 + accounts × 2` (+1 per account with funding, +2 per name-only person). Example: 8 people + 4 accounts = **24 credits**. Confirm before running.
- `use_cache="if-recent"` is deliberate: monitoring needs fresh feeds. `enrich_credit_balance` lags 5–30 seconds behind charges.

## Workflow

1. Deduplicate and cap at 15 targets. `enrich_credit_balance()`; quote the estimate; wait for confirmation.
2. Resolve name-only people with `enrich_person_lookup(first_name=<first>, last_name=<last>, company_domain=<domain>)`; mark unresolved ones and skip them.
3. **People:** `enrich_person_profile(profile_url=<url>, use_cache="if-recent")`. Read `activities[]` (`title`, `link`, `activity_status`, up to ~38 items). Person `articles[]` is commonly empty live — do not rely on it. **Never quote the person `summary` verbatim.**
4. **Accounts:** `enrich_company_profile(url=<url>, use_cache="if-recent")` (add `funding_data="include"` when `monitor_funding`). Read `updates[]` (up to ~100 items: `posted_on {day, month, year}`, `text`, `article_link`, `total_likes`). Parse `posted_on` as `{day, month, year}`; keep only updates within `window_days` and with `total_likes >= min_likes`; report how many updates `min_likes` filtered out.
5. **Delta:** if `prior_snapshot` is supplied, an item is net-new when its key is not in that target's `seen_links[]`. The key is `link` / `article_link` when present; both are nullable, so linkless updates are keyed by `posted_on` (`YYYY-MM-DD`) + the first sentence of `text` (linkless activities by `title`). Without a snapshot, treat the latest 5 activities and in-window updates as current signals and say no baseline existed; label those activities `undated (age unknown)` — they can be months old.
6. **Rank signals:** dated company updates by recency then `total_likes`; person activities in returned order (they carry no date — label them `undated (age unknown)`; never invent a date). Apply `min_likes` to company updates and state how many were filtered out. Never drop an item just because `link` / `article_link` is `null` — keep it under its fallback key and show `"no link"` in the Link column (still never quote the person `summary` verbatim).
7. **Hooks:** for each target with a signal, write a 1–2 sentence opener that references ONLY the text of a real `activities[].title` or `updates[].text` and includes its exact link (or `"no link"` for linkless items). No signal → no hook.
8. Emit a new snapshot (`seen_links[]` per target) for the next run.

## Output Format

**Top Signal Posts**

| Target | Type (activity / update) | Date | Snippet (paraphrased) | Link | Likes |
|---|---|---|---|---|---|

**Quiet / Unchanged Watchlist**

| Target | Reason (`activities == []`, no in-window updates, or no delta from prior snapshot) |
|---|---|

**Link-Verified Hooks**

| Target | Hook | Source Link |
|---|---|---|

JSON snapshot:

```json
{"as_of": "YYYY-MM-DD", "targets": [{"id": "https://www.linkedin.com/in/example", "type": "person", "seen_links": [""], "new_signals": [{"title": "", "link": "", "date": null}]}], "credits_estimated": 0}
```

## Error Handling

| Condition | Action |
|---|---|
| `activities == []` / no in-window `updates[]` | List under Quiet; no hook. |
| `enrich_person_lookup` returns null | Mark `unresolved` (credits charged); skip that person. |
| 404 on a profile | Mark `not found`; keep it in the snapshot so it is retried next run. |
| `posted_on` missing parts | Show the parts available (e.g. year/month) and sort it last. |
| HTTP 429 / 503 | Back off and retry once; report skipped targets. |
| More than 15 targets | Process the first 15; list the rest as deferred. |
