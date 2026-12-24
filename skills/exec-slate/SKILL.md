---
name: exec-slate
description: Rank executive candidates (your profile URLs or CSV export, or people found by search) and check each candidate's prior operating scale against company headcount history during their tenure. Use when asked to "rank exec candidates", "verify a VP/C-level slate", or "who has scaled a team from X to Y".
---

# Exec Slate

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Produce a ranked leadership slate where each candidate's claimed scale is checked against the company's `employeeCountOverTime` points nearest their start and end dates. The user supplies the candidate list (profile URLs, or a CSV/ATS export with profile URLs), or the skill finds candidates with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `leadership_brief` | Yes | — | Title (e.g. VP Engineering), stage, scope |
| `candidates` | No | — | Profile URLs or usernames, or a CSV/ATS export with a profile URL column. When left out, the skill searches from the brief (see [Finding people](#finding-people)) |
| `country` / `city` | No | none | Checked against `location.country` / `location.city`; mismatches are flagged, not dropped |
| `industry_hint` | No | none | Compared with `industries[]` of past companies for funding/stage relevance |
| `slate_size` | No | `8` | Max candidates profiled; extra rows in the list are skipped unless the user raises it |
| `verify_roles_per_candidate` | No | `2` | Most recent operating exec roles (current or past) to verify; see step 5 |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds executive candidates when none are supplied (teasers only) |
| `enrichlayer_people_profile_enrich` | 1 base, no sections | Career history (`experience[]`), location, `relatedProfiles[]` |
| `enrichlayer_company_search` | 0 | Resolve a past employer by name when `experience[].company.url` is missing |
| `enrichlayer_company_logo_search` | 0 | Resolve a past employer by domain (`experience[].company.websiteUrl`) |
| `enrichlayer_company_enrich` | 1 base, +1 `funding` when it returns data | Headcount history (`companySize.employeeCountOverTime`), `headcountGrowthMetrics`, funding stage |
| `enrichlayer_results_more` | same as the lookup that produced the cursor | Only if `experience`, `employeeCountOverTime` or `funding.rounds` is left out of `data` and named in `more` |

Every profile call adds +9 when it has to be fetched live (not looked up in the last 30 days). Errors and 404s are free. `enrichlayer_credits_check` reads the remaining balance for free.

Estimate (defaults, `slate_size=8`, 2 roles each, stored copies): profiles 8 × 1 = 8 + up to 16 unique companies × 2 (base + `funding`) = 32 → **~40 credits**, less after deduping shared employers. Paging: +1 per `enrichlayer_results_more` page; allow 1–2 pages per senior profile (long `experience[]`) and 1–3 pages per large company (about 640 `employeeCountOverTime` points per page; pages are sequential, so a current stage-relevant role needs every page) → quote a range, e.g. **~40–80 credits**. Worst case if all 24 profiles are fetched live: +24 × 9 = 216 on top. Quote the estimate and wait for confirmation before running (> 20 credits or > 5 paid calls).

Guards: prefer `experience[].company.url` over name resolution; dedupe companies across candidates so each is profiled once; do not lower `maxAgeSeconds` unless the user asks for fresh data; stop paging a series as soon as both wanted points are covered, or page 1 shows the series starts after the role ended (role → `unverified`); page `employeeCountOverTime` only for stage-relevant roles (step 8); if the series is left out of `data` and the role ended before 2013, do not page: mark it `unverified (role predates headcount coverage; series not paged)`; never call the same cursor twice.

## Workflow

1. Parse the brief into target title keywords (e.g. VP / Vice President / Head + Engineering, or CTO), target stage and industry.
2. Read the `candidates` list. Normalize profile URLs, drop duplicates, cap at `slate_size`. If the user has no list, find candidates from the brief (see [Finding people](#finding-people)). Do not guess profile URLs from names.
3. Quote the estimate (stored copy and live-fetch worst case); wait for confirmation. After the person profiles (step 5), and before any company call, list every selected role that ended before 2013 and tell the user it is unlikely to be verifiable: headcount series observed so far rarely reach back before about 2013 (a pattern, not a guarantee).
4. For each candidate: `enrichlayer_people_profile_enrich(profile="<url>")`. No contact or insight sections are needed.
5. Select the `verify_roles_per_candidate` most recent **operating executive** roles from `experience[]`, current or past, ordered by `startDate` descending (roles without a `startDate` are skipped). Operating = `title` contains Chief/C?O/President/EVP/SVP/VP/Head/Director/GM, or Founder with an executive title (e.g. Co-founder & CEO). Exclude titles that are only Board Member, Chair, Advisor, Investor, LP, Partner at an investment firm, Trustee or volunteer, and list them under **Skipped roles** with the reason. A Founder/Co-Founder title whose only other components are Board, Chair, Advisor or Investor (e.g. "Co-Founder, Board Member") is excluded as "founder without operating title"; Executive/Entrepreneur in Residence is excluded as advisory. Apply the same filter to every candidate. If `experience` is named in `more`, page it with `enrichlayer_results_more` until the N roles are found. No `endDate` = current role, end = today. An `endDate` in the future: clamp to today and label it `"approx"`. `YYYY-MM` dates are treated as the 1st of the month, no approx label. Year-only dates (`2021`) are approximate: show them as given and label `"approx (year-only)"`.
6. Resolve company: use `experience[].company.url`. If missing, `enrichlayer_company_logo_search(q=<company.websiteUrl domain>)` and keep the match whose `domain.resolved` equals the domain; else `enrichlayer_company_search(q=<company.name>)` and pick by domain, location and size. Several plausible matches or none → record `unresolved`; do not retry with guessed names.
7. `enrichlayer_company_enrich(url="<company url>", funding="include")` once per unique company. Same-name companies with a different URL are a different company.
8. Funding and stage relevance, decided from the `funding` in the first company response, before any headcount paging: `funding.rounds[]` with `announcedDate` inside the tenure (`fundingType`, `moneyRaisedUsd`). `funding.summary.lastRoundType` describes the company today: show it separately as context, never in the in-tenure list. Missing `funding` = "not on file", not "unfunded".
   **Stage-relevant** (Y/N): only when at least one in-tenure round is of the brief's stage ± one step (Seed → Series A → B → C → D+). Post-IPO, private-placement, debt and "Other" round types never count, and `lastRoundType` never makes a role stage-relevant.
9. Headcount: for a non-stage-relevant role, use the series only if it is fully in `data`; otherwise show "not paged (not stage-relevant)" and offer the paging cost as an opt-in. From `companySize.employeeCountOverTime[]`, take the point nearest the role's start and the point nearest its end (clamped). Show each point's own `date`; never interpolate. If the nearest point is more than 6 months from the wanted date, or the series is empty, mark that role `unverified`. Outliers: if the nearest point differs by more than 50% from both neighbours, use the next-nearest point within 6 months and say so in a note; never silently drop points. Headcount at an arbitrary past date beyond this series is not available on v3. Growth % = (end − start) / max(start, 1) × 100. `headcountGrowthMetrics` (`annualGrowthRate`, `trend`) describes the company now, not the tenure: show it as context only.
10. **Score (0–100), per role**; the candidate score is their highest-scoring role, named in the table. Use only these values:
    - Title match 25: exact target title or function = 25; adjacent executive in the same function (SVP/Head of Engineering, CTO vs VP Engineering) = 15; executive in another function (CEO, COO, EVP, President) = 5; non-executive = 0.
    - Verified growth 35 (stage-relevant roles only): ≥200% → 35, 100–199% → 25, 25–99% → 15, <25% → 5, unverified → 0.
    - Peak scale 15 (stage-relevant roles only; needs an end point within 6 months, even if the start point is missing): company-wide `employeeCountOverTime` value nearest role end, not team size; ≥500 → 15, 100–499 → 10, else 5.
    - Funding relevance 15: in-tenure round matching the brief's stage ± one step.
    - Tenure ≥ 24 months 10.
    A non-stage-relevant role (e.g. a long tenure at a large public company) shows its growth as context and scores 0 for growth and scale. Ties break on verified growth % of stage-relevant roles only (context-only growth never breaks ties), then funding relevance, then tenure.
11. Rank. If no candidate has a verified, stage-relevant role, lead with "No candidate's scale claim could be verified at the requested stage" and do not rank: order rows verified first, then alphabetically by candidate; replace Rank with `—`, label the score column "Partial score (not a ranking)", set JSON `rank` to `null`, and never write "ranks above" or apply tie-breaks between candidates. Flag any title/claim not backed by data as `unverified`. Report the actual credit total from the summed `creditCost` next to the estimate.

Optional: each profile's `relatedProfiles[]` (already in the response, no extra cost) may be listed as "suggested profiles to consider". They are not on the slate and are not ranked unless the user adds them and approves the extra profile calls.

Never fabricate signals or fields; stamp every claim with the profile's `meta.updatedAt` and the headcount point dates used.

### Finding people

Use this when the user has no candidate list. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"location": {"countryCode": ["DE"]}, "currentRole": {"title": "(cfo OR (chief financial officer))"}}, pageSize=25)`: use the brief's titles, places and past companies.
   Optional filters from the brief: `currentRole.company.employeeCount` (`min`, `max`), `currentRole.company.industry`, `pastRole.title`, `pastRole.company`. The search does not check a candidate's scaling history; steps 5–10 do. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Rank | Candidate | Current Role | Role Checked | Status | Tenure | Headcount Start → End (point dates) | Growth % | Stage-relevant | Funding Context (in tenure; last round) | Score | Updated |
|---|---|---|---|---|---|---|---|---|---|---|---|

One row per checked role: the scored role first, marked `★`, then the candidate's other checked roles. Funding cell: only in-tenure rounds of the brief's stage ± one step, plus "+N other in-tenure rounds (see JSON)" where N matches the JSON count; then the last round type. Status = `verified`, `unverified (<reason>)` or `unresolved`. Optional one line per candidate: `Score: title 15 + growth 25 + scale 10 + funding 15 + tenure 10 = 75 (<role>)`.

JSON:
```json
{"rank":1,"fullName":"","profile_url":"","jobTitle":"","score":0,"scored_role":"","roles_checked":[{"company":"","company_url":"","company_updatedAt":"YYYY-MM-DDTHH:MM:SSZ","title":"","startDate":"YYYY|YYYY-MM|YYYY-MM-DD","endDate":"YYYY|YYYY-MM|YYYY-MM-DD|null","headcount_start":{"date":"YYYY-MM-DD","value":0},"headcount_end":{"date":"YYYY-MM-DD","value":0},"growth_pct":0,"stage_relevant":true,"funding_rounds_in_tenure":[{"fundingType":"","moneyRaisedUsd":0,"announcedDate":""}],"last_round_type":"","score_breakdown":{"title":0,"growth":0,"scale":0,"funding":0,"tenure":0,"total":0},"status":"verified|unverified|unresolved","status_reason":""}],"skipped_roles":[{"company":"","title":"","reason":""}],"updatedAt":"YYYY-MM-DDTHH:MM:SSZ"}
```

Footer: candidates supplied / profiled / skipped; skipped roles grouped by reason with counts, naming only borderline exclusions (founder titles, Executive in Residence, operating roles beyond the N limit); outlier points replaced; estimate vs actual credits (summed `creditCost`, `enrichlayer_results_more` pages counted), and the note "Slate built from <the supplied list | N people picked from a people search>."

## Error Handling

- **400**: bad parameter (e.g. malformed profile URL) — fix the input or skip that row; not charged.
- **401**: bad API key — stop, ask the user to reconnect.
- **403**: out of credits or no access — stop, return the partial slate labelled partial with the actual credits spent.
- **404**: profile/company missing (free) — mark the candidate skipped or the role `unverified`, continue.
- **409**: fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age; not charged.
- **429**: exponential back-off (2s/4s/8s), smaller batches.
- **5xx**: retry once after 10s, else return the partial slate labelled partial.
- **Unresolved company**: record `unresolved`; do not retry with guessed names.
- **No candidate list**: find candidates with a people search (see [Finding people](#finding-people)); do not invent candidates.
