---
name: deal-war-room
description: Build a self-contained, multi-tab HTML deal workspace (Overview, Stakeholders, Relationship Map, Signals, Plays) for one or more target accounts from Enrich Layer company data, stakeholder profile URLs the user supplies, and an optional LinkedIn Connections.csv export. Use when asked to "build a deal room", "war room for this account", "deal workspace for [company]", or "turn this account dossier into a deal room".
---

# Deal War Room

Turn a target account (or a short list of accounts) into one offline HTML workspace that gives a deal team the account picture, buying committee, warm paths, dated signals, and next plays.

The user supplies the stakeholders (profile URLs, emails, a CRM/CSV export, or the leaders in an `account-dossier` JSON), or the skill finds the buying committee with `enrichlayer_people_search` (see [Finding people](#finding-people)). It verifies and enriches them. Hiring signals are the open-posting count only (`jobs.count`), without titles or dates.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| Company profile URL(s) or domain(s) | Yes | — | 1–5 accounts. Domains are resolved free with `enrichlayer_company_logo_search`; names with `enrichlayer_company_search`. |
| Stakeholders | Yes (for the Stakeholders tab) | — | Profile URLs, work emails, or a CRM/CSV export with one of those per row. Names with no URL or email can be resolved through `enrichlayer_work_contact_find` (see step 6). Without stakeholders the room is built with company data only. |
| Buying-committee roles | No | VP, Head, Director, Chief in Engineering, Operations, Procurement, Finance | Used locally to rank and filter the supplied stakeholders by `title`, `seniority`, `jobFunction`, `isDecisionMaker`. Not a search. |
| Stakeholder cap per account | No | 8 | Bounds `enrichlayer_people_profile_enrich` calls. |
| Connections CSV path | No | none | LinkedIn `Connections.csv` export; parsed locally, never uploaded. |
| Work emails | No | off | Only when the user opts in; uses `workEmail="include"` or `enrichlayer_work_contact_find`. |
| Growth window | No | 6 months | Target age of the older headcount point in `companySize.employeeCountOverTime`. |
| `dossier_json` | No | none | JSON output from `account-dossier` for the same account. Its company URL, firmographics, headcount, funding, posts, open-posting count and leaders are reused, and the matching calls are skipped. |
| Output path | No | `deal-war-room.html` | HTML written by `scripts/build_war_room.py`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Use | Cost |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | Finds the buying committee when none are supplied (teasers only) | 0; each person returned uses one of the plan's free results |
| `enrichlayer_company_logo_search` | Domain → company URL (`linkedinUrl` of the match whose `domain.resolved` equals the domain) | 0 |
| `enrichlayer_company_search` | Name → company URL, when only a name is given | 0 |
| `enrichlayer_company_enrich` | Overview, headcount series, `jobs.count`, funding: `funding="include"`, `extra="include"` | 1 base + 1 `funding` + 1 `extra` when each returns data = 3 (+9 if fetched live) |
| `enrichlayer_company_posts` | Dated company posts for Signals: `page=1`, `pageSize=50` | 0 |
| `enrichlayer_people_profile_enrich` | Verify and enrich each supplied stakeholder (`profile=` or `email=`); optional `workEmail="include"` | 1 each; +1 per work email returned (+9 if fetched live) |
| `enrichlayer_work_contact_find` | Opt-in work emails, or resolving a name-only stakeholder with the account domain | 1 (0 when not found) |
| `enrichlayer_results_more` | Only if `funding.rounds` is left out of a long answer and the output needs it | Same as the original lookup |

**Typical budget per account (stored copies):** company profile 3 + 8 stakeholder profiles 8 = **11 credits**; posts and domain resolution are free. **Worst case:** +9 for each profile that has to be fetched live, up to 11 + 9×9 = 92 per account. Opt-in work emails add about 1 per stakeholder (+1 per address returned with `workEmail="include"`, or 1 per `enrichlayer_work_contact_find` hit, 0 on a miss). With `dossier_json` the company call is skipped: ≈ 8 per account for the stakeholders. Rules:

- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored-copy total and live-fetch worst case) × accounts and wait for explicit confirmation before more than five paid calls or above 20 credits (one account with 8 stakeholders is already 9 paid calls).
- Skip resolution when the user supplies a company profile URL.
- Use the default `maxAgeSeconds` (30 days). Lower it only when the user asks for fresh data, and quote the +9 per profile first.
- Sum `creditCost` from every answer and report the actual total next to the estimate.

## Workflow

1. **Collect inputs.** Normalize domains (strip scheme, `www.`) and company URLs (trailing slash, `www.`). Parse the stakeholder list; drop duplicates by profile URL or email. If no stakeholders were supplied, ask which functions matter for the deal and find the committee after step 3 (see [Finding people](#finding-people)). If none are found or picked, continue with company data only.
2. **Estimate.** Quote stored-copy total and live-fetch worst case × accounts; wait for confirmation.
2b. **Import dossier (optional).** If `dossier_json` is supplied, check that its company URL matches the account, then map company / headcount / funding / posts / open-posting count / leaders into the payload with their original dates, and skip steps 3–5 and 8 for that account. Dossier leaders join the stakeholder list.
3. **Resolve.** For each domain, `enrichlayer_company_logo_search(q=<domain>)` and keep the match whose `domain.resolved` equals the domain. For a name, `enrichlayer_company_search(q=<name>)`; pick by domain, location and size, and ask when several match. No match → record "unresolved" and skip the account (no credits spent).
4. **Overview.** `enrichlayer_company_enrich(url=<company url>, funding="include", extra="include")`. Keep `name`, `industries[]` (`primary: true`), `location` (`type: "hq"`), `companySize.range`, `companySize.employeeCount`, `jobs.count`, `funding.rounds[]`, `funding.summary`, `stock`, and `meta.updatedAt` as `as_of`. Total funding = `funding.summary.totalFundingAmountUsd`; only if missing, sum non-null `funding.rounds[].moneyRaisedUsd` and note `"partial (N undisclosed rounds)"`. Clean investor names per the data rules.
5. **Headcount trend.** From `companySize.employeeCountOverTime[]`, take the latest point as "now" and the point nearest the growth window back as "then". Set `snapshot_date` to that point's own date and `growth_window_label` from the real gap between the two dates (e.g. `"6m growth"`, `"5m growth (since 2026-07-01)"`); never interpolate. Growth % = (now − then) / then × 100; null if `then` is 0 or the series has fewer than two points. Add `headcountGrowthMetrics.trend` and `annualGrowthRate` to `overview.summary` as given, if present. `overview.employee_count` = `companySize.employeeCount`.
6. **Committee.** For each supplied or picked stakeholder up to the cap: `enrichlayer_people_profile_enrich(profile=<url>)`, or `enrichlayer_people_profile_enrich(email=<address>)`. For a name-only row, `enrichlayer_work_contact_find(full_name=<name>, domain=<account domain>, limit=3)` and then `enrichlayer_people_profile_enrich(email=<candidate with validity "valid">)`; never look up `catchall` or unverified candidates, and label the match "resolved via work email". Name-only rows with no valid candidate are listed as "not resolved", never guessed.
   - *Strict company filter:* keep a profile only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the account URL. Same-name companies, subsidiaries and parents are dropped and reported, so they never appear as Champions. Set each kept stakeholder's `company` to the account name.
   - *Ranking:* order by the role filter against `experience[].title`, `seniority`, `jobFunction`, `isDecisionMaker`; keep the top `cap`.
   - *Deal role:* Economic Buyer (Chief/VP, or `isDecisionMaker` with a budget title), Champion (Director/Head in the user's domain), Evaluator (Manager/IC), Blocker risk (Procurement/Legal/Security). Label as "inferred from title".
   - Never quote a person's `about` text; write notes from `headline`, `experience[]` and `activities.posts[]` (only if `activities="include"` was passed; it is free).
   - *Suggestions:* `relatedProfiles[]` entries whose `headline` names the account may be listed under "Suggested to check (unverified)" in the Relationship Map. They are not stakeholders until the user asks to add them and a profile call passes the company filter.
   - *Executive moves:* from the verified stakeholders, add a `leadership` signal for each current account role whose `startDate` is in the last 12 months.
7. **Hiring signal.** From the profile already fetched, add one signal: `type="hiring"`, `detail="<jobs.count> open postings on the company profile"`, dated `meta.updatedAt`, `source="enrichlayer_company_enrich jobs.count"`. `jobs.count` 0 → "0 postings listed on the profile (may recruit elsewhere)". Posting titles, locations and dates are not available on v3 yet; do not infer them.
8. **Post and funding signals (0 extra credits).** `enrichlayer_company_posts(url=<company url>, page=1, pageSize=50)`. Each post with `publishedDate` in the last 90 days becomes a signal (`type="update"`, `detail` = ≤ 15-word paraphrase of `title`, `source="enrichlayer_company_posts"`). Fetch page 2 only if every post on page 1 is inside the window. Each `funding.rounds[]` entry with `announcedDate` in the last 12 months becomes a `funding` signal.
9. **Warm paths (optional, local only).** `python3 scripts/parse_connections.py Connections.csv --stakeholders stakeholders.json --company "<Account Name>"` matches (stakeholders that omit `"company"` inherit `--company`, so `company_colleague` matches still work) by profile URL, normalized name, or same company + overlapping title. Map results strictly by `match_type`: `profile_url`, and `name` (companies match or one is unknown), are verified direct connections → stakeholder `connection` field and Relationship Map rows with `type="connected"`; `company_colleague` is someone you know who works at the account, not a connection to that stakeholder → `type="colleague_at_account"`; `name_only_unverified` (same name, different company) is never a warm path: omit it or list it as "unverified name match" for manual review. Connections at the account can also be offered to the user as stakeholder candidates; they are added only after the user confirms and step 6 verifies them.
10. **Work emails (opt-in).** When opted in before step 6, pass `workEmail="include"` on the stakeholder calls; addresses with `type: "work"` in `contactInformation.emails[]` are `found`. For stakeholders with none, or when emails are added later, `enrichlayer_work_contact_find(full_name=<name>, domain=<account domain>, limit=3)`: `validity` `valid` → `found`; `catchall` → show the address marked "catchall, unverified"; otherwise `not_found`. Results are synchronous; never guess an address. Personal emails and phone numbers only on explicit opt-in.
11. **Plays.** Draft 2–4 plays tied to specific dated signals (e.g., "Headcount +12% since 2026-06 and 14 open postings → lead with onboarding velocity"). Each play cites the signal it relies on.
12. **Render.** Write the JSON payload (schema below) and run `python3 scripts/build_war_room.py payload.json deal-war-room.html`.

Never fabricate signals, people, emails, roles or fields. Stamp every claim with `meta.updatedAt` or the item's own date (`as_of` / `source_date`).

### Finding people

Use this when no stakeholders were supplied, or to add missing roles. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head OR director) (finance OR security)", "company": {"name": "<company name>"}}}, pageSize=10)`: the title words follow the deal's buyer functions.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Stay within the stakeholder cap. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

1. Markdown summary in chat: one row per account (`Account | Employees | Growth (window) | Stakeholders | Warm paths | Open postings | As of`), then a line on what v3 could not do for this run (committee discovery, posting details) and the credits used (actual `creditCost` sum vs estimate).
2. `payload.json`:

```json
{
  "generated_at": "YYYY-MM-DD",
  "accounts": [{
    "name": "", "domain": "", "as_of": "YYYY-MM-DD",
    "snapshot_date": "YYYY-MM-DD",
    "overview": {"industry": "", "hq": "", "employee_count": 0, "growth_pct": 0.0, "growth_window_label": "6m growth", "funding_total_usd": 0, "summary": "written from description/headcountGrowthMetrics/posts, never a quoted person about text"},
    "stakeholders": [{"full_name": "", "company": "<Account Name>", "title": "", "role": "", "profile_url": "", "work_email": "", "email_status": "found|not_found", "connection": "", "source_date": "YYYY-MM-DD"}],
    "relationships": [{"from": "", "to": "", "type": "connected|colleague_at_account|reports_to|former_colleague|suggested_unverified", "note": ""}],
    "signals": [{"date": "YYYY-MM-DD", "type": "hiring|headcount|funding|leadership|update", "detail": "", "source": "tool name"}],
    "plays": [{"title": "", "owner": "", "priority": "high|medium|low", "steps": [""]}]
  }]
}
```

Field sources: `industry` ← `industries[]` primary `value`; `hq` ← `location` city/country; `employee_count` ← `companySize.employeeCount`; `funding_total_usd` ← `funding.summary.totalFundingAmountUsd`; stakeholder `title` ← current `experience[].title`; `profile_url` ← `contactInformation.socialLinks.linkedinUrl` or the supplied URL; `source_date` ← `meta.updatedAt`. Omit any field that is not on file; never write 0 for a missing value.

3. `deal-war-room.html`: self-contained (inline CSS/JS, no CDN), account switcher, five working tabs, `#1E1E1E` / `#19F9D8` palette with light-mode fallback.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. two person identifiers, quoted number) — fix the call once; otherwise skip that item with a note. |
| 401 | API key missing/invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop, report what finished and the credits used so far. |
| 404 | Company or person not found (free) — mark the account/stakeholder as unavailable, continue. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the data with its age. |
| 429 | Rate limited — back off (2s, 4s, 8s) up to 3 retries, then report partial results. |
| 5xx | Upstream failure — retry once; otherwise leave the section empty with a note. |
| No search match / empty field | Report "no match" or "not on file" explicitly; never substitute guesses. |
| No stakeholders supplied | Find the committee with a people search (see [Finding people](#finding-people)); if none are found or picked, build the company-only room. |
| Stakeholder fails company-URL filter | Drop it and list it as "not a current employee of the account"; never list same-name/subsidiary people as Champions. |
| Malformed CSV | `parse_connections.py` raises "No 'First Name,Last Name' header row" — ask for a fresh export. |
