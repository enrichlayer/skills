---
name: hiring-intent
description: Scores a supplied list of accounts for hiring intent from the open-posting count on the company profile, dated hiring posts that name your buyer team, and headcount growth, then checks hiring-manager profiles you supply. Use when asked for "hiring intent", "who is hiring for X", "accounts staffing up a buyer team", or "job-posting buying signals" for a domain or company list.
---

# Hiring Intent

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Reduced scope: job search and job postings are not available on v3 yet, so this skill cannot list which roles an account has open or read their titles. It scores each account from three real signals instead: `jobs.count` (all open postings on the company profile, not filtered by team), company posts in the window that announce hiring for your buyer team, and headcount growth. The hiring manager comes from profile URLs you supply or from `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `product` | Yes | — | What you sell, in one line (e.g. "SOC 2 compliance automation"). |
| `accounts` | One of | — | Company domains or company profile URLs, or a CSV/CRM export with either column. |
| `seed_companies` | One of | — | 1–3 company URLs or domains like your ICP; candidates come from their `similarCompanies[]`. Replaces ICP filter search, which v3 does not have. |
| `max_accounts` | No | `10` | Hard cap on accounts scored. |
| `window` | No | `past-month` | Age limit for hiring posts: `past-week` (7 days), `past-month` (30 days), `anytime`. |
| `manager_profiles` | No | — | Profile URLs of people you think own the hire, per account. Without them the manager column reads "not supplied". |
| `include_work_email` | No | `false` | Opt-in only; needs `manager_profiles`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds the hiring manager when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (`linkedinUrl`); keep the match whose `domain.resolved` equals the domain (tie-break in step 2). |
| `enrichlayer_company_search` | 0 | Name → company profile URL when the user gives names; say when several match. |
| `enrichlayer_company_enrich` | 1 base (+9 when fetched live); no paid sections requested | `jobs.count`, `companySize`, `headcountGrowthMetrics`, `similarCompanies[]` (seed mode), `meta.updatedAt`. |
| `enrichlayer_company_posts` | 0 | Hiring posts with `publishedDate`, newest first. |
| `enrichlayer_people_profile_enrich` | 1 base (+9 live); `workEmail="include"` +1 per work email returned | Verify a supplied or picked manager's current role and title. |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Fallback when the profile returns no work email. |
| `enrichlayer_results_more` | Same as the original lookup (0 for post pages) | Only if a needed list is left out of `data`. |

**Typical budget (stored copies):** 1 credit per account; posts and resolution are free. 10 accounts = **10 credits**. Each supplied manager profile adds 1, plus 1 per work email returned (or 1 for the `enrichlayer_work_contact_find` fallback). 10 accounts with 3 managers and work emails ≈ 10 + 3 + 3 = **16 credits**. Seed mode adds 1 per seed profile. Worst case: +9 for every profile fetched live (not looked up in the last 30 days), so the 16-credit run can reach 16 + 13×9 = 133. 404s and errors are free.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored price and live worst case) and wait for confirmation before more than five paid calls or above 20 credits.
- Keep the default `maxAgeSeconds` (30 days). Offer `maxAgeSeconds=604800` only if the user wants this week's posting count, and quote +9 per account for it.
- Sum `creditCost` from every answer and report the actual total next to the estimate.
- Dedupe domains and URLs before any paid call.

## Workflow

1. **Map product → buyer team.** Write 3–6 team keywords plus the manager titles above them. Example for compliance automation: keywords `GRC`, `compliance`, `security engineer`; manager titles Head of Security, CISO, Director of Compliance. Show the mapping before spending credits and repeat it in the final deliverable, and state up front: "Job search is not available on v3 yet: open roles are counted, not listed, and team matching comes from the company's own hiring posts."
2. **Build the account list.**
   - Accounts mode: for each domain, `enrichlayer_company_logo_search(q=<domain>)` and keep the match whose `domain.resolved` equals the domain. If several do, prefer the one whose `domain.original` also equals the domain, then the highest `employeeCount` when returned; name the other matches as skipped in a one-line note, and ask if still ambiguous. For names, `enrichlayer_company_search(q=<name>)`. Unresolved inputs are listed as "not resolved", never guessed.
   - Seed mode: `enrichlayer_company_enrich(url=<seed url>)` per seed, take `similarCompanies[].url` up to `max_accounts`. These are suggestions; they are verified by the profile call in step 4.
   - ICP filters (country, industry, size): filtered company search is not available on v3 yet. Ask for a domain list or seeds; do not guess companies from the filters.
3. **Estimate and confirm.** 1 credit per account + 1 per supplied manager (+1 per work email), +9 live worst case each. Wait for confirmation.
4. **Read the account.** `enrichlayer_company_enrich(url=<company url>)`. Keep `jobs.count`, `companySize.employeeCount`, `headcountGrowthMetrics` (`annualGrowthRate`, `quarterlyGrowthRate`, `trend`, `lastComputedAt`) and `meta.updatedAt`. A missing `jobs.count` is "not on file"; `0` is "0 postings on profile (may recruit elsewhere)", never "not hiring". Report `jobs.count` exactly as returned; if it is a round ceiling (e.g. 1000) you may note "possibly capped" once, labelled as an inference. Do not cite fields not named in this skill as history. In seed mode, drop candidates whose profile does not fit the user's ICP and say how many were dropped.
5. **Find hiring posts.** `enrichlayer_company_posts(url=<company url>, page=1, pageSize=50)` (free). Keep posts whose `title` names a team keyword and a hiring cue ("hiring", "join our team", "open role", "we're looking for") and whose `publishedDate` is inside the window. Fetch `page=2` only if the 50th post is still inside the window. Keep `title` (short excerpt), `url`, `publishedDate`. These posts are announcements, not job postings: never present them as a list of open roles. Matching sees only the truncated `title` excerpt, so hiring mentions beyond it are missed: write "none detected in excerpts", never "none".
6. **Check the hiring manager (on request).** Use `manager_profiles`, or search by the manager titles (see [Finding people](#finding-people)). For each supplied or picked person: `enrichlayer_people_profile_enrich(profile=<url>)`, adding `workEmail="include"` when `include_work_email=true`. Keep the person only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the account URL; note whether `title` matches the manager titles. Otherwise report "profile not current at account".
7. **Opt-in contact.** Work email from `contactInformation.emails[]` with `type: "work"`. If none came back: `enrichlayer_work_contact_find(full_name=<fullName>, domain=<account domain>, limit=3)`. Only `valid` is confirmed; label `catchall` as "domain accepts any address"; otherwise "not found".
8. **Score each account (0–100):**
   - `jobs.count`: 0 or not on file → 0, 1–5 → 10, 6–20 → 20, 21+ → 25.
   - Hiring posts naming the buyer team in the window: 1 → 20, 2+ → 35.
   - Newest such post: ≤ 7 days → 15, ≤ 30 days → 10, older → 0.
   - `headcountGrowthMetrics.annualGrowthRate`: ≥ 10% → 15, > 0 → 8, else or not on file → 0.
   - Supplied manager verified current at the account with a matching title: +10.
   Tier: ≥ 70 Hot, 40–69 Warm, < 40 Watch. **Team gate:** with zero team hiring posts in the window and no verified manager, the tier is capped at Watch and labelled "Watch (general hiring only)", whatever the score: `jobs.count` and growth are company-wide, not buyer-team demand.
   Ties: order by number of team hiring posts, then newest post date, then `annualGrowthRate`, then `jobs.count`, and say the accounts are tied.
9. **Date math and evidence.** Post age = run date − `publishedDate`, in days (a `YYYY-MM` date is approximate; say so). Stamp `jobs.count` and growth with the profile's `meta.updatedAt`, and growth also with `lastComputedAt`. Never invent roles, titles, posting dates or managers. Missing fields are "not on file".

### Finding people

Use this for accounts without `manager_profiles` when the user wants the hiring manager. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(head OR vp OR director OR manager) (data engineering)", "company": {"name": "<company name>"}}}, pageSize=3)`: use the manager titles from step 1.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Qualified accounts only, one search each. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Hiring Intent — <product> — run 2026-12-15
Job search is not available on v3 yet: open postings are counted, not listed. Post matching uses the truncated post excerpt (`title`); hiring mentions beyond it are not detected.

