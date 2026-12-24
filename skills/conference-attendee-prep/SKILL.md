---
name: conference-attendee-prep
description: Triages an event, webinar, or booth attendee list (5–100 rows) into a ranked Must-Meet / Worth-a-Chat / Skip brief with one-line openers grounded in dated career history, posts, and employer facts. Rows with a profile URL, X handle, or work email resolve directly; name + company rows are found with a people search or a valid work email. Use when asked to "prep for a conference", "who should I meet at this event", "rank this attendee list", or "triage webinar registrants".
---

# Conference Attendee Prep

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Turn a raw attendee list into a short, ranked meeting plan: who to seek out, who is worth a quick chat, and who to skip — each with a one-line opener backed by a dated, verifiable fact.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `attendees` | Yes | — | 5–100 rows. Each row needs at least one of: work/personal email, person profile URL, X/Twitter URL or handle, or full name + company domain (company name alone also works when it resolves to one domain). Profile URLs give the most reliable match. |
| `icp` | Yes | — | Target titles/seniority and company profile (industry, size band, funding stage). Read from a GTM context file if one exists. |
| `event` | No | — | Event name and date, used in openers and the brief header. |
| `include_personal_emails` | No | `false` | When `false`, free/disposable-email rows without another identifier land in **Free-Email Skipped**. |
| `max_paid_lookups` | No | `100` | Hard cap on paid person lookups. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Every answer carries `creditCost`; errors and 404s are free.

| Tool | Cost (stored copy) | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds an attendee by name and company when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 (`activities` free); 0 on 404 | Profile URL, X handle, or work email → profile with `experience[]` and dated `activities.posts[]`. |
| `enrichlayer_work_contact_find` | 1; 0 when the person is not found | Name + company domain rows: find a `valid` work email to look the person up by. |
| `enrichlayer_company_search` | 0 | Company name → domain or company URL. |
| `enrichlayer_company_enrich` | 1 base + 1 `funding` + 1 `extra` (each only when non-empty); `activities` free | Once per unique employer: size, industry, funding, 10 newest posts. |

Worst case per lookup: +9 credits when a profile has to be fetched live (not looked up in the last 30 days). Keep the default `maxAgeSeconds`; never lower it for this skill.

**Typical budget:** person rows × 1 (name + domain rows × 1 + up to 1 hit) + unique employers × up to 3 (role-fit-0 attendees add no employer call). Example: 40 attendees (25 profile/X URLs, 10 work emails, 5 name + domain) with 30 unique employers = `25×1 + 10×1 + 5×2 + 30×3 = 135` credits on stored copies (less when employers have no funding on file). Worst case if all 40 people and 30 employers are fetched live: `135 + 70×9 = 765`. `enrichlayer_credits_check` reads the remaining balance for free; quote both numbers and wait for explicit confirmation before any paid call.

## Workflow

1. **Estimate.** Classify every row by its cheapest identifier, compute the stored-copy estimate and the live-fetch worst case, and pause for confirmation. Do not state a balance you have not read with `enrichlayer_credits_check`. If the user pre-approved a credit cap and the stored-copy estimate fits, show the quote and proceed without pausing; if the worst case exceeds the cap, say so in the quote. Track summed `creditCost` after every call and stop before any call that could push the total over the cap (assume +9 for the next call).
2. **Email triage (0 credits).** For rows whose only identifier is an email:
   - Check the domain against a local free/disposable list (`gmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`, `proton.me`, `mailinator.com`, `yopmail.com`, …).
   - Treat unknown domains as corporate. Do not pay for `enrichlayer_contact_validate` here: a miss on the email lookup in step 3 is free anyway.
   - Free/disposable rows go to **Free-Email Skipped** unless `include_personal_emails=true` or the row also has a profile URL, X handle, or company.
