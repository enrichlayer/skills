---
name: warm-intro-paths
description: Ranks warm introduction routes into leaders at a target account from user-supplied profile URLs — teammates with date-verified overlapping employers or schools, and customer contacts who once worked at the target — plus a 0-credit power-map appendix (leader alliances, feeder companies, shared schools), then drafts double-opt-in intro asks. Does not discover leaders, teammates or ex-employees by search (not on v3 yet). Use for "warm intro to <company>", "who on my team knows someone at X", "mutual connections via past jobs", "intro paths", "power map", or "customer intro paths".
---

# Warm Intro Paths

Reduced scope on v3: there is no employee list, role lookup or person search yet, so the skill cannot pull a target's leaders, search your whole team for shared past employers, or find ex-target employees at your customers. It works on profile URLs the user supplies (target leaders, teammates, customer contacts — from a CRM export, CSV or names they already know), verifies each with one profile call, computes date-verified overlaps, ranks the routes and writes copy-ready double-opt-in asks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `target` | Yes | — | Target company domain or profile URL. |
| `leader_urls` | Yes | — | Profile URLs (or a CSV with a profile URL column) of target leaders, max 10. Replaces the leader search, which v3 does not have yet. |
| `teammate_urls` | Yes | — | Profile URLs of your teammates, max 10. Replaces the team-wide past-employer search, which v3 does not have yet. |
| `team` | No | — | Your company domain or URL, used to confirm teammates currently work there. |
| `customer_contacts` | No | — | Up to 10 profile URLs of contacts at your customers, each with the customer domain. Checked for a past stint at the target (`via_customer` routes). |
| `include_work_email` | No | `false` | Opt-in work email for the top leader. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `search_company_logos` | 0 | Target, team and customer domains → company profile URL (`linkedinUrl`, match on `domain.resolved`). |
| `search_companies` | 0 | Name fallback when a domain gives no match. |
| `get_person_profile` | 1 per profile, no sections; 404 free; +9 when fetched live | Leaders, teammates and customer contacts: `experience[]`, `education[]`, `relatedProfiles[]`. |
| `find_work_emails` | 1 (0 when the person is not found) | Opt-in work email for the top leader. |

No sections are requested: `experience[]`, `education[]` and `relatedProfiles[]` come with the base profile.

**Estimate (stored copies):**
- Domain resolution: 0.
- Leaders 1 each + teammates 1 each + customer contacts 1 each.
- Example: 5 leaders + 5 teammates = **10 credits**; add 4 customer contacts = **14**; add the work email = **15**.
- Maximum inputs (10 + 10 + 10 + email) = **31**.
- Worst case if every profile is fetched live (not refreshed in the last 30 days): +9 each, so 14 → **140**, 31 → **301**.
- The power-map appendix reuses the leader profiles and costs 0.

There is no credit-balance tool. Quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation (always needed above five paid calls or 20 credits). Report the actual total from the summed `creditCost`.

## Workflow

1. **Say what v3 cannot do.** If the user gives only domains, say plainly that leader search, employee lists and person search are not on v3 yet, so the skill needs profile URLs for target leaders and teammates (and for customer contacts, if wanted). Do not guess profile URLs, do not run lookups on invented names, and never present inferred people as found.
2. **Resolve companies (0 credits).** `search_company_logos(q=<target domain>)`; keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl` as the target URL. Same for `team` and each customer domain. No match → `search_companies(q=<name>)`, pick by domain, location and size, and say when several match. Dedupe domains.
3. **Quote and confirm.** Show the number of leader, teammate and customer-contact profiles, the stored-copy estimate and the live-fetch worst case; wait for confirmation.
4. **Verify target leaders (1 each).** `get_person_profile(profile=<url>)`. Keep a leader only if `experience[]` has an entry with no `endDate` whose normalized `company.url` (lowercase, no trailing slash, no `www.`, no query) equals the target URL. Same-name companies and subsidiaries must never become intro routes; list dropped leaders with the reason.
5. **Teammate profiles (1 each).** `get_person_profile(profile=<url>)`. If `team` is given, flag a teammate whose ongoing `experience[]` entry does not match the team URL ("may have left"). Compare every (teammate, leader) pair.
6. **Overlap rules** for each pair:
   - **Employer overlap:** same `company.url` (fall back to exact normalized `company.name` only when one side has no URL, and label it), excluding the target and the team company. Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; no `endDate` = ongoing → run date. A year-only `startDate` counts from `YYYY-01`, a year-only `endDate` to `YYYY-12`, clamped to the run date; label "approx (year-only)". `overlap_months = (end.year − start.year) × 12 + (end.month − start.month) + 1` from `max(starts)` to `min(ends)`. Require ≥ 3 months.
   - **School overlap:** same `education[].school.url` (or exact name) where attendance years intersect by ≥ 1 year.
   - Missing dates → keep as `unverified` and never rank it above a dated overlap.
7. **`via_customer` routes** (if `customer_contacts` given, 1 each). `get_person_profile(profile=<url>)`. Confirm the contact's ongoing `experience[]` entry matches the customer URL, find any ended entry whose `company.url` equals the target URL, and run the same overlap check against each leader's target tenure (≥ 3 months). Route = your customer contact who worked alongside the leader; asks go through your account owner for that customer. v3 cannot search a customer for ex-target employees; only the supplied contacts are checked.
8. **Score each route (0–100):**
   - Employer overlap: 40 + 2 per overlap month (max 60); +10 if both titles (or `jobFunction`) share a function (e.g. both Finance).
   - `via_customer`: 35 + 2 per overlap month with the leader (max 55); +10 if the customer is an active, referenceable account.
   - School overlap: 25 (+10 same `fieldOfStudy`).
   - Recency: overlap ended ≤ 3 years ago +15, ≤ 6 years +5.
   - Target seniority: Chief/VP (title or `seniority`) +10.
   Keep the best route per target leader; rank descending.
9. **Power-map appendix (0 credits, from fetched leader profiles; labelled "inferred"):**
   - *Alliances:* leader pairs who worked at the same prior `company.url` with ≥ 3 months overlap; note if one followed the other into the target within 18 months.
   - *Feeder companies:* prior employers shared by ≥ 2 leaders, with names and years.
   - *Shared schools:* leaders grouped by school with overlapping years.
   - *Adjacent:* `relatedProfiles[]` names on leader profiles who are also teammates, other leaders or customer contacts in this run (source suggestions, never scored). Other `relatedProfiles[]` entries can be offered as candidates for the user to check; they are not routes.
   No influence score is computed — alliances are context, not a ranking.
10. **Draft asks.** For each top-5 route, two blurbs:
    - *To teammate / account owner:* "You and <leader> overlapped at <company> (<start>–<end>). Would you be open to asking if they'd take a short intro? Here's a forwardable note…"
    - *Forwardable:* 2–3 sentences, the reason for reaching out, an easy out ("no worries if not").
    Double opt-in: the leader is never contacted until the teammate (or customer contact) confirms and the leader agrees.
11. **Opt-in contact (1 credit).** If `include_work_email=true`: `find_work_emails(full_name=<top leader fullName>, domain=<target domain>, limit=3)`. Show only a candidate whose `validity` is `valid` as confirmed; label `catchall` as "domain accepts any address, unconfirmed". Use only after the intro is accepted.
12. **Evidence rule.** Never quote a leader's `about` verbatim; use `headline` and `experience[]`. Never fabricate signals or fields; stamp every profile with `meta.updatedAt` and show role and school dates as returned.

## Output Format

```markdown
## Warm Intro Paths → Globex — run 2026-12-15
| Rank | Target leader | Route | Via | Shared context | Overlap | Score |
|---|---|---|---|---|---|---|
| 1 | R. Patel, VP Finance | employer | S. Chen (teammate) | Initech (both Finance) | 2019-04 → 2021-08 (29 mo) | 85 |
| 2 | L. Wong, VP FP&A | via_customer | J. Ito @ Customer A | Globex | 2018-01 → 2020-06 (30 mo) | 75 |
| 3 | M. Russo, CRO | school | T. Alvarez (teammate) | State University | 2010–2012 | 45 |

