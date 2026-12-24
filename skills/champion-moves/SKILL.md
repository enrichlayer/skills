---
name: champion-moves
description: Check people from a customer account (a CRM export, profile URLs, or past employees found by search) for who left the customer and where they went, score each new employer against your ICP and funding profile, and suggest warm re-engagement angles. Use for "where did our customer's alumni go" or "which of our Acme contacts moved to companies that fit our ICP". For tracking named champions across many accounts, use contact-job-changes.
---

# Champion Moves

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

The user supplies the people (profile URLs, emails, or a CRM/CSV export of contacts at the customer account), or the skill finds past employees with `enrichlayer_people_search` (see [Finding people](#finding-people)). It confirms who left the customer, finds where they went, scores the new employer, and drafts warm angles. To monitor named champions across many accounts, use `contact-job-changes`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Customer company profile URL, or domain/name to resolve (free). |
| `people` | No | — | Profile URLs or work emails of people known to have worked at the customer (CRM contacts, past users, CSV export). When left out, the skill searches for past employees (see [Finding people](#finding-people)). |
| `lookback_months` | No | `12` | Keep leavers whose `experience[].endDate` at the customer falls within this many months of the run date. |
| `role_filter` | No | — | Title keywords, e.g. `VP, Director, Head` + `Sales, Revenue`. Applied locally to the customer `experience[].title`; no extra calls. |
| `icp` | No | — | Target industries, employee range, countries, minimum funding. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds past employees of the customer when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Resolve the customer from a domain; keep the match whose `domain.resolved` equals the domain. |
| `enrichlayer_company_search` | 0 | Resolve the customer from a name; say when several match. |
| `enrichlayer_people_profile_enrich` | 1 (no sections); 404 free; +9 if fetched live | Each supplied or picked person: `experience[]` at the customer and the current role. |
| `enrichlayer_company_enrich` | 1 + 1 when `funding` returns data; 404 free; +9 if fetched live | Each unique destination company: industry, size, HQ, funding. |
| `enrichlayer_results_more` | Same as the lookup that produced the cursor | Only when `experience[]` or `funding.rounds[]` is left out of `data` and the step needs it. |

Long work histories are left out of `data`: add 1 credit per `enrichlayer_results_more` page (plan +1–2 per senior or executive profile; pages after a live lookup cost the live price).

Budget example (stored copies): 20 supplied people × 1 = 20 + 6 `enrichlayer_results_more` pages (4 executive profiles) = 6 + 7 unique destinations × 2 (base + `funding`) = 14 → **~40 credits**. Worst case, every profile and page fetched live: +9 × 33 = 297 → **~337 credits**. A person not found (404) costs 0, and name/domain resolution is free.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (stored copy and live worst case) and wait for confirmation before more than five paid calls or above 20 credits.
- Use the default `maxAgeSeconds` (30 days). Lower it only if the user asks for fresh data; each live fetch adds +9 and can take minutes.
- Profile destinations only for people who pass the leaver filter. Deduplicate destination company URLs before profiling.
- Do not request `workEmail`, `personalEmail`, `phoneNumber` or `careerInsight`; the output does not use them.
- Sum `creditCost` from every answer and report the actual total next to the estimate.

## Workflow

1. **Inputs check.** If the user gives only a company and no people, resolve the customer (step 2), then find past employees (see [Finding people](#finding-people)), and offer to use a CRM/CSV export of real contacts instead. Do not guess names, and do not use `relatedProfiles[]` or `similarNames[]` as alumni.
2. **Resolve the customer (free).** If no URL: `enrichlayer_company_logo_search(q="acme.example")` and keep the match whose `domain.resolved` equals the domain, or `enrichlayer_company_search(q="Acme")`. Use its `linkedinUrl` as the customer URL. If several match, ask.
3. **Estimate and confirm.** Count people, expected `enrichlayer_results_more` pages (+1–2 per senior or executive profile) and an upper bound of destinations (one per person). Quote stored-copy and live worst-case totals; wait for confirmation.
4. **Check each person.** `enrichlayer_people_profile_enrich(profile="https://www.linkedin.com/in/example-cfo", maxAgeSeconds=2592000)`. For an email in the list: `enrichlayer_people_profile_enrich(email="jane@acme.example", maxAgeSeconds=2592000)`. If `experience[]` is in `more`, page it with `enrichlayer_results_more` only until a customer entry is found and no further page is needed to confirm that no customer entry is ongoing; then stop.
   - **Customer entries:** `experience[]` entries whose normalized `company.url` equals the customer URL (strip trailing slash and `www.`). Same-name companies are a different company. None → list under "No customer entry", no further calls.
   - **Leaver filter:** a person is a leaver only if no customer entry is ongoing (every one has an `endDate`). Any ongoing customer entry → "Still at customer", no further calls.
   - `meta.experienceRestrictedOn` set → work history hidden; mark `HISTORY_HIDDEN`, no further calls.
   - **Several customer entries:** use the one with the latest `endDate` for recency, the role filter and `former_title`; set `customer_first_startDate` to the earliest `startDate` across customer entries (tenure for the angle). Show earlier titles as "earlier: …" in the Former role cell.
   - **Recency:** keep leavers whose `endDate` falls within `lookback_months` of the run date; others go under "Left outside window" with their `endDate`. Show `endDate` as given; a year-only `endDate` is approximate: keep it if that year overlaps the window and label it `approx (year-only)`. Sort leavers by `endDate`, newest first.
   - **Role filter:** if `role_filter` is set, match it against that entry's `title` locally; non-matches go under "Role filtered out".
   - **Destination:** ongoing `experience[]` entries (no `endDate`) at a different `company.url`. Pick the one with the earliest `startDate` on or after the customer `endDate` → `move_type: NEW_MOVE`. If every ongoing entry started before the customer `endDate` → `move_type: CONCURRENT_ROLE` ("not a new move"): score it but list it under "Pre-existing roles" and write no new-role angle. When several qualify equally, take the one whose `title` equals `jobTitle` and whose company is first in `currentCompanies[]`; list the rest as "other current roles" without profiling them. None → "No current role on file", skip.
5. **Destination fit.** For each unique destination URL: `enrichlayer_company_enrich(url=<destination>, funding="include", maxAgeSeconds=2592000)`. Score 0–100:
   - Industry (`industries[]`, `primary: true` first) in ICP: 30
   - `companySize.range` overlaps ICP employee range: 25
   - HQ country (`location.country`, `type: "hq"`) in ICP: 15
   - Funding: if `companyType` is `PUBLIC_COMPANY` → 0, shown "n/a (public company)". Otherwise `funding.summary.lastRoundDate` within 24 months of run date = 20; any `funding.rounds[]` on file = 10; no funding section returned = "not on file", 0. Always print `lastRoundType` and `lastRoundDate` next to the points.
   - Person `experience[].seniority` / `isDecisionMaker` at the destination: Director+ or decision maker = 10, Manager = 5
   Tier: A ≥ 75, B 50–74, C < 50. A missing field scores 0 and is shown as "not on file".
   **Gates:** if the ICP has an employee range and `companySize.range` does not overlap it, cap the tier at C and show "Out of ICP (size)". Same for HQ country when the user states it as a requirement ("Out of ICP (country)"). Add each gate to the row's `flags[]`.
6. **Angles.** For A/B `NEW_MOVE` rows, write 1–2 sentences grounded only in returned data: tenure at the customer (`customer_first_startDate`–`endDate`), new role and its `startDate`, the destination's latest round (`funding.summary.lastRoundType`, `lastRoundDate`). No invented outcomes or quotes; never quote `about`.
7. **Report.** Stamp each row with `meta.updatedAt` of the person profile. Report the actual credit total from summed `creditCost` next to the estimate.

### Finding people

Use this when the user gives a customer but no people. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"pastRole": {"company": {"profileUrl": ["<customer profile URL>"]}}}, pageSize=25)`.
   Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. Add `pastRole.title` when the user names a function. Set `exclude={"currentRole": {"company": {"profileUrl": ["<customer profile URL>"]}}}` to leave out people still there. The search cannot filter by leaving date: check it on the profile. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Champion moves — Acme alumni (run 2026-12-17; 20 people supplied, lookback 12 months)
**8 left in window; 3 destinations fit the ICP (A/B).**
| Person | Former role | New company | New role | Since | Fit (breakdown) | Tier | Angle | Data as of |
|---|---|---|---|---|---|---|---|---|
| Jane Doe | Director RevOps (2023-01 – 2026-05; earlier: RevOps Manager) | Sample Ltd | VP Operations | 2026-08 | 85 (ind 30 · size 25 · country 15 · funding 20: Series B 2026-06 · seniority 10) | A | Ran our rollout at Acme from 2021-03; Sample Ltd raised a Series B in 2026-06. | 2026-12-02 |

Pre-existing roles (CONCURRENT_ROLE, not a new move): same columns, no angle.
Still at customer: 6 · Left outside window: 2 · Role filtered out: 1 · No customer entry: 1 · History hidden: 1 · Not found (404): 1 · No current role on file: 0
People covered: <the list you supplied | N picked from a people search>. This is not everyone who left.
Credits: estimate 40 (stored copies; up to 337 if everything is fetched live) · actual 38
```

```json
{
  "mode": "alumni",
  "source_company": "https://www.linkedin.com/company/acme-example",
  "run_date": "2026-12-17",
  "people_supplied": 20,
  "lookback_months": 12,
  "role_filter": null,
  "moves": [{"profile_url": "https://www.linkedin.com/in/example-cfo", "fullName": "Jane Doe",
    "former_title": "Director RevOps", "former_startDate": "2023-01", "former_endDate": "2026-05",
    "customer_first_startDate": "2021-03", "earlier_customer_titles": ["RevOps Manager"],
    "move_type": "NEW_MOVE", "new_company_url": "https://www.linkedin.com/company/sample-ltd", "new_title": "VP Operations", "new_startDate": "2026-08",
    "other_current_roles": [],
    "fit_score": 85, "tier": "A", "fit_breakdown": {"industry": 30, "size": 25, "country": 15, "funding": 20, "seniority": 10},
    "lastRoundType": "Series B", "lastRoundDate": "2026-06", "flags": [],
    "angle": "...", "updatedAt": "2026-12-02T08:14:00Z"}],
  "still_at_customer": [],
  "left_outside_window": [{"profile_url": "...", "endDate": "2024-11"}],
  "role_filtered_out": [],
  "no_customer_entry": [],
  "no_current_role": [],
  "history_hidden": [],
  "not_found": [],
  "not_available_on_v3": [],
  "credits_estimate": 40,
  "credits_worst_case": 337,
  "credits_used": 38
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
| No people supplied | Find past employees with a people search (see [Finding people](#finding-people)). Make no paid calls before the user picks people. |
| Supplied person has no `experience[]` entry at the customer URL | List under "No customer entry"; no further calls. |
| No leavers in window | Say so; suggest a longer `lookback_months` or a wider `role_filter`. |