3. **Resolve each person with the cheapest exact lookup:**
   - Profile URL → `enrichlayer_people_profile_enrich(profile=<url>, activities="include")` (1 cr).
   - X/Twitter handle or URL → `enrichlayer_people_profile_enrich(twitter=<handle or url>, activities="include")` (1 cr).
   - Email → `enrichlayer_people_profile_enrich(email=<email>, activities="include")` (1 cr; 0 on 404).
   - Name + company name only → `enrichlayer_company_search(q=<company>)` (free); keep the match whose name and location fit and take `domain.resolved`. Several plausible matches or none → **Unresolved** ("company ambiguous").
   - Name + domain → `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` (1 cr; 0 if not found). Try each `valid` candidate in the order returned with `enrichlayer_people_profile_enrich(email=<candidate>, activities="include")` until one resolves (404s are free; 1 cr on the hit). Accept the profile only if `fullName` matches the row's name and a current `experience[].company` matches the row's domain. Label the row "resolved via work email".
   - **Name + company only:** search for the person first (see [Finding people](#finding-people)); use the work-email route when the search finds nobody. Mark the row **Unresolved** ("needs profile URL") and ask the user for it only after the search and all `valid` candidates miss. Never look up a `catchall` or guessed address as the person.
   - No match → **Unresolved** (never guess a person).
4. **Current employer.** Take the `experience[]` entry with no `endDate`. A year-only `endDate` in the current year or later counts as current, labeled `"approx (year-only)"`. If several are ongoing, prefer the one whose `company.name` appears in `currentCompanies[]` and matches the row's company. When the row gives no company and several roles are ongoing, use the ongoing entry whose `title` matches `jobTitle` (or the first company named in `headline`). If the ongoing roles are investor, board or advisor seats, set role fit to "other" with reason "multiple board/investor roles".
5. **Deduplicate employers.** Score role fit (step 6) first. If it is 0 (investor, board-only, non-buyer), do not call `enrichlayer_company_enrich`; place the attendee in Skip with reason "role outside ICP" and score "role 0 (company not looked up)". Collect unique `experience[].company.url` values for current roles (normalize trailing slashes and `www.`; `unique_companies <= attendee_count`). For each: `enrichlayer_company_enrich(url=<company url>, funding="include", extra="include", activities="include")`. If a current role has only `company.name`, resolve it with `enrichlayer_company_search(q=<name>)` (free); skip the company call if the match is ambiguous.
   - Total funding: read `funding.summary.totalFundingAmountUsd` first; otherwise sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed)"`; if neither exists write `"not on file"`.
   - Keep `industries[]` (primary), `companySize.range` / `companySize.employeeCount`, `funding.summary.lastRoundType` / `lastRoundDate`, and the 3 newest `activities.posts[]` with `publishedDate`. When `companySize.range` and `employeeCount` disagree about the ICP band, show both and tag the row "size conflicting".
6. **Score each resolved attendee (0–100).** Every score is an integer with its components listed; never a range or bound.
   - Role fit: `jobTitle` / `experience[].seniority` / `isDecisionMaker` matches ICP buyer (40), adjacent/influencer (20), other (0).
   - Company fit is a gate: if size band or industry is outside the ICP, cap the score at 39 (Skip, reason "outside ICP size/industry"). Otherwise size band + industry match (20; 10 when "size conflicting"), plus funding stage or `funding.summary.lastRoundDate` in the last 12 months (10) — only for companies that are not public (no `stock.ipoStatus` public / `tickerSymbol`).
   - Recency: score strictly on dated person-level facts — a person `activities.posts[].publishedDate` or an `experience[].startDate` role change — within 30 days (20), within 90 days (10). A company post within 90 days earns at most 5 (company posts remain usable as opener material). A year-only or month-only date counts only if the whole period falls inside the window. Undated posts never earn recency points.
   - Must-Meet ≥ 70, Worth-a-Chat 40–69, Skip < 40.
7. **Openers.** One line per Must-Meet and Worth-a-Chat attendee, citing exactly one dated fact: from `headline` + `experience[].startDate`, a person `activities.posts[]` item, or a company `activities.posts[]` / funding round, with its date. For a post without `publishedDate`, derive the date from its `urn:li:activity:<id>` (free) or label it `"undated"`; never invent a date. **Never quote the person `about` text.** If no dated fact exists, write a role-based opener and mark it "generic".
8. **Report spend.** Sum `creditCost` across all calls and show it next to the quote.

### Finding people

Use this for rows with only a name and a company. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"firstName": "<first name>", "lastName": "<last name>", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=3)`.
   Search only with the name and company the user gave. Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Several matches: show them and let the user choose. None: the person may have left or be listed under another name, so ask for a profile URL or email. It costs no credits, so use it before the work-email route. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Conference Attendee Prep — <event> — run 2026-12-17
Credits: quoted 135 (worst case 765 if fetched live), spent 118 · Resolved 36/40 · Unique employers 28

### Must-Meet (6)
| # | Attendee | Title @ Company | Score | Why | Opener (source, date) |
|---|---|---|---|---|---|
| 1 | Sarah Example | VP Revenue @ Acme | 75 (role 40 + fit 20 + funding 10 + company post 5) | ICP buyer; Acme raised Series B | "Congrats on Acme's Series B — how is RevOps scaling with it?" (company activities.posts[], 2026-11-20) |

### Worth-a-Chat (12)
| … same columns … |

### Skip (18)
| Attendee | Title @ Company | Score | Reason |

### Unresolved (4)
| Row | Identifier given | Reason (no match / company ambiguous / needs profile URL / lookup error) |

### Free-Email Skipped (3)
| Row | Email domain | Note |
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or email) — fix the input once if obvious, otherwise put the row in **Unresolved** ("invalid identifier"). |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop, show partial results and the summed `creditCost` so far. |
| 404 | Free. Put the row in **Unresolved**; never substitute a similar-looking person or a `similarNames[]` entry. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once after a pause, then mark the row "temporarily unavailable". |
| `experience` or `activities` named in `more` | Use what is in `data`; call `enrichlayer_results_more(cursor=...)` only if the current role cannot be determined, and count its cost (same as the lookup). |
| Missing `activities.posts[]` | Score recency from `experience[].startDate` only, else 0, and use a role-based opener marked "generic". |
| Funding fields missing | Write `"not on file"`, never `0`. |
