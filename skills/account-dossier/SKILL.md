---
name: account-dossier
description: Builds a dated, single-account pre-deal brief covering firmographics, funding, M&A, headcount trend, recent company posts, and open-posting count for up to 4 credits (stored copy; 5–8 for large accounts whose funding rounds overflow), with an opt-in leadership slice and recommended buyer built from leader profile URLs you supply. Use for "account dossier", "account brief", "research this company before the deal", or "everything about [domain]".
---

# Account Dossier

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Produce one comprehensive, source-dated brief on a target account so a seller can walk into a deal with verified context.

On v3 the company part runs in full from one profile call. The leadership slice uses profile URLs the user supplies, or finds leaders with `enrichlayer_people_search` (see [Finding people](#finding-people)). Job search is not available on v3 yet, so open roles are a count (`jobs.count`) without titles, functions or dates.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (preferred), company name, or company profile URL. |
| `headcount_lookback_months` | No | `12` | Compare the latest headcount point with the point nearest this many months ago. |
| `include_leaders` | No | `false` | Opt-in leadership slice + recommended buyer. Needs `leader_profiles`. |
| `leader_profiles` | With `include_leaders` | — | 1–5 person profile URLs or usernames the user supplies (from a CRM export, org chart or own research). When left out, the skill searches for them (see [Finding people](#finding-people)). |
| `buyer_titles` | No | `Chief, CEO, CTO, Founder, Co-founder, VP, Head of, Director` | Title keywords used to rank the supplied leaders for the recommended buyer. |
| `include_contact` | No | `false` | Opt-in work email for the chosen buyer (needs `include_leaders=true`). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds leaders at the company when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (`linkedinUrl`) and logo. |
| `enrichlayer_company_search` | 0 | Name → up to 10 matches when no domain is given. |
| `enrichlayer_company_enrich` | 1 base + 1 each for `funding`, `extra`, `acquisitions` when that section returns data; `activities` 0; +9 if fetched live | Firmographics, funding, M&A, headcount series, growth metrics, 10 newest posts, `jobs.count`, technologies, affiliates. |
| `enrichlayer_company_posts` | 0 | Fallback for recent posts when `activities.posts[]` is missing. |
| `enrichlayer_people_profile_enrich` | 1 per leader; +9 each if fetched live | Opt-in leadership slice. |
| `enrichlayer_work_contact_find` | 1 (0 when the person is not found) | Opt-in work email for the chosen buyer. |
| `enrichlayer_results_more` | Same as the lookup that produced the cursor | Only for lists named in `more`: `funding.rounds` (+2 per page: base + funding) or, on request, `companySize.employeeCountOverTime` (+1 per page); quote the cost first. |

**Estimate (stored copy):** company dossier = resolve 0 + profile up to 4 (1 base + `funding` 1 + `extra` 1 + `acquisitions` 1, each only when non-empty) = **up to 4 credits**; a company with no funding or M&A on file costs 2. **Large accounts** (`employeeCount` above ~5,000 or many funding rounds) can overflow the 24 KB answer: +2 for a `funding.rounds` page, and +1 per headcount-series page (~680 points per page, oldest first, so every page is needed to reach the latest point). The headcount series is not paged by default (step 4), so a typical large account costs 4–6; with the series paged, 7–8. `include_leaders=true` adds **+1 per supplied profile** (3 leaders = +3, 5 = +5); `include_contact` adds 1. Full run with 5 leaders and contact: up to **10 credits**. Worst case: +9 for each profile fetched live (company dossier up to 13; with 5 leaders and contact up to 64). 404s and errors are free.

Guardrails: `enrichlayer_credits_check` reads the remaining balance for free; quote the estimate (stored copy and live worst case) and wait for confirmation before any paid call. Report the actual total as the sum of `creditCost`. For the full buying committee use `deal-war-room` (which can import this dossier's JSON) or `buying-org-chart`.

## Workflow

1. **Resolve (free).** If a company profile URL was supplied, skip this. Domain: `enrichlayer_company_logo_search(q=<domain>)`; keep the match whose `domain.resolved` equals the domain. Name: `enrichlayer_company_search(q=<name>)`; pick by domain, location and `employeeCount`, and ask the user when several match. No match → stop and report; nothing was charged.
2. **Quote.** State the estimate and the live worst case; if the resolved `employeeCount` is above ~5,000, quote the large-account range too. Wait for confirmation.
3. **Profile.** `enrichlayer_company_enrich(url=<url>, funding="include", extra="include", acquisitions="include", activities="include")`. For a large account, pass `activities="exclude"` instead and take posts from the free `enrichlayer_company_posts` (step 6), which leaves more room for `funding.rounds` inline. Extract: `name`, `websiteUrl`, `industries[]` (primary), `companySize.range`, `companySize.employeeCount`, `location` (hq), `foundedYear`, `specialties`, `categories[]`, `technologies.items[]` and `technologies.count`, `funding.rounds[]`, `funding.summary`, `stock`, `acquisitions`, `affiliatedCompanies[]`, `companySize.employeeCountOverTime[]`, `headcountGrowthMetrics`, `activities.posts[]`, `jobs.count`, and `meta.updatedAt`.
   - **Left-out rounds:** if `funding.rounds` is named in `more`, quote +2 credits and page it once with `enrichlayer_results_more` after confirmation or within a pre-approved budget. If declined, render total, round count and last round from `funding.summary` and mark the table "rounds not fetched".
   - **Total funding:** read `funding.summary.totalFundingAmountUsd` first. If it is missing, sum the non-null `funding.rounds[].moneyRaisedUsd` and label it `"partial (N undisclosed rounds)"`. Even when the summary total exists, append "(N rounds have no amount on file)" and note any gap between `funding.summary.roundsCount` and the rounds returned.
   - **Investors:** strip Unicode format characters, normalize firm aliases, collapse duplicate rounds; firm vs angel only from `investors[].type`.
   - **M&A:** list `acquisitions.acquired[]` (company, `announcedDate`, `priceUsd`) and `acquisitions.acquiredBy`. Missing → "not on file".
   - **Affiliates:** drop `affiliatedCompanies[]` entries with `/showcase/` URLs as brand pages (never subsidiaries or corporate-activity evidence). Label the rest with their `relationship`, or "declared affiliate (unverified ownership)" when it is missing.
   - **Size & tech:** when `companySize.range` conflicts with the latest headcount figure, lead with the headcount figure and mark the range as stale. Render tech as "Website technologies detected: N (first three listed: …; site tooling, not product stack)".
4. **Headcount delta.** From `companySize.employeeCountOverTime[]`: `now` = the latest point, `then` = the point nearest (run date − lookback months). Show each point's own `date`; never interpolate. Delta % = (now − then) / then × 100, one decimal. If the series is missing, has one point, or `then` is 0, show "n/a". Add `headcountGrowthMetrics.trend` and `annualGrowthRate` with `lastComputedAt` when present.
   - If the series is in `more` rather than `data` and the lookback is 12 months, do not page it: report `headcountGrowthMetrics.annualGrowthRate` and `trend` with `lastComputedAt`, plus `companySize.employeeCount`, labelled "dated series not fetched (N pages, N credits)". Page the series only when the user asks for dated points or a non-12-month lookback, and after quoting the cost.
5. **Leadership slice (only if `include_leaders=true`).** If `leader_profiles` is empty, find leaders first (see [Finding people](#finding-people)); if none are found or picked, render "Leadership: not fetched". Never guess URLs or names. For each supplied or picked leader: `enrichlayer_people_profile_enrich(profile=<url>)`. Keep it only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the target URL; drop same-name companies, subsidiaries and parents. Record `fullName`, `headline`, `title`, `startDate` of the current role, tenure in months, `seniority`, `isDecisionMaker`. Never quote `about` verbatim; ground descriptions in `headline` and `experience[]`.
6. **Company updates.** From `activities.posts[]`, take the 5 most recent with their `publishedDate`; summarize each in ≤ 15 words without going beyond the text. If `activities` was excluded or is missing, `enrichlayer_company_posts(url=<url>, page=1, pageSize=10)` (free).
7. **Open roles.** Report `jobs.count` as "N open postings on the company profile as of <meta.updatedAt>"; if N is a round ceiling (e.g. exactly 1000), render "1,000+ (likely capped by the source)". Job titles, functions and posting dates are not available on v3 yet; do not infer them. If the count is 0 (especially alongside headcount growth), write "0 postings listed on the company profile as of <date> (company may recruit elsewhere)". Missing → "not on file".
8. **Target buyer (only with kept leaders).** Pick the leader whose title best matches `buyer_titles`, preferring `isDecisionMaker` and higher `seniority`; give a one-line reason. Do not cite open-role functions as the reason.
9. **Opt-in contact.** If `include_contact=true`: `enrichlayer_work_contact_find(full_name=<buyer fullName>, domain=<company domain>, limit=3)`. Show only `validity: "valid"` as confirmed; label `catchall` as "domain accepts any address". None found → "not found" (0 credits).
10. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its date (`meta.updatedAt`, round `announcedDate`, post `publishedDate`, headcount point `date`).
11. **Report cost.** Sum `creditCost` across all calls and show it next to the estimate.

### Finding people

Use this when `include_leaders=true` and `leader_profiles` is empty. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head OR director) security", "company": {"name": "<company name>"}}}, pageSize=10)`: the title words follow the user's focus, e.g. security leaders.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Offer at most 5 people. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
# Account Dossier — Acme Corp — run 2026-12-15 (profile updated 2026-12-02)
**Snapshot:** Software · 501–1000 employees · San Francisco, US · founded 2014
**Headcount:** 742 on 2026-12-01 vs. 655 on 2025-12-01 (+13.3%) · trend: growing (computed 2026-11-30)
**Website technologies detected:** 48 (first three listed: React, Segment, HubSpot; site tooling, not product stack)

## Funding & M&A
**Total funding:** $2.2B (`funding.summary.totalFundingAmountUsd`) · last round Series E, 2025-06

| Date | Event | Amount | Investors / Target |
|---|---|---|---|

M&A: acquired Example Data Co (2024-03, price not on file)
Affiliated companies: Acme Labs (declared affiliate (unverified ownership))

## Leadership slice (opt-in `include_leaders`, supplied profiles)
| Name | Title | In role since | Tenure (mo) |
|---|---|---|---|

## Recent updates
| Published | Summary |
|---|---|

## Open roles
14 open postings on the company profile as of 2026-12-02 (titles not available on v3 yet).

## Recommended buyer
Jane Doe, VP Engineering — decision maker, VP-level, matches buyer_titles. Email: jane.doe@acme.example (valid)

Credits: 7 spent (estimate up to 8 stored copy with 3 leaders + contact; up to 44 if all fetched live)
```

```json
{
  "company": {"name": "", "url": "", "domain": "", "updated_at": "2026-12-02"},
  "headcount": {"now": 742, "now_date": "2026-12-01", "then": 655, "then_date": "2025-12-01", "delta_pct": 13.3, "trend": "", "annual_growth_rate_pct": null, "series": "in answer | not fetched (N pages, N credits) | paged"},
  "total_funding": {"amount_usd": null, "source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds)"},
  "funding": [{"type": "", "announced_date": "", "amount_usd": null, "investors": []}],
  "m_and_a": {"acquired": [{"name": "", "announced_date": "", "price_usd": null}], "acquired_by": null},
  "affiliated_companies": [{"name": "", "url": "", "label": "<relationship> | declared affiliate (unverified ownership)"}],
  "leaders_status": "not fetched (opt-in include_leaders) | not fetched (none found or picked) | fetched",
  "leaders": [{"name": "", "title": "", "start_date": "", "profile_url": ""}],
  "updates": [{"published_date": "", "summary": "", "url": ""}],
  "open_roles": {"count": 14, "as_of": "2026-12-02", "titles": "not available on v3 yet"},
  "recommended_buyer": {"status": "not fetched | chosen", "profile_url": "", "reason": "", "work_email": "", "work_email_validity": "not_requested | valid | catchall | not found"},
  "credits_spent": 7
}
```

Emit every key above, using `[]` for empty arrays. `annual_growth_rate_pct` is `headcountGrowthMetrics.annualGrowthRate` × 100, one decimal (the API returns a ratio).

## Error Handling

| Case | Action |
|---|---|
| No match from `enrichlayer_company_logo_search` / `enrichlayer_company_search` | Stop; report no match (nothing charged); suggest checking the domain or supplying the profile URL. |
| 400 | Bad parameter — fix the call (URL format, numbers unquoted, sections `"include"`) and retry once. |
| 401 | Invalid or missing credentials — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop; output the sections completed so far and the credits spent. |
| 404 | Company or leader not found (free) — company: stop; leader: drop it and note it. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once; then render that section as "temporarily unavailable". |
| Empty section (no funding, no posts, no headcount series) | Write "not on file as of <date>"; never fill gaps. |
| `include_leaders` without `leader_profiles` | Search for leaders (see [Finding people](#finding-people)); finish the company dossier even if none are found. |
| Leader fails company-URL post-filter | Drop it (same-name or subsidiary noise); note how many were dropped. |
| `/showcase/` affiliate link | Drop as brand page; never call it a subsidiary. |
