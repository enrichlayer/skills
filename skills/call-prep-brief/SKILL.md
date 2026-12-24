---
name: call-prep-brief
description: Produces a crisp one-screen, dated brief for an upcoming conversation in one of three modes — inbound triage, pre-call brief, or discovery call plan — from the attendee's profile and posts, their company's funding, posts, headcount trend and open-posting count. Attendees must be given as profile URLs or emails; open-role titles are not available. Use for "prep me for my call", "who is this inbound lead", "discovery plan for tomorrow's meeting", or "call brief".
---

# Call Prep Brief

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Give a seller a one-screen, source-dated read on a person and their company, shaped for triage, a pre-call brief, or a discovery plan.

Reduced scope on v3: hiring is reported as the open-posting count on the company profile (`jobs.count`) plus the headcount trend, not as job titles from the past month, because job search is not available on v3 yet. Attendees must be supplied as profile URLs or emails; the skill cannot find people by name and company.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `mode` | Yes | `pre-call` | `triage`, `pre-call`, or `discovery`. |
| `attendee` | Yes | — | Profile URL (preferred) or work email. A name plus company is not enough: person search is not available on v3 yet. |
| `extra_attendees` | No | — | Up to 3 more profile URLs or emails (pre-call / discovery only). |
| `our_offer` | No | — | One line on what you sell; used to tailor questions. |
| `meeting_date` | No | today | Used for "days since" math. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_profile_enrich` | 1 base (404 free); `activities` 0; +9 if fetched live | Attendee by `profile=` or `email=`: `headline`, `experience[]`, `education[]`, `activities.posts[]`. |
| `enrichlayer_company_enrich` | 1 base; `funding` +1 when it returns rounds; `activities` 0; +9 if fetched live | Size, industries, `funding.rounds[]`, `activities.posts[]`, `jobs.count`, `headcountGrowthMetrics`. |
| `enrichlayer_company_logo_search` | 0 | Triage: company size, industry and profile URL from the email domain. |
| `enrichlayer_contact_validate` | 1 | Triage only, when the email domain cannot be classified locally as free, disposable or business. |

**Estimates (stored copies):** triage 1–2 credits (person 1, `enrichlayer_contact_validate` +1 only when needed; company lookup free) · pre-call ≈ 1 + 2 = **3** per attendee and company (+1 per extra attendee at the same company, +3 per attendee at another company) · discovery ≈ 3–12 (1 attendee: 3; 4 attendees at one company: 6; 4 attendees at 4 companies: 12).

**Worst case:** +9 per profile that has to be fetched live (not looked up in the last 30 days). A single pre-call brief can reach 3 + 18 = 21 credits; 4 attendees at one company up to 6 + 45 = 51.

There is no credit-balance tool. Before more than five paid calls or above 20 credits (stored-copy estimate or worst case), quote both numbers and wait for confirmation. Report the actual total as the sum of `creditCost` across all calls.

## Workflow

1. **Estimate.** For multi-attendee or discovery runs, quote the stored-copy estimate and the live-fetch worst case; wait for confirmation when the rule above applies.
2. **Resolve the attendee.**
   - URL given → go to step 3.
   - Email given → classify the domain locally first (well-known free providers such as gmail.com, disposable domains). Disposable → triage ends with "low-quality lead" (0 credits). Free provider → note it as a triage signal and continue. Only if the domain cannot be classified, `enrichlayer_contact_validate(email=<email>)` (1 credit) and use `isDisposable`, `isConsumer`, `emailStatus`. Then `enrichlayer_people_profile_enrich(email=<email>, activities="include")`. 404 (free) → report "not resolvable from email", ask for a profile URL, stop.
   - Name and company only → say that person search is not available on v3 yet and ask for a profile URL or email. Do not guess a profile URL or try names.
3. **Person.** `enrichlayer_people_profile_enrich(profile=<url>, activities="include")`. Date each post from `activities.posts[].publishedDate`; if missing, decode a `urn:li:activity:<id>` in `url` as `Number(BigInt(id) >> 22n)` = epoch ms → UTC `YYYY-MM-DD` (0 credits; for reshares this is the original post date). Posts with neither are `undated` and are never given a date or called recent. Lead with `activities.posts[]` (up to 100, the best talking-point source), then `headline`, current role + `startDate`, prior 3 roles from `experience[]`, `education[]`. Use `activities.articles[]` only if present. **Never quote `about` verbatim**; summarize from `headline`, `experience[]` and posts instead. Dates are only as precise as given: show `2024` or `2024-03` as is, treat year-only dates as approximate.
4. **Company.** Current role = an `experience[]` entry with no `endDate`; if several, prefer the one whose company matches the email domain, else ask. From its `company.url`: `enrichlayer_company_enrich(url=<company url>, funding="include", activities="include")`. Extract `companySize.range`, primary `industries[]`, the newest `funding.rounds[]` entry (`fundingType`, `moneyRaisedUsd`, `announcedDate`) or `funding.summary.lastRoundType` / `lastRoundDate`, the newest dated `activities.posts[]` (a primary talking-point source), `jobs.count`, `headcountGrowthMetrics.trend` and `annualGrowthRate`. Stamp company facts with `meta.updatedAt` or the item's own date. No `company.url` on the experience entry → `enrichlayer_company_logo_search(q=<company website domain or email domain>)` (free) and keep the match whose `domain.resolved` equals the domain; no match → note the gap, skip the company section.
5. **Hiring.** Not available on v3 yet: job search, so no open-role titles, functions or posting dates. Report `jobs.count` as "N open postings on the company profile as of `meta.updatedAt`" (0 → "none listed on the profile; may recruit elsewhere") and the headcount trend from `headcountGrowthMetrics`. Never infer role titles from the count or from posts.
6. **Mode-specific synthesis:**
   - **triage:** fit verdict (`Pursue` / `Nurture` / `Disqualify`) from `experience[].seniority` / `isDecisionMaker` (Director+ → strong), company size vs. ICP, and free/disposable email. Get size and industry from `enrichlayer_company_logo_search(q=<email domain>)` (free) instead of a company profile; skip steps 4–5.
   - **pre-call:** 3 talking points, each tied to a dated fact (new role, funding, company post, headcount trend); 1 rapport hook from `activities.posts[]` first, then `education[]`; `activities.articles[]` only if present.
   - **discovery:** 5 open questions mapped to observed signals, likely pains for their function (`experience[].jobFunction`), and success criteria to confirm on the call.
7. **Date math.** Days in role = `meeting_date` − `startDate`; days since funding = `meeting_date` − `announcedDate`. For `YYYY-MM` or `YYYY` dates, count from the first day of the period and label "approx".
8. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its date. A missing field means "not on file", never zero. If `activities.posts[]` is missing, say "none on file" and fall back to `headline`, `experience[]`, and company `activities.posts[]`; never invent a post.
9. **Report cost.** Sum `creditCost` from every call and show it next to the estimate.

## Output Format

```markdown
## Call Brief (pre-call) — Jane Doe, VP Ops @ Acme Corp — meeting 2026-12-16
| Fact | Detail | Date |
|---|---|---|
| Role | VP Operations, ~75 days in role (approx) | started 2026-10 |
| Funding | Series C, $40M | 2026-09-12 |
| Hiring | 6 open postings on the company profile; headcount trend up, +18% annual | as of 2026-12-14 (profile updated) |
| Post | Shared a piece on warehouse automation | 2026-12-09 or undated |

