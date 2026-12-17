---
name: backchannel-references
description: Verify likely backchannel reference contacts for a candidate by checking which of their recommenders, related profiles and user-supplied colleague profiles overlapped with them at prior employers, with month overlaps, employer headcount context, and title-inferred senior / same-level / junior / cross-functional buckets. Does not discover colleagues by employee search (not on v3 yet). Use when asked for "backchannel references", "who worked with this person", or "find former colleagues of".
---

# Backchannel References

Reduced scope on v3: there is no employee list or person search yet, so the skill cannot pull everyone who worked at an employer. It builds the colleague pool from what the candidate's profile already names (`recommendations[]` with a profile URL, `relatedProfiles[]`) plus any colleague profile URLs the user supplies (ATS or CRM export, CSV, names they already know), then verifies each one's tenure overlap at the candidate's prior employers and buckets them by title.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidate` | Yes | — | Profile URL, work email, or `Name @ domain` |
| `company_domain` | If `Name @ Company` without a domain | — | Needed by `find_work_emails` |
| `colleague_urls` | No | none | Profile URLs (or a CSV with a profile URL column) of people the user thinks worked with the candidate. This replaces employee search, which v3 does not have yet |
| `employers_to_check` | No | `2` | Max 3 most recent prior employers |
| `min_overlap_months` | No | `6` | Minimum shared months |
| `function_focus` | No | candidate's function | Used for bucketing and the large-employer flag |
| `max_verifications` | No | `10` | Cap on colleague profile calls |
| `use_related_profiles` | No | `true` | Include `relatedProfiles[]` in the pool (suggestions, not verified colleagues) |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost (stored copy) | Use |
|---|---|---|
| `get_person_profile` | 1 per profile, no sections; 404 free | Candidate history, `recommendations[]`, `relatedProfiles[]`; one call per colleague to verify overlap |
| `find_work_emails` | 1 (0 when the person is not found) | Resolve `Name @ domain` to a `valid` address for `get_person_profile(email=...)` |
| `get_company_profile` | 1 per employer, no sections | `companySize.employeeCountOverTime[]` point nearest the overlap midpoint, `companySize.range`, `headcountGrowthMetrics` |

No sections are requested: `recommendations[]`, `relatedProfiles[]`, `experience[]` and `companySize` come with the base profile. Any lookup that must be fetched live costs +9 (profile not refreshed in the last 30 days).

Estimate (stored copies): candidate 1 + employers 2 × 1 + colleague verifications 10 × 1 = **13 credits** for 2 employers and 10 colleagues; 1 + 3 + 15 = **19** for 3 employers and 15 colleagues. Add 1 for `find_work_emails` on the `Name @ domain` path. Worst case if every profile is fetched live: 13 × 10 = **130** (19 × 10 = 190). Colleagues already confirmed by the candidate's own data or with a 404 cost 0.

There is no credit-balance tool. Quote the estimate and wait for confirmation before the colleague batch; report the actual total from the summed `creditCost`.

## Workflow

1. **Resolve the candidate (1–2 credits).**
   - URL: `get_person_profile(profile=<url>)`.
   - Work email: `get_person_profile(email=<email>)`.
   - `Name @ domain`: `find_work_emails(full_name=<name>, domain=<domain>, limit=3)`, then `get_person_profile(email=<candidate whose validity is "valid">)`. Never use a `catchall` or unverified candidate; if none is `valid`, ask for the profile URL. Label the match "resolved via work email" and confirm identity with the user before spending more.
2. **Pick employers.** From `experience[]`, take the top `employers_to_check` prior entries with an `endDate` and a `company.url`, ordered by tenure length then recency. An entry without `company.url`: ask the user for the company URL; do not guess it from the name.
3. **Build the pool (free, from the candidate response).**
   - `recommendations[]` entries with a `url` (source `recommendation`). Entries without a `url` are listed as "named recommender, not verifiable" and cost nothing. Do not quote recommendation `text`.
   - `relatedProfiles[]` when `use_related_profiles` is true (source `relatedProfiles`). These are suggestions; many will not be colleagues.
   - `colleague_urls` from the user (source `user-supplied`).
   - Dedupe by normalized URL (lowercase, no trailing slash, no query); drop the candidate. Order: recommendation, user-supplied, then relatedProfiles whose `headline` names one of the target employers, then the rest. Cut at `max_verifications`.
