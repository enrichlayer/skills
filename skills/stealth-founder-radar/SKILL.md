---
name: stealth-founder-radar
description: Screen a user-supplied list of profile URLs (alumni of chosen feeder companies or labs) for people who recently started stealth or founder roles, and group likely co-founders by shared new-company URL (then start month and city). Person search is not available on v3, so the user supplies the candidate list. Use when asked for "stealth founders", "who just left X to start something", "founder radar", or "new startups from ex-X employees".
---

# Stealth Founder Radar

Check alumni of specified feeder companies for recent stealth/founder role starts, with co-founder pairing. Reduced scope: v3 has no person search, so the skill cannot discover alumni on its own. The user supplies the candidate profile URLs (a CSV/CRM export, an alumni list, or URLs they collected); the skill verifies each one and finds the founders among them.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidates` | Yes | — | Profile URLs or usernames, pasted or from a CSV/CRM export. Discovery by search is not available on v3 |
| `feeders` | Yes | — | Company names and/or company profile URLs |
| `window_start` | No | today − 6 months | Earliest new-role `startDate` (YYYY-MM-DD) |
| `country` | No | none | ISO alpha-2; local filter on `location.country` |
| `city` / `region` | No | none | Local filter on `location.city` / `location.state` |
| `radar_size` | No | all candidates | Cap on profiles looked up; every paid lookup is used in the output |
| `check_companies` | No | `false` | Opt-in: open each new-company URL to confirm it has a profile |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `search_companies` | 0 | Resolve feeder names to company URLs |
| `get_person_profile` | 1 per profile (stored copy); 404 free; +9 if fetched live | Verify current role, dates, feeder history, new-company URL; `activities` free |
| `get_company_profile` | 1 per company (no sections); +9 if fetched live | Optional (`check_companies`): confirm new company, `foundedYear`, `companySize.range` |
| `get_more` | Same as the lookup | Only if `experience[]` is left out of `data` and named in `more` |

No sections are requested except `activities="include"` (free), so each profile costs 1 credit from a stored copy.

Estimate (`radar_size=10`): 10 × `get_person_profile` × 1 = **10 credits** (stored copy). Worst case if all 10 must be fetched live: 10 × 10 = 100. Optional `check_companies` for 3 new-company URLs: +3 (worst case +30). Example list of 25 candidates: 25 credits stored, 250 worst case. Quote the estimate and wait for confirmation (more than five paid calls or above 20 credits). There is no credit-balance tool; report the actual total from the summed `creditCost`.

## Workflow

1. **Candidates.** Take the user's profile URLs (dedupe, normalize trailing slashes and `www.`). If none are given, say: "Person search is not available on v3 yet, so I can't find alumni of these companies myself. Send profile URLs or a CSV/CRM export and I'll screen them." Do not guess names or URLs.
2. **Feeders.** Company URLs as given; names → `search_companies(q="<name>")` (free). If several match, ask which one; do not guess.
3. **Quote.** Count candidates (capped at `radar_size`), quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
4. **Look up** each candidate: `get_person_profile(profile="<url>", activities="include")`. Keep the default `maxAgeSeconds` (30 days) unless the user asks for fresher data. A 404 is free: drop and note.
5. **Verify** from `experience[]`:
   - Current role: an entry with no `endDate`. A year-only `endDate` in a future year: treat as current and label `"approx (year-only)"`.
   - New role: current entry whose `startDate` ≥ `window_start` and whose `title` or `company.name` contains stealth/founder terms (Stealth, Founder, Co-Founder, Building). `headline` with the same terms supports it but is not enough alone.
   - Feeder history: an earlier entry whose `company.url` matches a feeder URL (normalized). Same-name companies are different companies.
   - Location: apply `country` / `city` / `region` against `location.country`, `location.city`, `location.state`, if given.
   - Drop non-matches (log as `filtered` with the reason).
6. **Optional company check** (`check_companies=true`, quoted first): `get_company_profile(url="<new company url>")` once per distinct URL. Report `name`, `foundedYear`, `companySize.range` as returned; never assert funding.
7. **Pairing** (in this order):
   - Group verified people by the normalized `experience[].company.url` of their current founder role. Two or more sharing a URL → "co-founders (shared company URL)", basis `company_url`.
   - Only for people with no new-company URL (e.g. "Stealth" with no company page), group by (start year-month, `location.city`). Groups of 2–4 → "possible co-founders", basis `inferred (month + city)`. Year-only start dates are not paired by month.
8. **Signal score (0–10):** founder/co-founder title 3; new-role `startDate` recency 3 (within 30 days 3, 31–90 days 2, older 0; year-only dates 0); feeder seniority (`experience[].seniority` or title Senior/Staff/Lead/Director+) 2; feeder tenure ≥ 2 years (from that entry's `startDate`/`endDate`) 1; paired 1.
9. **Leads beyond the list (optional, no paid calls by default):** `relatedProfiles[]` of verified founders can be listed as unverified suggestions with their `headline`. Look any of them up only if the user asks, quoting 1 credit each first.

Never fabricate signals or fields; never assert a company exists or is funded unless returned. Stamp every claim with `meta.updatedAt`.

## Output Format

| Name | New Role | New Company URL | Start (YYYY-MM) | City | Prior Feeder Role | Pair Group (basis) | Score | Updated |
|---|---|---|---|---|---|---|---|---|

JSON:
```json
{"window_start":"YYYY-MM-DD","founders":[{"fullName":"","profile_url":"","new_title":"","new_company":null,"new_company_url":null,"startDate":"YYYY-MM","city":null,"feeder":"","feeder_title":"","pair_group":null,"score":0,"updatedAt":"YYYY-MM-DD"}],"pairs":[{"group":"G1","start":"YYYY-MM","city":"","members":[],"basis":"company_url | inferred (month + city)"}],"filtered":[{"profile_url":"","reason":""}],"suggestions":[{"url":"","name":"","headline":"","verified":false}],"credits":{"estimate":0,"worst_case":0,"actual":0},"not_on_v3":["person search"]}
```

## Error Handling

- **400**: bad URL or parameter — fix the input and retry once; otherwise skip and note.
- **401**: invalid key — stop.
- **403**: out of credits or no access — stop, report what finished and the credits used so far.
- **404**: profile or company not found (free) — drop and note.
- **409**: fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`; label the data with its age.
- **429**: back off 2s/4s/8s.
- **5xx**: retry once; else return the partial list.
- **No matches**: report "no stealth starts found in the supplied list"; suggest a wider `window_start` or a larger list. Do not search for more people.