**Talking points:** 1) … 2) … 3) …
**Rapport hook:** …
**Not available on v3 yet:** open-role titles (job search).
**Credits:** 3 estimated · 3 spent.
```

```json
{
  "mode": "pre-call",
  "meeting_date": "2026-12-16",
  "attendee": {"fullName": "", "jobTitle": "", "profile_url": "", "startDate": "", "days_in_role": 75, "days_in_role_approx": true},
  "company": {"name": "", "url": "", "updatedAt": "", "last_funding": {"fundingType": "", "moneyRaisedUsd": null, "announcedDate": ""}, "posts": [{"publishedDate": "", "summary": ""}]},
  "hiring": {"jobs_count": 6, "as_of": "", "headcount_trend": "", "annualGrowthRate": null, "titles": "not available on v3"},
  "talking_points": [{"point": "", "source_date": ""}],
  "verdict": null,
  "credits_estimated": 3,
  "credits_spent": 3
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — check the call against the tool's parameters (e.g. one identifier only on `enrichlayer_people_profile_enrich`); fix and retry once. |
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop; return what was gathered, say which sections are missing, and report credits spent so far. |
| 404 | Profile or company not found (free) — continue with the remaining source and note the gap. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once; then mark the section "temporarily unavailable". |
| Email 404 | Report "not resolvable from email"; ask for a profile URL; do not guess. |
| Only a name / company given | Person search is not available on v3 yet; ask for a profile URL or email. |
| Missing `activities.posts[]` | "none on file"; lean on `headline`, `experience[]`, company `activities.posts[]`. |
| Missing `jobs.count` | Hiring line reads "not on file"; open-role titles are not available on v3 yet. |
| `about` text | Never quote it in the brief. |
