---
name: conference-attendee-prep
description: Triages an event, webinar, or booth attendee list (5–100 rows) into a ranked Must-Meet / Worth-a-Chat / Skip brief with one-line openers grounded in dated career history, posts, and employer facts. Rows with a profile URL, X handle, or work email resolve directly; name + company rows resolve only through a valid work email, otherwise they need a profile URL from the user. Use when asked to "prep for a conference", "who should I meet at this event", "rank this attendee list", or "triage webinar registrants".
---

# Conference Attendee Prep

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
| `get_person_profile` | 1 (`activities` free); 0 on 404 | Profile URL, X handle, or work email → profile with `experience[]` and dated `activities.posts[]`. |
| `find_work_emails` | 1; 0 when the person is not found | Name + company domain rows: find a `valid` work email to look the person up by. |
| `search_companies` | 0 | Company name → domain or company URL. |
| `get_company_profile` | 1 base + 1 `funding` + 1 `extra` (each only when non-empty); `activities` free | Once per unique employer: size, industry, funding, 10 newest posts. |

Worst case per lookup: +9 credits when a profile has to be fetched live (not looked up in the last 30 days). Keep the default `maxAgeSeconds`; never lower it for this skill.

**Typical budget:** person rows × 1 (name + domain rows × 2) + unique employers × up to 3. Example: 40 attendees (25 profile/X URLs, 10 work emails, 5 name + domain) with 30 unique employers = `25×1 + 10×1 + 5×2 + 30×3 = 135` credits on stored copies (less when employers have no funding on file). Worst case if all 40 people and 30 employers are fetched live: `135 + 70×9 = 765`. There is no balance tool: quote both numbers and wait for explicit confirmation before any paid call.

## Workflow

1. **Estimate.** Classify every row by its cheapest identifier, compute the stored-copy estimate and the live-fetch worst case, and pause for confirmation. Do not claim to know the remaining balance.
2. **Email triage (0 credits).** For rows whose only identifier is an email:
   - Check the domain against a local free/disposable list (`gmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`, `proton.me`, `mailinator.com`, `yopmail.com`, …).
   - Treat unknown domains as corporate. Do not pay for `validate_email` here: a miss on the email lookup in step 3 is free anyway.
   - Free/disposable rows go to **Free-Email Skipped** unless `include_personal_emails=true` or the row also has a profile URL, X handle, or company.
3. **Resolve each person with the cheapest exact lookup:**
   - Profile URL → `get_person_profile(profile=<url>, activities="include")` (1 cr).
   - X/Twitter handle or URL → `get_person_profile(twitter=<handle or url>, activities="include")` (1 cr).
   - Email → `get_person_profile(email=<email>, activities="include")` (1 cr; 0 on 404).
   - Name + company name only → `search_companies(q=<company>)` (free); keep the match whose name and location fit and take `domain.resolved`. Several plausible matches or none → **Unresolved** ("company ambiguous").
   - Name + domain → `find_work_emails(full_name=<name>, domain=<domain>, limit=3)` (1 cr; 0 if not found). Take a candidate whose `validity` is `"valid"` and call `get_person_profile(email=<candidate>, activities="include")` (1 cr). Label the row "resolved via work email".
   - **Not available on v3 yet:** direct person lookup by name + company. When `find_work_emails` returns no `valid` candidate (only `catchall`, `invalid`, or nothing), put the row in **Unresolved** with "needs profile URL" and ask the user for it. Never look up a `catchall` or guessed address as the person.
   - No match → **Unresolved** (never guess a person).
4. **Current employer.** Take the `experience[]` entry with no `endDate`. A year-only `endDate` in the current year or later counts as current, labeled `"approx (year-only)"`. If several are ongoing, prefer the one whose `company.name` appears in `currentCompanies[]` and matches the row's company.
5. **Deduplicate employers.** Collect unique `experience[].company.url` values for current roles (normalize trailing slashes and `www.`; `unique_companies <= attendee_count`). For each: `get_company_profile(url=<company url>, funding="include", extra="include", activities="include")`. If a current role has only `company.name`, resolve it with `search_companies(q=<name>)` (free); skip the company call if the match is ambiguous.
   - Total funding: read `funding.summary.totalFundingAmountUsd` first; otherwise sum non-null `funding.rounds[].moneyRaisedUsd` and label `"partial (N undisclosed)"`; if neither exists write `"not on file"`.
   - Keep `industries[]` (primary), `companySize.range` / `companySize.employeeCount`, `funding.summary.lastRoundType` / `lastRoundDate`, and the 3 newest `activities.posts[]` with `publishedDate`.
6. **Score each resolved attendee (0–100):**
   - Role fit: `jobTitle` / `experience[].seniority` / `isDecisionMaker` matches ICP buyer (40), adjacent/influencer (20), other (0).
   - Company fit: size band + industry match (20), funding stage or `funding.summary.lastRoundDate` in the last 12 months (10).
   - Recency: score strictly on dated facts — a company or person `activities.posts[].publishedDate`, or an `experience[].startDate` role change, within 30 days (20), within 90 days (10). A year-only or month-only date counts only if the whole period falls inside the window. Undated posts never earn recency points.
   - Must-Meet ≥ 70, Worth-a-Chat 40–69, Skip < 40.
7. **Openers.** One line per Must-Meet and Worth-a-Chat attendee, citing exactly one dated fact: from `headline` + `experience[].startDate`, a person `activities.posts[]` item, or a company `activities.posts[]` / funding round, with its date. For a post without `publishedDate`, derive the date from its `urn:li:activity:<id>` (free) or label it `"undated"`; never invent a date. **Never quote the person `about` text.** If no dated fact exists, write a role-based opener and mark it "generic".
8. **Report spend.** Sum `creditCost` across all calls and show it next to the quote.

## Output Format

```markdown
## Conference Attendee Prep — <event> — run 2026-12-17
Credits: quoted 135 (worst case 765 if fetched live), spent 118 · Resolved 36/40 · Unique employers 28

### Must-Meet (6)
| # | Attendee | Title @ Company | Score | Why | Opener (source, date) |
|---|---|---|---|---|---|
| 1 | Sarah Example | VP Revenue @ Acme | 85 | ICP buyer; Acme raised Series B | "Congrats on Acme's Series B — how is RevOps scaling with it?" (company activities.posts[], 2026-11-20) |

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
| `experience` or `activities` named in `more` | Use what is in `data`; call `get_more(cursor=...)` only if the current role cannot be determined, and count its cost (same as the lookup). |
| Missing `activities.posts[]` | Score recency from `experience[].startDate` only, else 0, and use a role-based opener marked "generic". |
| Funding fields missing | Write `"not on file"`, never `0`. |
