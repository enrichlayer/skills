---
name: warm-intro-paths
description: Ranks warm introduction routes into leaders at a target account from supplied profile URLs or people found by search — teammates who share (or shared) the target itself or date-verified overlapping employers or schools, and customer contacts who once worked at the target — plus a 0-credit power-map appendix (leader alliances, feeder companies, shared schools), then drafts double-opt-in intro asks. Use for "warm intro to [company]", "who on my team knows someone at X", "mutual connections via past jobs", "intro paths", "power map", or "customer intro paths".
---

# Warm Intro Paths

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

It works on profile URLs the user supplies (target leaders, teammates, customer contacts — from a CRM export or CSV) and finds the missing ones with `enrichlayer_people_search` (see [Finding people](#finding-people)), verifies each with one profile call, computes date-verified overlaps, ranks the routes and writes copy-ready double-opt-in asks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `target` | Yes | — | Target company domain or profile URL. |
| `leader_urls` | No | — | Profile URLs (or a CSV with a profile URL column) of target leaders, max 10. When left out, the skill searches (see [Finding people](#finding-people)). |
| `teammate_urls` | No | — | Profile URLs of your teammates, max 10. When left out, the skill searches your company (see [Finding people](#finding-people)). |
| `team` | No | — | Your company domain or URL, used to confirm teammates currently work there. |
| `customer_contacts` | No | — | Up to 10 profile URLs of contacts at your customers, each with the customer domain. Checked for a past stint at the target (`via_customer` routes). |
| `ask_context` | No | — | Your company, a one-line reason for reaching out, and the specific ask (e.g. "20-min call on X"). Fills the drafted asks; never invented. |
| `include_work_email` | No | `false` | Opt-in work email for the top leader. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds target leaders and ex-employees of the target when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Target, team and customer domains → company profile URL (`linkedinUrl`, match on `domain.resolved`). |
| `enrichlayer_company_search` | 0 | Name fallback when a domain gives no match. |
| `enrichlayer_people_profile_enrich` | 1 per profile, no sections; 404 free; +9 when fetched live | Leaders, teammates and customer contacts: `experience[]`, `education[]`, `relatedProfiles[]`. |
| `enrichlayer_results_more` | 1 per page | `experience[]` / `education[]` pages left out of a long profile. |
| `enrichlayer_work_contact_find` | 1 (0 when the person is not found) | Opt-in work email for the top leader. |

No sections are requested. Long profiles leave `experience[]`, `education[]` or `relatedProfiles[]` out of `data` and name them in `more`; page `experience` and `education` with `enrichlayer_results_more(cursor=...)` because the overlap check needs them, and never page `relatedProfiles` (appendix-only; report it as "not read").

**Estimate** for N profiles (leaders + teammates + customer contacts); domain resolution and the power-map appendix cost 0:
- **Stored range = N to N×3** (1 per profile, plus up to 2 `enrichlayer_results_more` pages at 1 each per long profile).
- **Live worst case = N×12** (10 per live-fetched profile, plus up to 2 pages at 1 each). The live +9 is charged once, on the lookup; an `enrichlayer_results_more` page on a live-fetched profile costs 1, like a stored one. If a page's `creditCost` is higher, stop and report it.
- Work email: +1 (0 if not found).
- Examples: 4 profiles = **4–12**, worst **48**; 5 + 5 = **10–30**, worst **120**; 5 + 5 + 4 customer contacts = **14–42**, worst **168**; maximum inputs (10 + 10 + 10 + email) = **31–91**, worst **361**.

`enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy range (paging included) and the live-fetch worst case, and wait for confirmation (always needed above five paid calls or 20 credits). Report the actual total from the summed `creditCost`, with paging credits shown separately.

## Workflow

1. **Find missing people.** If the user gives only domains, resolve them (step 2), then search for target leaders and teammates (and customer contacts, if wanted) (see [Finding people](#finding-people)). Do not guess profile URLs, do not run lookups on invented names, and never present inferred people as found.
2. **Resolve companies (0 credits).** `enrichlayer_company_logo_search(q=<target domain>)`; keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl` as the target URL. If several matches share `domain.resolved`, prefer an exact `companyName` match to the bare company name, then the highest `employeeCount`. Same for `team` and each customer domain. No match → `enrichlayer_company_search(q=<name>)`, pick by domain, location and size, and say when several match. Dedupe domains. State the chosen URL in the output.
3. **Quote and confirm.** Show the number of leader, teammate and customer-contact profiles, the stored-copy range including up to 2 `enrichlayer_results_more` pages per long profile, and the live-fetch worst case (N×12, computed, not rounded down); wait for confirmation. If the user has pre-approved a cap below the worst case, say so with both numbers, keep a running `creditCost` total, and stop before a call that could exceed the cap.
4. **Verify target leaders (1 each, + paging).** `enrichlayer_people_profile_enrich(profile=<url>)`; if `experience` or `education` is named in `more`, page it with `enrichlayer_results_more` (applies to every profile below). Keep a leader only if `experience[]` has an entry with no `endDate` whose normalized `company.url` (lowercase, no trailing slash, no `www.`, no query) equals the target URL. Same-name companies and subsidiaries must never become intro routes; list dropped leaders with the reason. **Cross-check:** if the target URL is not the ongoing `company.url` of most supplied leaders, stop and show the step-2 candidates before fetching more profiles.
5. **Teammate profiles (1 each, + paging).** `enrichlayer_people_profile_enrich(profile=<url>)`. If `team` is given, flag a teammate whose ongoing `experience[]` entry does not match the team URL ("may have left"). Compare every (teammate, leader) pair.
6. **Overlap rules** for each pair:
   - **Direct target tie (`direct_target`):** a teammate `experience[]` entry (ongoing or ended) whose `company.url` equals the target URL, overlapping the leader's target tenure by ≥ 3 months (same date rules as below). Label board or advisor titles "board/advisor tie".
   - **Employer overlap:** same `company.url` (fall back to exact normalized `company.name` only when one side has no URL, and label it), excluding the target (covered by `direct_target`) and the team company. Dates are `YYYY`, `YYYY-MM` or `YYYY-MM-DD`; no `endDate` = ongoing → run date. A year-only `startDate` counts from `YYYY-01`, a year-only `endDate` to `YYYY-12`, clamped to the run date; label "approx (year-only)". `overlap_months = (end.year − start.year) × 12 + (end.month − start.month) + 1` from `max(starts)` to `min(ends)`. Require ≥ 3 months.
   - **School overlap:** same `education[].school.url` (or exact name) where attendance years intersect by ≥ 1 year.
   - Missing dates → keep as `unverified` and never rank it above a dated overlap.
   - A teammate's tenure at a company that is a subsidiary or acquisition of the target — stated by the user or in a fetched profile's `experience[].description` — is **unscored context**, not a route: v3 has no parent/subsidiary link to verify it. Label the source ("user" or "<name>'s profile description") and add a **Confirm to upgrade** line telling the user what to verify (e.g. the teammate reported into or worked with the leader after the acquisition, with dates). It stays unscored until the user confirms.
7. **`via_customer` routes** (if `customer_contacts` given, 1 each). `enrichlayer_people_profile_enrich(profile=<url>)`. Confirm the contact's ongoing `experience[]` entry matches the customer URL, find any ended entry whose `company.url` equals the target URL, and run the same overlap check against each leader's target tenure (≥ 3 months). Route = your customer contact who worked alongside the leader; asks go through your account owner for that customer. Ex-target employees at a customer can also be found by search (see [Finding people](#finding-people)).
8. **Score each route (0–100):**
   - `direct_target`: 45 + 2 per overlap month (max 65).
   - Employer overlap: 40 + 2 per overlap month (max 60); +10 if both titles (or `jobFunction`) share a function (e.g. both Finance).
   - `via_customer`: 35 + 2 per overlap month with the leader (max 55); +10 if the customer is an active, referenceable account.
   - School overlap: 25 (+10 same `fieldOfStudy`).
   - Recency: overlap ongoing or ended ≤ 3 years ago +15; ≤ 6 years +5.
   - Target seniority +10 when the leader's target `experience[]` entry has `seniority` containing CxO, Owner, Partner, President or VP, or `isDecisionMaker` is true, or `title` contains Chief, President, Chair, Founder, EVP, SVP or VP. Quote the field and value used (e.g. `seniority: "CxO"`).
   Keep the best route per target leader; rank descending.
9. **Power-map appendix (0 credits, from fetched leader profiles; labelled "inferred"):**
   - *Alliances:* leader pairs who worked at the same prior `company.url` with ≥ 3 months overlap; note if one followed the other into the target within 18 months.
   - *Feeder companies:* prior employers shared by ≥ 2 leaders, with names and years.
   - *Shared schools:* leaders grouped by school with overlapping years.
   - *Adjacent:* `relatedProfiles[]` names on leader profiles who are also teammates, other leaders or customer contacts in this run (source suggestions, never scored). Other `relatedProfiles[]` entries can be offered as candidates for the user to check; they are not routes.
   No influence score is computed — alliances are context, not a ranking.
10. **Draft asks** (scored routes only). For each top-5 route, two blurbs:
    - *To teammate / account owner:* "You and <leader> overlapped at <company> (<start>–<end>). Would you be open to asking if they'd take a short intro? Here's a forwardable note…" For `direct_target`: "You and <leader> have both been at <target> since <start>…" (or "overlapped at <target> (<start>–<end>)" if ended).
    - *Forwardable:* 2–3 sentences: who you are and your company, the reason and the specific ask from `ask_context`, an easy out ("no worries if not").
    Without `ask_context`, still draft, using `[your company]`, `[reason]` and `[specific ask]`, and list them once under a **Fill before sending:** line. Never invent a reason or ask.
    **Shared intermediary:** when one teammate or contact carries more than one top route, draft a single combined ask naming the leaders in rank order and letting them choose, with one forwardable note per leader.
    Double opt-in: the leader is never contacted until the teammate (or customer contact) confirms and the leader agrees.
11. **Opt-in contact (1 credit).** If `include_work_email=true`: `enrichlayer_work_contact_find(full_name=<top leader fullName>, domain=<target domain>, limit=3)`. Show only a candidate whose `validity` is `valid` as confirmed; label `catchall` as "domain accepts any address, unconfirmed". Use only after the intro is accepted.
12. **Evidence rule.** Never quote a leader's `about` verbatim; use `headline` and `experience[]`. Never fabricate signals or fields; stamp every profile with `meta.updatedAt` and show role and school dates as returned.

### Finding people

Use this for whichever of target leaders, teammates or customer contacts the user did not supply. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - Target leaders: `enrichlayer_people_search(filters={"currentRole": {"title": "(chief OR vp OR head) finance", "company": {"name": "<company name>"}}}, pageSize=10)`
   - Teammates who once worked at the target: `enrichlayer_people_search(filters={"currentRole": {"company": {"name": "<our company name>"}}, "pastRole": {"company": {"profileUrl": ["<target profile URL>"]}}}, pageSize=10)`
   - Customer contacts who once worked at the target: `enrichlayer_people_search(filters={"currentRole": {"company": {"name": "<customer name>"}}, "pastRole": {"company": {"profileUrl": ["<target profile URL>"]}}}, pageSize=5)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. Teasers do not show past roles, so the profile lookup has to confirm them. If the company URL finds nobody, search once more with `pastRole.company.name`. For shared past employers, first look up the leaders, then search teammates again with a past employer of a leader; ask before running more than a few searches. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Warm Intro Paths → Globex (linkedin.com/company/globex) — run 2026-12-15
| Rank | Target leader | Route | Via | Shared context | Overlap | Score |
|---|---|---|---|---|---|---|
| 1 | M. Russo, CRO | direct_target | D. Kim (teammate) | Globex, board/advisor tie | 2023-02 → ongoing (47 mo) | 90 |
| 2 | R. Patel, VP Finance | employer | S. Chen (teammate) | Initech (both Finance) | 2019-04 → 2021-08 (29 mo) | 85 |
| 3 | L. Wong, VP FP&A | via_customer | J. Ito @ Customer A | Globex | 2018-01 → 2020-06 (30 mo) | 75 |

People from: <supplied lists | people search>. Other routes may exist. Routes come from the checked profiles only.

### Power-map appendix (inferred, 0 credits)
| Alliance | Shared employer | Overlap | Followed into target? |
|---|---|---|---|
| R. Patel ↔ L. Wong | Initech | 2016-05 → 2020-11 (55 mo) | Yes, 7 mo apart |
Feeder companies: Initech (2 leaders). Shared schools: State University (2 leaders, overlapping).

Credits: estimate 14–42 (worst case 168 if all fetched live) · actual 17 (3 `enrichlayer_results_more` pages)
```

With scored routes, always include the table, the drafted asks, the mermaid graph and the JSON with every key below (empty list or `null` when nothing applies).

**Zero scored routes:** a one-line result ("No scored routes among the checked profiles"), the verified leaders and teammates tables (name, role, target URL check), and an "Unscored context" list (subsidiary/acquisition tenures, undated ties, near-misses under 3 months), each with who, fact, dates, source, reason and (for acquisitions) a Confirm-to-upgrade line. Draft no asks and omit the mermaid graph when `routes` is empty.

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
    {"rank": 1, "type": "employer | direct_target | school | via_customer", "via_url": "", "via_company": "", "leader_url": "", "shared": "Initech", "overlap_start": "2019-04", "overlap_end": "2021-08", "overlap_months": 29, "verified_dates": true, "approx_year_only": false, "score": 85, "ask_to_teammate": "", "forwardable_note": "", "work_email": {"status": "not_requested | valid | catchall | not_found", "email": ""}, "via_profile_updated_at": "", "leader_profile_updated_at": "", "seniority_basis": "seniority: CxO"}
  ],
  "fill_before_sending": ["[specific ask]"],
  "target_url": "",
  "unscored_context": [{"via_url": "", "fact": "", "dates": "", "source": "user | profile description", "reason": "acquired company, parent link not verifiable on v3", "confirm_to_upgrade": ""}],
  "not_read": [{"profile_url": "", "list": "relatedProfiles"}],
  "dropped_leaders": [{"leader_url": "", "reason": "no ongoing role at target URL"}],
  "appendix": {
    "alliances": [{"a": "", "b": "", "company": "", "overlap_months": 55, "followed_into_target": true, "inferred": true}],
    "feeders": [{"company": "", "leaders": 2}],
    "schools": [{"school": "", "leaders": [], "overlapping_years": true}],
    "adjacent": [{"leader_url": "", "related_profile": "", "source": "relatedProfiles"}]
  },
  "not_available_on_v3": [],
  "credits": {"estimate_min": 14, "estimate_max": 42, "worst_case_live": 168, "actual": 17, "paging": 3}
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
| Only domains given | Search for leaders and teammates (see [Finding people](#finding-people)). Do not guess. |
| Domain gives no company match | Try `enrichlayer_company_search` by name; if still none, ask for the company profile URL. |
| No overlaps | Say "no date-verified overlaps found among the checked profiles"; use the Zero-scored-routes block; suggest adding teammates, leaders or customer contacts; never invent a connection. |
| Several matches share the target domain | Apply the step-2 tie-break; if the step-4 cross-check fails, stop and show the candidates. |
| Leader fails company-URL check | Drop it; never route an intro through same-name or subsidiary profiles. |
| Future or year-only `endDate` | Clamp to the run date; label "approx (year-only)". |
| No `valid` work email | Report `catchall` as unconfirmed or "not found" (0 credits); do not guess an address. |