**Bottom line:** <N> of <M> accounts show buyer-team hiring in the window; <names or "none">. Recommended next step: <one line>.
Buyer-team keywords: `…`, `…`; manager titles: …; hiring cues: …

| Rank | Account | Score | Tier | Open postings (profile as of) | Team hiring posts (newest, age) | Headcount growth (annual) | Hiring manager | Email |
|---|---|---|---|---|---|---|---|---|
| 1 | Acme Corp | 100 | Hot | 24 (2026-12-09) | 2 — "We're hiring GRC analysts…", 2026-12-10 (5d) | +14% | Jane Doe, Head of Security (supplied, verified) | valid |
| 2 | Globex | 40 | Watch (general hiring only) | 1000, possibly capped (inference) (2026-12-11) | none detected in excerpts | +18% | not supplied | — |
| 5 | Initech | 0 | Watch | 0 postings on profile (may recruit elsewhere) | none detected in excerpts | not on file | not supplied | — |

Caveats (max 4, only those that change a decision): …
```

Then one JSON object per account (required):

```json
{
  "account": "acme.example",
  "company_url": "https://www.linkedin.com/company/acme-example",
  "run_date": "2026-12-15",
  "window": "past-month",
  "profile_updated_at": "2026-12-09T08:00:00Z",
  "jobs_count": 24,
  "hiring_posts": [{"title": "", "url": "", "publishedDate": "YYYY-MM-DD", "age_days": 0, "keyword": ""}],
  "headcount": {"employeeCount": null, "annualGrowthRate": null, "quarterlyGrowthRate": null, "trend": null, "lastComputedAt": null},
  "hiring_manager": {"fullName": "", "title": "", "profile_url": "", "source": "user-supplied", "current_at_account": true},
  "work_email": {"status": "valid|catchall|not_found|not_requested", "value": null},
  "score": 100,
  "tier": "Hot",
  "credits_spent": 3
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (URL format, `pageSize` 1–100, numbers unquoted) and retry once. |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop, report the summed `creditCost` so far and the partial table. |
| 404 | Company or person not found (free) — mark the row "not found", do not retry. |
| 409 | No fresh copy and the stored one is older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. |
| 429 | Rate limited — wait and retry the same call with backoff (max 3 tries). |
| 5xx | Upstream unavailable — retry once after a pause, then mark "temporarily unavailable". |
| Domain not resolved | List as "not resolved"; never substitute a guessed company. |
| Supplied manager not current at account | Report it; do not search for a replacement. |
| No `valid` email | Show `catchall` or "not found"; never present a candidate as confirmed. |
