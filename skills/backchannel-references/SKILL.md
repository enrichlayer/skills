---
name: backchannel-references
description: Verify likely backchannel reference contacts for a candidate by checking which of their recommenders, related profiles whose headline names a target employer, and user-supplied colleague profiles overlapped with them as employees at prior employers, with month overlaps, employer headcount context, and title-inferred senior / same-level / junior / cross-functional buckets. Can widen the pool with a people search at the prior employers. Use when asked for "backchannel references", "who worked with this person", or "find former colleagues of".
---

# Backchannel References

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

It builds the colleague pool from what the candidate's profile already names (`recommendations[]` with a profile URL, `relatedProfiles[]` whose headline names a target employer) plus any colleague profile URLs the user supplies (ATS or CRM export, CSV, names they already know). On request it adds people found with `enrichlayer_people_search` at the same employers (see [Finding people](#finding-people)). It then verifies each one's tenure overlap at the candidate's prior employers and buckets them by title.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidate` | Yes | — | Profile URL, work email, or `Name @ domain` |
| `company_domain` | If `Name @ Company` without a domain | — | Needed by `enrichlayer_work_contact_find` |
| `colleague_urls` | No | none | Profile URLs (or a CSV with a profile URL column) of people the user thinks worked with the candidate. Without it, the skill can search for colleagues (see [Finding people](#finding-people)) |
| `employers` | No | none | Employers the user names; these take precedence in step 2 |
| `employers_to_check` | No | `2` | Max 3 prior employers |
| `min_overlap_months` | No | `6` | Minimum shared months |
| `function_focus` | No | candidate's function | Used for bucketing and the large-employer flag |
| `max_verifications` | No | `10` | Cap on colleagues verified; a cap, not a target — never pad the pool to reach it |
| `use_related_profiles` | No | `true` | Verify `relatedProfiles[]` whose `headline` names a target employer; the rest are listed unchecked unless the user opts in |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost (stored copy) | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds possible colleagues when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 per profile, no sections; 404 free | Candidate history, `recommendations[]`, `relatedProfiles[]`; one call per colleague to verify overlap |
| `enrichlayer_results_more` | 1 per page (priced like the lookup that produced the cursor) | `experience[]` or `companySize.employeeCountOverTime` when left out of a long answer and named in `more` |
| `enrichlayer_work_contact_find` | 1 (0 when the person is not found) | Resolve `Name @ domain` to a `valid` address for `enrichlayer_people_profile_enrich(email=...)` |
| `enrichlayer_company_enrich` | 1 per employer, no sections | `companySize.employeeCountOverTime[]`, `companySize.range` |

No sections are requested. `experience[]` is often left out of long profiles and named in `more`; each `enrichlayer_results_more` page costs 1 credit. Budget 2 credits per person (worst case 3). Any lookup that must be fetched live costs +9 (profile not refreshed in the last 30 days).

Estimate (stored copies): candidate 2 + employers N + colleagues 2 × M, where M is the pool to verify after step 3. Example, 2 employers and 5 colleagues: 2 + 2 + 10 = **14 credits**; at 3 per person 3 + 2 + 15 = **20**. Add 1 for `enrichlayer_work_contact_find` on the `Name @ domain` path. Live-fetch worst case adds +9 per lookup (here 8 × 9 = 72 more). 404s cost 0.

`enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate and wait for confirmation before the colleague batch; report the actual total from the summed `creditCost`.

## Workflow

1. **Resolve the candidate (1–3 credits).**
   - URL: `enrichlayer_people_profile_enrich(profile=<url>)`.
   - Work email: `enrichlayer_people_profile_enrich(email=<email>)`.
   - `Name @ domain`: `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)`, then `enrichlayer_people_profile_enrich(email=<candidate whose validity is "valid">)`. Never use a `catchall` or unverified candidate; if none is `valid`, ask for the profile URL. Label the match "resolved via work email" and confirm identity with the user before spending more.
   - If `experience[]` is named in `more`, page it with `enrichlayer_results_more(cursor=...)` until the full history is in hand.
2. **Pick employers.** Employers the user names take precedence (confirm each appears in `experience[]` with a `company.url`). Otherwise group entries by normalized `company.url`, merge their date ranges, exclude any company where the candidate has an ongoing entry, and take the top `employers_to_check` by merged tenure, then recency. State the selection rule and any skipped employers in the output. An entry without `company.url`: ask the user for the company URL; do not guess it from the name.
3. **Build the pool (free, from the candidate response).**
   - `recommendations[]` entries with a `url` (source `recommendation`). Entries without a `url` are listed as "named recommender, not verifiable" and cost nothing. Do not quote recommendation `text` verbatim; a one-clause paraphrase of the stated working relationship is allowed in a "Relationship basis" note, labelled "per recommendation".
   - `colleague_urls` from the user (source `user-supplied`).
   - `relatedProfiles[]` when `use_related_profiles` is true (source `relatedProfiles`): verify only those whose `headline` names a target employer. List the rest for free as "related profile, not checked (headline does not name <employers>)"; verify them only if the user explicitly opts in.
   - Dedupe by normalized URL (lowercase, no trailing slash, no query); drop the candidate. Order: recommendation, user-supplied, relatedProfiles. Cut at `max_verifications`; do not pad to reach it.
4. **Widen the pool (optional).** If the pool is thin or the user asks for more people from an employer, search for colleagues (see [Finding people](#finding-people)). Do not guess profile URLs, do not run `enrichlayer_work_contact_find` or profile lookups on invented names, and do not present unverified people as colleagues.
5. **Quote and confirm.** Show pool size, employers, the stored-copy estimate and the live-fetch worst case; wait for confirmation (always needed above five paid calls or 20 credits). Re-quote and wait again if actual spend passes 1.5× the estimate.
6. **Verify each colleague (1–3 credits each).** `enrichlayer_people_profile_enrich(profile=<url>)`; page `experience[]` with `enrichlayer_results_more` if it is named in `more`. Stop paging a colleague once a target-employer entry is found, or once the entries on a page end before the candidate's earliest target start date.
   - **Strict filter:** keep an `experience[]` entry only if its normalized `company.url` equals the target employer's URL; same-name companies are a different company.
   - **Employment only:** if the title indicates a non-employee affiliation (instructor, beta tester, creator, advisor, investor, board member, volunteer, freelance), do not count it as overlap; list the person under "Affiliated, not a co-worker" and exclude them from the headline count.
7. **Compute overlap** per matching entry:
   - Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. No `endDate` = ongoing → today. A `YYYY` start counts from `YYYY-01`, a `YYYY` end to `YYYY-12`; label the overlap `"approx (year-only)"`. A `startDate` of `YYYY-01-01` or an `endDate` of `YYYY-12-31` is possibly year-only: label it `"approx (possibly year-only)"`, in both table and JSON. Clamp any future end to today.
   - `overlap_start = max(cand.startDate, coll.startDate)`, `overlap_end = min(cand.endDate or today, coll.endDate or today)`.
   - `overlap_months = (end.year − start.year) × 12 + (end.month − start.month) + 1`; discard if ≤ 0 or < `min_overlap_months`.
   - Merge overlapping or adjacent matching entries at the same employer into one overlap window; report the title held longest during the overlap and list the others in a note.
8. **Employer context (1 credit each).** Skip `enrichlayer_company_enrich` for any employer with no verified overlap. Otherwise `enrichlayer_company_enrich(url=<company.url>)` and anchor to each reference's own overlap midpoint: take the nearest `companySize.employeeCountOverTime[]` point inside that reference's overlap window and show its own `date`; never interpolate. If no point lies inside the window, set `headcount_near_overlap` to null and report `companySize.range` as "current, no headcount in the overlap". If `employeeCountOverTime` is named in `more`, do not page it when `companySize.range` is already above 300; report the range as "current, history not fetched". Above ~300 employees, an overlap alone is weak evidence that two people worked together: flag such references "large employer" unless their `jobFunction` or title family matches `function_focus`.
9. **Bucket** using titles held during the overlap. Use `seniority` and `jobFunction` when present, else the title; all buckets are title-inferred, never reporting lines:
   - senior (title-inferred): higher seniority (Head/Director/VP/Chief, or "Manager" when the candidate is IC) in the same function.
   - same-level (title-inferred): same function and seniority band.
   - junior (title-inferred): candidate senior to colleague in the same function.
   - cross-functional (title-inferred): different function.
10. **Rank** within bucket: source `recommendation` first, then overlap months, then recency of overlap end. Report the actual total from summed `creditCost`.

Never fabricate people, signals or fields; reporting lines are inferred from titles only — label them "inferred". Stamp every claim with `meta.updatedAt`.

### Finding people

Use this when the pool from the candidate's own profile is thin, or when the user asks to widen it. One search per target employer. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - People still there: `enrichlayer_people_search(filters={"currentRole": {"title": "<function words of the candidate's team>", "company": {"name": "<company name>"}}}, pageSize=10)`
   - People who left: `enrichlayer_people_search(filters={"pastRole": {"title": "<function words of the candidate's team>", "company": {"profileUrl": ["<employer profile URL>"]}}}, pageSize=10)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Exclude people already in the pool with `exclude={"personId": ["<personId>"]}`. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1–3 credits per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

Headline count = verified co-worker references only. Start with the employer selection rule and any skipped employers.

| Bucket | Name | Title During Overlap | Company | Overlap (YYYY-MM → YYYY-MM) | Months | Precision | Headcount (date) | Source | Relationship basis | Profile URL | Updated |
|---|---|---|---|---|---|---|---|---|---|---|---|

Affiliated, not a co-worker: name, company, non-employee title, reason (not in the headline count).

Not verified: named recommenders without a URL, related profiles not checked, and pool members with no overlap (count only).

JSON:
```json
{"candidate":{"fullName":"","url":""},"employer_selection":{"rule":"user-named|merged tenure","skipped":[]},"employers":[{"name":"","url":"","companySizeRange":[0,0]}],"references":[{"bucket":"senior|same-level|junior|cross-functional","source":"recommendation|user-supplied|relatedProfiles","fullName":"","url":"","company":{"name":"","url":""},"title":"","other_titles":[],"seniority":[],"jobFunction":[],"overlap_start":"YYYY-MM","overlap_end":"YYYY-MM","overlap_months":0,"precision":"month|approx (year-only)|approx (possibly year-only)","headcount_near_overlap":{"value":0,"date":"YYYY-MM-DD"},"note":"","relationship_basis":"","flags":["large employer"],"basis":"inferred_from_titles","updatedAt":""}],"affiliated":[{"fullName":"","url":"","company":{"name":"","url":""},"title":"","reason":""}],"not_checked":[{"name":"","url":"","reason":""}],"not_on_v3":[],"credits":{"estimate":0,"worst_case":0,"actual":0}}
```
`headcount_near_overlap` may be `null`; explain in `note`.

Always close with one line: "I can search for more people who worked at <employers>, or check colleague profile URLs you send."

## Error Handling

- **400**: bad parameter (e.g. URL format) — fix the input and retry once.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, report what finished and the credits used so far.
- **404**: profile or company not found (free) — skip it and note it.
- **409**: fresh copy unavailable; the error gives `cachedProfileAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least that age and label the data with its age (free).
- **429**: back off 2s/4s/8s; continue in smaller batches.
- **5xx**: retry once after 10s; else return partial output labelled partial.
- **No `valid` email on the `Name @ domain` path**: ask for the profile URL; do not look up `catchall` candidates.
- **Empty pool** (no recommenders with URLs, no matching related profiles, no `colleague_urls`): say so, and offer a people search at the target employers (see [Finding people](#finding-people)) or ask for colleague profile URLs. Spend nothing further.
- **No overlaps**: report "no overlapping colleagues among the N profiles checked" — do not invent references; suggest the user supply more colleague URLs.