4. **Say what v3 cannot do.** If the user asks to widen the pool with a person search or employee list at an employer, say plainly that person search and employee lists are not on v3 yet, and ask for colleague profile URLs instead. Do not guess profile URLs, do not run `find_work_emails` or profile lookups on invented names, and do not present unverified people as colleagues.
5. **Quote and confirm.** Show pool size, employers, the stored-copy estimate and the live-fetch worst case; wait for confirmation (always needed above five paid calls or 20 credits).
6. **Employer context (1 credit each).** `get_company_profile(url=<company.url>)`. Take the `companySize.employeeCountOverTime[]` point nearest the overlap midpoint (midpoint of the candidate's tenure there) and show that point's own `date`; never interpolate. If no point lies within 12 months of the midpoint, report `companySize.range` with "current, no headcount near the overlap". Above ~300 employees, an overlap alone is weak evidence that two people worked together: flag such references "large employer" unless their `jobFunction` or title family matches `function_focus`.
7. **Verify each colleague (1 credit each).** `get_person_profile(profile=<url>)`. **Strict filter:** keep an `experience[]` entry only if its normalized `company.url` equals the target employer's URL; same-name companies are a different company.
8. **Compute overlap** per matching entry:
   - Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. No `endDate` = ongoing → today. A year-only `startDate` counts from `YYYY-01`, a year-only `endDate` to `YYYY-12`; label the overlap `"approx (year-only)"`. Clamp any future end to today.
   - `overlap_start = max(cand.startDate, coll.startDate)`, `overlap_end = min(cand.endDate or today, coll.endDate or today)`.
   - `overlap_months = (end.year − start.year) × 12 + (end.month − start.month) + 1`; discard if ≤ 0 or < `min_overlap_months`.
9. **Bucket** using titles held during the overlap. Use `seniority` and `jobFunction` when present, else the title; all buckets are title-inferred, never reporting lines:
   - senior (title-inferred): higher seniority (Head/Director/VP/Chief, or "Manager" when the candidate is IC) in the same function.
   - same-level (title-inferred): same function and seniority band.
   - junior (title-inferred): candidate senior to colleague in the same function.
   - cross-functional (title-inferred): different function.
10. **Rank** within bucket: source `recommendation` first, then overlap months, then recency of overlap end. Report the actual total from summed `creditCost`.

Never fabricate people, signals or fields; reporting lines are inferred from titles only — label them "inferred". Stamp every claim with `meta.updatedAt`.

## Output Format

| Bucket | Name | Title During Overlap | Company | Overlap (YYYY-MM → YYYY-MM) | Months | Source | Profile URL | Updated |
|---|---|---|---|---|---|---|---|---|

Not verified: named recommenders without a URL, and pool members with no overlap (count only).

JSON:
```json
{"candidate":{"fullName":"","url":""},"employers":[{"name":"","url":"","headcount_near_overlap":{"value":0,"date":"YYYY-MM-DD"},"companySizeRange":[0,0]}],"references":[{"bucket":"senior|same-level|junior|cross-functional","source":"recommendation|user-supplied|relatedProfiles","fullName":"","url":"","company":{"name":"","url":""},"title":"","seniority":"","jobFunction":"","overlap_start":"YYYY-MM","overlap_end":"YYYY-MM","overlap_months":0,"precision":"month|approx (year-only)","flags":["large employer"],"basis":"inferred_from_titles","updatedAt":""}],"not_on_v3":["employee list","person search"],"credits":{"estimate":13,"worst_case":130,"actual":0}}
```

## Error Handling

- **400**: bad parameter (e.g. URL format) — fix the input and retry once.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, report what finished and the credits used so far.
- **404**: profile or company not found (free) — skip it and note it.
- **409**: fresh copy unavailable; the error gives `cachedProfileAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least that age and label the data with its age (free).
- **429**: back off 2s/4s/8s; continue in smaller batches.
- **5xx**: retry once after 10s; else return partial output labelled partial.
- **No `valid` email on the `Name @ domain` path**: ask for the profile URL; do not look up `catchall` candidates.
- **Empty pool** (no recommenders with URLs, no related profiles, no `colleague_urls`): say so, explain employee search is not on v3 yet, and ask for colleague profile URLs. Spend nothing further.
- **No overlaps**: report "no overlapping colleagues among the N profiles checked" — do not invent references; suggest the user supply more colleague URLs.
