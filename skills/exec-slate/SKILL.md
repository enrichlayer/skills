---
name: exec-slate
description: Rank a user-supplied list of executive candidates (profile URLs or a CSV export) and check each candidate's prior operating scale against company headcount history during their tenure. Use when asked to "rank exec candidates", "verify a VP/C-level slate", or "who has scaled a team from X to Y". Candidate discovery by search is not available on v3 yet.
---

# Exec Slate

Produce a ranked leadership slate where each candidate's claimed scale is checked against the company's `employeeCountOverTime` points nearest their start and end dates. Reduced scope on v3: there is no person search, so the skill does not find candidates. The user supplies the candidate list (profile URLs, or a CSV/ATS export with profile URLs); the skill verifies and ranks it.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `leadership_brief` | Yes | — | Title (e.g. VP Engineering), stage, scope |
| `candidates` | Yes | — | Profile URLs or usernames, or a CSV/ATS export with a profile URL column. Person search is not available on v3 yet, so the skill cannot source candidates itself |
| `country` / `city` | No | none | Checked against `location.country` / `location.city`; mismatches are flagged, not dropped |
| `industry_hint` | No | none | Compared with `industries[]` of past companies for funding/stage relevance |
| `slate_size` | No | `8` | Max candidates profiled; extra rows in the list are skipped unless the user raises it |
| `verify_roles_per_candidate` | No | `2` | Most recent past exec roles to verify |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `get_person_profile` | 1 base, no sections | Career history (`experience[]`), location, `relatedProfiles[]` |
| `search_companies` | 0 | Resolve a past employer by name when `experience[].company.url` is missing |
| `search_company_logos` | 0 | Resolve a past employer by domain (`experience[].company.websiteUrl`) |
| `get_company_profile` | 1 base, +1 `funding` when it returns data | Headcount history (`companySize.employeeCountOverTime`), `headcountGrowthMetrics`, funding stage |
| `get_more` | same as the lookup that produced the cursor | Only if `employeeCountOverTime` or `funding.rounds` is left out of `data` and named in `more` |

Every profile call adds +9 when it has to be fetched live (not looked up in the last 30 days). Errors and 404s are free. There is no credit-balance tool.

Estimate (defaults, `slate_size=8`, 2 roles each, stored copies): profiles 8 × 1 = 8 + up to 16 unique companies × 2 (base + `funding`) = 32 → **~40 credits**, less after deduping shared employers. Worst case if all 24 profiles are fetched live: +24 × 9 = 216 → **256 credits**. Quote the estimate and wait for confirmation before running (> 20 credits or > 5 paid calls).

Guards: prefer `experience[].company.url` over name resolution; dedupe companies across candidates so each is profiled once; do not lower `maxAgeSeconds` unless the user asks for fresh data.

## Workflow

1. Parse the brief into target title keywords (e.g. VP / Vice President / Head + Engineering, or CTO), target stage and industry.
2. Read the `candidates` list. Normalize profile URLs, drop duplicates, cap at `slate_size`. If the user has no list, say plainly: "Candidate search is not available on v3 yet; send profile URLs or a CSV/ATS export and I will verify and rank them." Do not guess profile URLs from names.
3. Quote the estimate (stored copy and live-fetch worst case); wait for confirmation.
4. For each candidate: `get_person_profile(profile="<url>")`. No contact or insight sections are needed.
5. Select up to `verify_roles_per_candidate` past leadership roles from `experience[]` (`title` contains Head/Director/VP/Chief/C?O, or `seniority` / `isDecisionMaker` indicate an executive role) with a known `startDate`. No `endDate` = current role, end = today. An `endDate` in the future: clamp to today and label it `"approx"`. Year-only dates (`2021`) are approximate: show them as given and label `"approx (year-only)"`.
6. Resolve company: use `experience[].company.url`. If missing, `search_company_logos(q=<company.websiteUrl domain>)` and keep the match whose `domain.resolved` equals the domain; else `search_companies(q=<company.name>)` and pick by domain, location and size. Several plausible matches or none → record `unresolved`; do not retry with guessed names.
7. `get_company_profile(url="<company url>", funding="include")` once per unique company. Same-name companies with a different URL are a different company.
8. Headcount: from `companySize.employeeCountOverTime[]`, take the point nearest the role's start and the point nearest its end (clamped). Show each point's own `date`; never interpolate. If the nearest point is more than 6 months from the wanted date, or the series is empty, mark that role `unverified`. Headcount at an arbitrary past date beyond this series is not available on v3. Growth % = (end − start) / max(start, 1) × 100. `headcountGrowthMetrics` (`annualGrowthRate`, `trend`) describes the company now, not the tenure: show it as context only.
9. Funding context: `funding.rounds[]` with `announcedDate` inside the tenure (`fundingType`, `moneyRaisedUsd`), and `funding.summary.lastRoundType`. Missing `funding` = "not on file", not "unfunded".
10. **Score (0–100)**: title match 25; verified growth during tenure 35 (≥200% → 35, 100–199% → 25, 25–99% → 15, <25% → 5, unverified → 0); peak company scale, the company-wide `employeeCountOverTime` value nearest the end of the role, not the candidate's own team size (≥500 → 15, 100–499 → 10, else 5); funding stage relevance 15 (rounds during tenure matching the brief's stage); tenure ≥ 24 months 10.
11. Rank; flag any title/claim not backed by data as `unverified`. Report the actual credit total from the summed `creditCost` next to the estimate.

Optional: each profile's `relatedProfiles[]` (already in the response, no extra cost) may be listed as "suggested profiles to consider". They are not on the slate and are not ranked unless the user adds them and approves the extra profile calls.

Never fabricate signals or fields; stamp every claim with the profile's `meta.updatedAt` and the headcount point dates used.

## Output Format

| Rank | Candidate | Current Role | Verified Role | Tenure | Headcount Start → End (point dates) | Growth % | Funding Context | Score | Updated |
|---|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"rank":1,"fullName":"","profile_url":"","jobTitle":"","score":0,"verified_roles":[{"company":"","company_url":"","title":"","startDate":"YYYY|YYYY-MM|YYYY-MM-DD","endDate":"YYYY|YYYY-MM|YYYY-MM-DD|null","headcount_start":{"date":"YYYY-MM-DD","value":0},"headcount_end":{"date":"YYYY-MM-DD","value":0},"growth_pct":0,"funding_rounds_in_tenure":[{"fundingType":"","moneyRaisedUsd":0,"announcedDate":""}],"status":"verified|unverified|unresolved"}],"updatedAt":"YYYY-MM-DDTHH:MM:SSZ"}
```

Footer: candidates supplied / profiled / skipped, estimate vs actual credits (summed `creditCost`), and the note "Candidate sourcing not available on v3 yet; slate built from the supplied list."

## Error Handling

- **400**: bad parameter (e.g. malformed profile URL) — fix the input or skip that row; not charged.
- **401**: bad API key — stop, ask the user to reconnect.
- **403**: out of credits or no access — stop, return the partial slate labelled partial with the actual credits spent.
- **404**: profile/company missing (free) — mark the candidate skipped or the role `unverified`, continue.
- **409**: fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the data with its age; not charged.
- **429**: exponential back-off (2s/4s/8s), smaller batches.
- **5xx**: retry once after 10s, else return the partial slate labelled partial.
- **Unresolved company**: record `unresolved`; do not retry with guessed names.
- **No candidate list**: candidate search is not available on v3 yet — ask for profile URLs or a CSV/ATS export; do not invent candidates.
