---
name: signal-led-outreach
description: Drafts a concise cold email for one person grounded in a single verifiable, dated Enrich Layer signal (their posts or articles, a role change, a company post, or a funding round), with opt-in work email lookup; job-listing hooks are not available on v3 yet. Use when the user says "write a cold email to this person", "signal-based outreach", or "personalize an email from their LinkedIn".
---

# Signal-Led Outreach

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Find one real, dated hook for a prospect and write a short email around it — or a clearly labelled role-based fallback when no recent hook exists.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `profile_url` | Yes* | — | LinkedIn person URL. *Or `first_name` + `last_name` + `company_domain` (resolved via work email, see step 2). |
| `company_url` | No | Current employer from profile | LinkedIn company URL. |
| `offer` | No | from `.enrichlayer/gtm-context.md` | One line on what you sell. |
| `signal_window_days` | No | 90 | Max age of a usable hook. |
| `find_email` | No | `false` | Opt-in work email (`workEmail="include"`, then `enrichlayer_work_contact_find`). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Notes |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds the person by name and company when none are supplied (teasers only) |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Only when no `profile_url`, or as the email fallback |
| `enrichlayer_people_profile_enrich` | 1 base; `activities` 0; +1 per work email returned with `workEmail="include"` | Always |
| `enrichlayer_company_enrich` | 1 base; +1 `funding` when it returns rounds; `activities` 0 | Always |
| `enrichlayer_company_posts` | 0 | Only when the 10 newest company posts are all still inside the window |

- Typical (stored copies): **2–3 credits** per prospect (person 1 + company 1, +1 when the company has funding rounds). **+1** with `find_email` (one work email returned, or one `enrichlayer_work_contact_find` call). **+1** when the person is resolved from name + domain (`enrichlayer_work_contact_find`; that call also yields the email).
- Worst case: +9 per profile fetched live (not looked up in the last 30 days) — up to **+18** per prospect, so a single prospect can reach 21–23 credits.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy figure plus the live worst case) before the paid calls; for more than one prospect or above 20 credits, wait for confirmation. Report the actual total from the summed `creditCost`.

## Workflow

1. Quote the estimate (see above); for a batch, wait for confirmation.
2. No `profile_url` → search by name and company (see [Finding people](#finding-people)). If that finds nobody and `company_domain` is confirmed: `enrichlayer_work_contact_find(first_name=<first_name>, last_name=<last_name>, domain=<company_domain>, limit=3)`. Only a candidate whose `validity` is `"valid"` may be used: `enrichlayer_people_profile_enrich(email=<that address>, activities="include")`, labelled "resolved via work email". No `valid` candidate → stop and ask for the profile URL; never look up `catchall` candidates or guess a URL.
3. `enrichlayer_people_profile_enrich(profile=<profile_url>, activities="include")` (add `workEmail="include"` when `find_email=true`). Collect `activities.posts[]` (`title`, `url`, `publishedDate` — the richest hook source, up to 100), `activities.articles[]` (`title`, `publishedDate`; often absent — skip it gracefully), `headline`, `jobTitle`, and `experience[]` (current role = entry with no `endDate`; its `startDate` and `company.url`). **Never quote `about` verbatim** and never build the hook from it.
4. `enrichlayer_company_enrich(url=<company_url>, funding="include", activities="include")`, where `company_url` defaults to the current role's `company.url`. Collect `activities.posts[]` (10 newest, `publishedDate` — announcements and launches), `funding.rounds[]` (`announcedDate`, `fundingType`, `moneyRaisedUsd`), `domain.resolved`, `jobs.count`, `meta.updatedAt`. If the 10th company post is still inside the window, page the archive with `enrichlayer_company_posts(url=<company_url>, page=1, pageSize=30)` (free).
5. Job-listing hooks are **not available on v3 yet** (no job search; `jobs.count` gives only the number of open postings, with no titles or dates). Do not use jobs as a hook and never name a role the company is hiring for. `jobs.count` may appear as context only ("N open postings on the company profile as of `meta.updatedAt`").
6. Date every post: use `publishedDate`. When it is missing, a `url` containing `urn:li:activity:<id>` (or `activity-<id>`) encodes its timestamp for 0 credits: `Number(BigInt(id) >> 22n)` = Unix epoch ms → UTC `YYYY-MM-DD`. For reshares the ID is the original post's date, so it is an upper bound on age. Posts with neither are labelled `undated`. Dates given as `YYYY` or `YYYY-MM` stay at that precision.
7. `cutoff` = today − `signal_window_days`. Every hook must have a date ≥ cutoff; a `YYYY-MM` date passes only if the whole month is inside the window. Never call a post "recent" unless its date passes the cutoff.
8. Pick one hook by priority: in-window person post relevant to `offer` > in-window company post > new role (`startDate` ≤ 90 days ago) > company funding round (`announcedDate`) > prospect article (only if `activities.articles[]` is present) > `undated` person post (last resort; reference it as "your post on …" with no recency claim and label it `undated`).
9. Draft ≤ 120 words: subject ≤ 6 words; line 1 cites the hook with its date; 1–2 lines linking hook to `offer`; one soft CTA. No hook → role/priority fallback, labelled "fallback: no dated signal".
10. If `find_email=true`: use a `contactInformation.emails[]` entry with `type: "work"` from step 3. None → `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain.resolved>, limit=3)`. Report only a `valid` candidate as found; `catchall` is reported as "unconfirmed (catch-all domain)". Personal email/phone only if the user explicitly opts in (`personalEmail` / `phoneNumber`, +1 per item returned).
11. Never fabricate signals or fields; stamp every claim with its API date, and the profile with `meta.updatedAt`. Report the actual credit total from the summed `creditCost`.

### Finding people

Use this when there is a name and company but no `profile_url`. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Search only with the name and company the user gave. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches: show them and let the user choose. None: the person may have left or be listed under another name, so ask for a profile URL or email. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Field | Value |
|---|---|
| Hook | Post on warehouse automation (publishedDate 2026-11-28) or company post (publishedDate 2026-11-30) |
| Subject | … |
| Body | … |
| Work email | found (valid) / unconfirmed (catch-all) / not found / not requested |
| Credits | estimate 3 / actual 3 (summed `creditCost`) |

JSON:

```json
{"prospect": {"name": "", "jobTitle": "", "profile_url": "", "resolved_via": "profile_url|work_email"}, "hook": {"type": "person_post|company_post|new_role|funding|article|undated_post|fallback", "detail": "", "date": "YYYY-MM-DD | YYYY-MM | undated", "date_source": "publishedDate|activity_id_decode|startDate|announcedDate", "source_field": ""}, "subject": "", "body": "", "context": {"jobs_count": null, "company_updated_at": ""}, "work_email": {"status": "found|unconfirmed_catchall|not_found|not_requested", "value": null, "validity": null}, "credits": {"estimate": 0, "actual": 0}, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or domain) — fix the input and retry once. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop; return what finished (draft without the email step if the profiles came back). |
| 404 | Profile not found (free) — ask for a correct URL. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; continue with remaining sources. |
| `enrichlayer_work_contact_find` no `valid` candidate | Report no match; do not guess a URL or an address pattern. |
| No dated signals | Labelled fallback draft. |
| Post without `publishedDate` or decodable ID | Label `undated`; rank below every dated source; never call it recent. |
| Missing `activities.articles[]` / `activities.posts[]` / `funding` | Not on file — skip that source silently and move down the priority list. |
| Job-listing hook requested | Say v3 has no job search yet; offer `jobs.count` as context only. |
