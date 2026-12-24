---
name: competitive-displacement-targets
description: Ranks target accounts by vendor-switch window from dated signals — new functional leaders and competitor alumni among user-supplied contact profiles, plus migration or competitor language in the account's own posts, with the incumbent checked against the company's product and technology lists. Use for "displacement targets", "rip-and-replace prospects", "accounts likely to switch vendors", or "competitive takeout list".
---

# Competitive Displacement Targets

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Rank target accounts by how open they likely are to replacing an incumbent vendor right now, using only dated, verifiable leadership, alumni, and migration signals.

Leaders and competitor alumni come from contact profile URLs the user supplies (CRM or CSV export) or from `enrichlayer_people_search` (see [Finding people](#finding-people)). v3 has no job search yet; migration language comes from the account's own posts, and `jobs.count` is shown as hiring context only.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | Target company domains or company profile URLs (cap 10 per run). |
| `competitors` | Yes | — | 1–3 incumbent vendor domains or company profile URLs (resolved once, free). |
| `buyer_function` | Yes | — | Function that owns the purchase (e.g. `Security`, `Data`, `Marketing`). |
| `contacts` | No | — | Person profile URLs from a CRM or CSV export. Needed for Signals A and B; without them those signals are "not checked". May be a flat list: assign each contact to an account by its ongoing `experience[]` entry whose `company.url` equals the account URL, and list unassigned contacts with the reason. |
| `leader_titles` | No | derived | Title words matched locally against `experience[].title`, e.g. `VP Security`, `Head of Security`, `CISO`. |
| `migration_keywords` | No | `migration`, `replace`, `consolidate` | Plus competitor names. |
| `lookback_days` | No | `90` | Window for new hires and posts. |
| `max_profiles_per_account` | No | `5` | Cap on supplied profiles looked up per account. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds new leaders and competitor alumni at an account when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Account and competitor domain → `linkedinUrl`, `companyName` (see step 2 for picking the match). |
| `enrichlayer_company_enrich` | 1 base; `activities` 0; +9 if fetched live | Account `jobs.count`, `products.items[]`, `technologies.items[]`, `headcountGrowthMetrics`, 10 newest posts. |
| `enrichlayer_company_posts` | 0 | Signal C: the account's post archive in the lookback window. |
| `enrichlayer_people_profile_enrich` | 1 base; +9 if fetched live | Signals A and B: current role, `startDate`, past employers for each supplied or picked contact. |
| `enrichlayer_results_more` | Same as the lookup (1, or 10 if it was fetched live) | A contact's `experience[]` when it is listed in `more` instead of `data`. |

**Estimate (stored copies):** per account 1 company profile + 1 per supplied contact, up to 2 when the experience list must be paged. With 5 contacts: **6 credits per account** (up to 11); 5 accounts × 5 contacts = **30 credits** (up to 55). Without contacts: 1 credit per account (Signal C and incumbent check only). Domain resolution and post archives are free; 404s and errors are free.

**Worst case:** +9 for every profile that must be fetched live (not looked up in the last 30 days, or a small `maxAgeSeconds`), and a paged experience list is charged like that live lookup: up to 20 per contact, 110 per account with 5 contacts, 550 for the 5-account example.

Guardrails: `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored copy and worst case) and wait for confirmation before more than five paid calls or above 20 credits. Dedupe domains and profile URLs before calling. Report the actual total as the sum of `creditCost` across all answers.

## Workflow

1. **Estimate.** Count accounts and supplied profiles; quote the stored-copy estimate and the live-fetch worst case; wait for confirmation when above 20 credits or five paid calls. Say up front: "Job postings are not available on v3 yet; Signals A and B use the contact profiles you supply or people found by search, and Signal C reads the account's own posts."
2. **Resolve accounts.** `enrichlayer_company_logo_search(q=<domain>)` (free). Several matches can share `domain.resolved`; among those, keep the one whose `linkedinUrl` slug or `companyName` equals the domain's name label (microsoft.com → `/company/microsoft`). Do not pick by result order or `employeeCount`. If none or more than one qualifies, list the candidates and ask the user; make no paid call. Skip when a company URL is given. After `enrichlayer_company_enrich`, confirm its `domain.resolved` equals the input domain and name the chosen URL in the output.
3. **Resolve competitors** once with the same rule: `enrichlayer_company_logo_search(q=<competitor domain>)`; keep `linkedinUrl` and `companyName`.
4. **Account profile.** `enrichlayer_company_enrich(url=<account url>, activities="include")`. Record:
   - Incumbent check (context, not scored): competitor name in `products.items[].name` (with its `status`) or `technologies.items[].name`. Absent means "not on file", not "not a customer".
   - `jobs.count` as hiring context. It gives no titles or descriptions; 0 means none listed on the profile.
   - `headcountGrowthMetrics.trend` and `annualGrowthRate` as context.
5. **Signal A — new functional leader (supplied or picked contacts).** For each supplied URL, up to `max_profiles_per_account`: `enrichlayer_people_profile_enrich(profile=<url>)`. If `experience` is listed in `more` rather than in `data`, call `enrichlayer_results_more(cursor=...)` once for it before evaluating A or B; if you do not page it, mark that contact "not checked (experience list not read)", never "none found". Do not substitute `currentCompanies`, `headline` or `jobTitle` for the `experience[]` check. Keep the profile only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the account URL (drops same-name companies and subsidiaries). It is a leader when that entry's `title` matches `leader_titles`, or its `jobFunction` matches `buyer_function` with `isDecisionMaker` true. Days in role = run date − `startDate`; `YYYY-MM` uses the 1st of the month and `date_precision: "month"`; `YYYY` only → "start year only", not scored.
6. **Signal B — competitor alumni (same profiles, no extra calls).** In each kept profile, look for an `experience[]` entry whose `company.url` equals a competitor URL with an `endDate` on or before the current role's `startDate`. Record `joined_target` = the current role's `startDate`.
7. **Signal C — migration language in posts.** `enrichlayer_company_posts(url=<account url>, page=1, pageSize=50)` (free); read the next page only while the oldest post on the page is still inside the lookback window, up to 10 pages per account (all free). If the cap is reached before the window is covered, label Signal C "partially checked through <oldest publishedDate read>" in the headline, table and JSON; do not write "none found" and do not ask the user whether to continue below the cap. Match `title` against `migration_keywords` and competitor names; capture a ≤ 20-word quote with `publishedDate` and `url`, and say the match is on post previews (titles are truncated). Count a post only when the wording is about the account's own tooling or vendor ("we are migrating off…", "we replaced…"); posts promoting the account's own products, customer stories or events are not migration evidence — mention at most one as unscored context. Job postings are not available on v3 yet; do not infer them from `jobs.count` or from posts.
8. **Score (0–100):**
   - A: new leader ≤ 30 days → 40, ≤ 60 → 30, ≤ 90 → 20.
   - B: each competitor alumnus in a relevant function → 15, or 10 if they joined before `lookback_days` (max 30).
   - C: post in window naming the competitor or using migration wording → 30; such a post older than the window but within 365 days → 10.
   Window: ≥ 60 Open now, 30–59 Opening, < 30 Monitor. Signals not checked score 0 and are labeled "not checked", not "none found": no contacts supplied → "not checked"; contacts supplied but none passes the company-URL check for an account → A and B both "not checked (no supplied contact currently at this account)". A signal is "none found" only when every required check for it finished.
9. **Explain the window.** One sentence per account citing the signals and their dates. Never fabricate signals, people or postings; stamp every claim with `startDate`, `publishedDate` or `meta.updatedAt`.

### Finding people

Use this for accounts without supplied contacts. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Signal A, new functional leader: `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head OR director) <function>", "startDate": {"after": "<date 6 months ago>"}, "company": {"name": "<company name>"}}}, pageSize=5)`
   - Signal B, competitor alumni: `enrichlayer_people_search(filters={"currentRole": {"company": {"name": "<account name>"}}, "pastRole": {"company": {"profileUrl": ["<competitor profile URL>"]}}}, pageSize=5)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. One search per signal and account; use the lookback window the skill applies to Signal A as the start date. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

If every account scores 0, do not rank: lead with one line saying no signals were found and what was and was not checked, then the table. Every signal cell carries its status (found, none found, not checked, partial).

```markdown
## Displacement Targets — vs. <competitor> — run 2026-12-15
| Rank | Account | Score | Window | New leader (start) | Competitor alumni | Migration evidence (post) | Incumbent on file | Open jobs |
|---|---|---|---|---|---|---|---|---|
| 1 | acme.example | 85 | Open now | VP Security, 2026-11-03 (42d) | 1 (ex-<competitor>, joined 2026-10) | "migrating off our legacy SIEM" — 2026-12-04 | yes (products) | 12 |
```

```json
{
  "run_date": "2026-12-15",
  "credits_estimate": 6,
  "credits_worst_case": 110,
  "credits_spent": 6,
  "not_available_on_v3": ["job postings"],
  "unassigned_contacts": [{"profile_url": "", "reason": ""}],
  "accounts": [{
    "account": "acme.example",
    "company_url": "",
    "signals": {
      "new_leader": {"status": "found|none found|not checked|partial", "profile_url": "", "fullName": "", "title": "", "startDate": "2026-11-03", "days_in_role": 42, "date_precision": "day"},
      "competitor_alumni": {"status": "found", "items": [{"profile_url": "", "competitor": "", "joined_target": "2026-10"}]},
      "migration_evidence": {"status": "found", "posts_checked_through": "YYYY-MM-DD", "items": [{"post_url": "", "quote": "", "publishedDate": "2026-12-04"}]}
    },
    "context": {"incumbent_on_file": "products", "jobs_count": 12, "headcount_trend": "", "company_updatedAt": ""},
    "score": 85,
    "window": "Open now"
  }]
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed URL or domain) — fix the input or skip that item and note it. Not charged. |
| 401 | Bad or missing API key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop, return scored accounts so far with the summed `creditCost`. |
| 404 | Company or profile not found — free; skip that item and note it. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once, then mark the signal "unavailable" (not "absent"). |
| No posts in window (window fully read) | Signal C "none found"; no guessed companies, people or dates. |
| No contacts supplied | Find contacts with a people search (see [Finding people](#finding-people)). If none are found or picked, Signals A and B are "not checked". Do not guess URLs. |
| Profile fails company-URL check | Drop it (left the account, same-name company or subsidiary). |
| Contacts supplied but none passes the check for an account | A and B "not checked (no supplied contact currently at this account)", score 0. |
| `experience` in `more`, not paged | That contact "not checked (experience list not read)". |
| No or ambiguous domain match | "not found", or list the candidates and ask; no paid call. |
| 10-page post cap reached inside the window | Signal C "partially checked through <date>". |
| Missing or year-only `startDate` | Exclude from Signal A scoring; list as "start date not returned" or "start year only". |
