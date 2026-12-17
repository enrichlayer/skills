---
name: champion-moves
description: Check a user-supplied list of people from a customer account (CRM export or profile URLs) for who left the customer and where they went, score each new employer against your ICP and funding profile, and suggest warm re-engagement angles. Alumni discovery (listing a company's past employees) is not available on v3 yet, so the list must come from the user. Use for "where did our customer's alumni go" or "which of our Acme contacts moved to companies that fit our ICP". For tracking named champions across many accounts, use contact-job-changes.
---

# Champion Moves

Reduced scope on v3: v3 has no employee list or person search, so this skill cannot find a customer's alumni on its own. The user supplies the people (profile URLs, emails, or a CRM/CSV export of contacts at the customer account); the skill confirms who left the customer, finds where they went, scores the new employer, and drafts warm angles. To monitor named champions across many accounts, use `contact-job-changes`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Customer company profile URL, or domain/name to resolve (free). |
| `people` | Yes | — | Profile URLs or work emails of people known to have worked at the customer (CRM contacts, past users, CSV export). Not available on v3 to discover these automatically. |
| `lookback_months` | No | `12` | Keep leavers whose `experience[].endDate` at the customer falls within this many months of the run date. |
| `role_filter` | No | — | Title keywords, e.g. `VP, Director, Head` + `Sales, Revenue`. Applied locally to the customer `experience[].title`; no extra calls. |
| `icp` | No | — | Target industries, employee range, countries, minimum funding. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_company_logos` | 0 | Resolve the customer from a domain; keep the match whose `domain.resolved` equals the domain. |
| `search_companies` | 0 | Resolve the customer from a name; say when several match. |
| `get_person_profile` | 1 (no sections); 404 free; +9 if fetched live | Each supplied person: `experience[]` at the customer and the current role. |
| `get_company_profile` | 1 + 1 when `funding` returns data; 404 free; +9 if fetched live | Each unique destination company: industry, size, HQ, funding. |
| `get_more` | Same as the lookup that produced the cursor | Only when `experience[]` or `funding.rounds[]` is left out of `data` and the score needs it. |

Budget example (stored copies): 20 supplied people × 1 = 20 + 7 unique destinations × 2 (base + `funding`) = 14 → **~34 credits**. Worst case, every profile fetched live: +9 × 27 = 243 → **~277 credits**. A person not found (404) costs 0, and name/domain resolution is free.

Guardrails:
- No credit-balance tool exists. Quote the estimate (stored copy and live worst case) and wait for confirmation before more than five paid calls or above 20 credits.
- Use the default `maxAgeSeconds` (30 days). Lower it only if the user asks for fresh data; each live fetch adds +9 and can take minutes.
- Profile destinations only for people who pass the leaver filter. Deduplicate destination company URLs before profiling.
- Do not request `workEmail`, `personalEmail`, `phoneNumber` or `careerInsight`; the output does not use them.
- Sum `creditCost` from every answer and report the actual total next to the estimate.

## Workflow

1. **Inputs check.** If the user gives only a company and no people, say plainly: "Listing a company's past employees is not available on v3 yet." Ask for a list of profile URLs or a CRM/CSV export of contacts at the customer. Do not guess names, do not use `relatedProfiles[]` or `similarNames[]` as alumni, and do not make extra paid calls to find people.
2. **Resolve the customer (free).** If no URL: `search_company_logos(q="acme.example")` and keep the match whose `domain.resolved` equals the domain, or `search_companies(q="Acme")`. Use its `linkedinUrl` as the customer URL. If several match, ask.
3. **Estimate and confirm.** Count people and an upper bound of destinations (one per person). Quote stored-copy and live worst-case totals; wait for confirmation.
4. **Check each person.** `get_person_profile(profile="https://www.linkedin.com/in/example-cfo", maxAgeSeconds=2592000)`. For an email in the list: `get_person_profile(email="jane@acme.example", maxAgeSeconds=2592000)`.
   - **Leaver filter:** keep the person only if an `experience[]` entry has a normalized `company.url` equal to the customer URL (strip trailing slash and `www.`) and has an `endDate`. Same-name companies are a different company.
   - Still at the customer (entry with no `endDate`) → list under "Still at customer", no further calls.
   - `meta.experienceRestrictedOn` set → work history hidden; mark `HISTORY_HIDDEN`, no further calls.
   - **Recency:** keep leavers whose `endDate` falls within `lookback_months` of the run date. Show `endDate` as given; a year-only `endDate` is approximate: keep it if that year overlaps the window and label it `approx (year-only)`. Sort leavers by `endDate`, newest first.
   - **Role filter:** if `role_filter` is set, match it against the customer entry's `title` locally.
   - **Destination:** an `experience[]` entry with no `endDate` at a different `company.url`. None → "no current role on file", skip.
5. **Destination fit.** For each unique destination URL: `get_company_profile(url=<destination>, funding="include", maxAgeSeconds=2592000)`. Score 0–100:
   - Industry (`industries[]`, `primary: true` first) in ICP: 30
   - `companySize.range` overlaps ICP employee range: 25
   - HQ country (`location.country`, `type: "hq"`) in ICP: 15
   - Funding: `funding.summary.lastRoundDate` within 24 months of run date = 20; any `funding.rounds[]` on file = 10; no funding section returned = "not on file", 0
   - Person `experience[].seniority` / `isDecisionMaker` at the destination: Director+ or decision maker = 10, Manager = 5
   Tier: A ≥ 75, B 50–74, C < 50. A missing field scores 0 and is shown as "not on file".
6. **Angles.** For A/B tiers, write 1–2 sentences grounded only in returned data: years at the customer (`startDate`–`endDate`), new role and its `startDate`, the destination's latest round (`funding.summary.lastRoundType`, `lastRoundDate`). No invented outcomes or quotes; never quote `about`.
7. **Report.** Stamp each row with `meta.updatedAt` of the person profile. Report the actual credit total from summed `creditCost` next to the estimate.

## Output Format

```markdown
## Champion moves — Acme alumni (run 2026-12-17; 20 people supplied, 8 left within 12 months)
| Person | Former role | New company | New role | Since | Fit | Tier | Angle | Data as of |
|---|---|---|---|---|---|---|---|---|
| Jane Doe | Director RevOps (2021-03 – 2026-05) | Sample Ltd | VP Operations | 2026-08 | 85 | A | Ran our rollout at Acme for five years; Sample Ltd raised a Series B in 2026-06. | 2026-12-02 |

Still at customer: 9 · History hidden: 1 · Not found (404): 1 · No current role on file: 1
Not available on v3 yet: alumni discovery. This run covers only the people you supplied.
Credits: estimate 34 (stored copies; up to 277 if every profile is fetched live) · actual 31
```

```json
{
  "mode": "alumni",
  "source_company": "https://www.linkedin.com/company/acme-example",
  "run_date": "2026-12-17",
  "people_supplied": 20,
  "moves": [{"profile_url": "https://www.linkedin.com/in/example-cfo", "fullName": "Jane Doe",
    "former_title": "Director RevOps", "former_startDate": "2021-03", "former_endDate": "2026-05",
    "new_company_url": "https://www.linkedin.com/company/sample-ltd", "new_title": "VP Operations", "new_startDate": "2026-08",
    "fit_score": 85, "tier": "A", "fit_breakdown": {"industry": 30, "size": 25, "country": 15, "funding": 20, "seniority": 10},
    "angle": "...", "updatedAt": "2026-12-02T08:14:00Z"}],
  "still_at_customer": [],
  "history_hidden": [],
  "not_found": [],
  "not_available_on_v3": ["alumni discovery (employee list / person search)"],
  "credits_estimate": 34,
  "credits_worst_case": 277,
  "credits_used": 31
}
```

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL) — fix the input or skip that row; not charged. |
| 401 | Invalid or missing API key — stop. |
| 403 | Out of credits or no access — stop, return the partial table and the credits used so far. |
| 404 | Person or company not found — mark `NOT_FOUND`, continue; free. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds` and label the row with its age; not charged. |
| 429 | Back off and retry up to 3 times. |
| 5xx | Retry once; else mark `retry_later` and continue. |
| No people supplied | Say alumni discovery is not available on v3 yet; ask for profile URLs or a CRM/CSV export. Make no paid calls. |
| No leavers in window | Say so; suggest a longer `lookback_months` or a wider `role_filter`. |