Not checked (not on v3 yet): leader search, team-wide past-employer search, ex-employee search at customers. Routes come from the supplied profiles only.

### Power-map appendix (inferred, 0 credits)
| Alliance | Shared employer | Overlap | Followed into target? |
|---|---|---|---|
| R. Patel ↔ L. Wong | Initech | 2016-05 → 2020-11 (55 mo) | Yes, 7 mo apart |
Feeder companies: Initech (2 leaders). Shared schools: State University (2 leaders, overlapping).

Credits: estimate 14 (worst case 140 if all fetched live) · actual 14
```

```mermaid
graph LR
  S["S. Chen (us)"] -- "Initech 2019–2021" --> R["R. Patel, VP Finance @ Globex"]
  C["J. Ito @ Customer A"] -. "Globex 2018–2020" .-> W["L. Wong, VP FP&A @ Globex"]
```

```json
{
  "target": "globex.example",
  "run_date": "2026-12-15",
  "inputs": {"leaders": 5, "teammates": 5, "customer_contacts": 4},
  "routes": [
    {"rank": 1, "type": "employer | school | via_customer", "via_url": "", "via_company": "", "leader_url": "", "shared": "Initech", "overlap_start": "2019-04", "overlap_end": "2021-08", "overlap_months": 29, "verified_dates": true, "approx_year_only": false, "score": 85, "ask_to_teammate": "", "forwardable_note": "", "work_email": {"status": "not_requested | valid | catchall | not_found", "email": ""}, "profile_updated_at": ""}
  ],
  "dropped_leaders": [{"leader_url": "", "reason": "no ongoing role at target URL"}],
  "appendix": {
    "alliances": [{"a": "", "b": "", "company": "", "overlap_months": 55, "followed_into_target": true, "inferred": true}],
    "feeders": [{"company": "", "leaders": 2}],
    "schools": [{"school": "", "leaders": [], "overlapping_years": true}],
    "adjacent": [{"leader_url": "", "related_profile": "", "source": "relatedProfiles"}]
  },
  "not_available_on_v3": ["leader search", "team-wide past-employer search", "ex-employee search at customers"],
  "credits": {"estimate": 14, "worst_case_live": 140, "actual": 14}
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed URL or domain) — fix the input or skip it and list it; not charged. |
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop; compute overlaps on the profiles already fetched and report what finished. |
| 404 | Profile not found — free; skip it and list it. |
| 409 | Fresh copy unavailable — not charged; retry later or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds`, and label the profile's age. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once; then proceed with the profiles already fetched. |
| Only domains given | Say leader, teammate and ex-employee search are not on v3 yet; ask for profile URLs. Do not guess. |
| Domain gives no company match | Try `search_companies` by name; if still none, ask for the company profile URL. |
| No overlaps | Say "no date-verified overlaps found among the supplied profiles"; suggest adding teammates, leaders or customer contacts; never invent a connection. |
| Leader fails company-URL check | Drop it; never route an intro through same-name or subsidiary profiles. |
| Future or year-only `endDate` | Clamp to the run date; label "approx (year-only)". |
| No `valid` work email | Report `catchall` as unconfirmed or "not found" (0 credits); do not guess an address. |
