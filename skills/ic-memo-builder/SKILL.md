---
name: ic-memo-builder
description: Builds a structured single-company Investment Committee brief — verified round history and cleaned investor syndicate, headcount curve from stored employee-count points, backgrounds of founders (supplied or found by search) with an opt-in track-record check (prior-employer scale and verified exits), open-posting count, recent company posts, and a 3-peer similar-company benchmark. Job descriptions are not available on v3 yet. Use when a VC asks for an "IC memo", "deal brief", "partner meeting prep", "15-minute brief on acme.example", "founder diligence", or "team diligence on this startup".
---

# IC Memo Builder

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Turn one company into a 15-minute partner-meeting brief using only verified API data: rounds and investors, headcount trajectory, leadership backgrounds, hiring volume, recent posts, and how it compares to three peers.

Reduced scope on v3: reading job postings (job search / job descriptions) is not available on v3 yet. The skill profiles leaders the user supplies or finds with `enrichlayer_people_search` (see [Finding people](#finding-people)), and reports hiring as the open-posting count `jobs.count` only, without titles or requirements.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `acme.example`) or company profile URL. |
| `leader_urls` | No | none | Profile URLs of founders/leaders (up to 5). When left out, the skill searches for founders and leaders (see [Finding people](#finding-people)). |
| `max_peers` | No | `3` | Peers from `similarCompanies[]`. |
| `peer_urls` | No | none | Company profile URLs of chosen peers; overrides `similarCompanies[]`. |
| `include_email` | No | `false` | Opt-in work email for supplied leaders. |
| `deep_founders` | No | `false` | Opt-in founder track-record check: prior-employer scale and verified exits (up to 3 credits per prior employer). |
| `max_prior_employers` | No | `2` per leader | Prior employers checked when `deep_founders=true`. |
| `claims` | No | none | Founder claims to check when `deep_founders=true` (e.g. "sold previous company to Globex"). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Every answer carries `creditCost`; 404s and errors are free.

| Tool | Credits | Per run |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds founders and leaders when none are supplied (teasers only) |
| `enrichlayer_company_logo_search(q=<domain>)` | 0 | 1 if domain input |
| `enrichlayer_company_enrich(url=<url>, funding="include", acquisitions="include", extra="include")` (target) | 1 base + 1 each for `funding`, `acquisitions`, `extra` when non-empty | ≤ 4 |
| `enrichlayer_company_posts(url=<url>, page=1, pageSize=10)` | 0 | 1 (Recent Posts) |
| `enrichlayer_people_profile_enrich(profile=<leader url>, activities="include")` | 1 base; `activities` 0 | 1 × leaders (≤ 5) |
| `enrichlayer_company_enrich(url=<peer url>, funding="include", extra="include")` (peers) | ≤ 3 | ≤ 3 × `max_peers` = 9 |
| `enrichlayer_company_enrich(url=<prior employer url>, acquisitions="include", extra="include")` (`deep_founders=true` only) | ≤ 3 | ≤ 3 × distinct prior employers |
| `enrichlayer_people_profile_enrich(profile=<leader url>, activities="include", workEmail="include")` (`include_email=true`, replaces the plain leader call) | +1 per work email returned | opt-in |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when not found) | opt-in fallback |
| `enrichlayer_results_more(cursor=<cursor>)` | Charged per page like the lookup that produced it (observed: 2 for a `funding.rounds` page, 1 per `employeeCountOverTime` page) | only if a needed list was left out |

- **Estimate (5 supplied leaders, 3 peers):** `4 + 5 + 9` = **18 credits** from stored copies; with 3 leaders **16**; with no leader URLs **13**. **Large companies:** if `funding.rounds` or `companySize.employeeCountOverTime` is left out of the answer (named in `more`), add 2 for the rounds page and 1 per headcount page (typically 2) — quote **13–17** with no leaders. Domain resolution is free. Worst case if every profile has to be fetched live: +9 per profile (9 profiles → +81, **99 total**). `deep_founders=true` adds up to **3 per prior employer** (e.g. 5 leaders × 2 = +30, worst case +120 live). The run has more than five paid calls: quote the estimate and wait for confirmation before the first paid call.

## Workflow

1. Quote the estimate (stored-copy total incl. the large-company paging allowance, and live-fetch worst case); wait for confirmation. If the user pre-approved a credit cap that covers the stored-copy estimate plus the paging allowance, state the quote first and proceed without waiting. Stop and ask before any call that would exceed the cap, and state the overrun before paging whenever paging pushes spend past the quote. `enrichlayer_credits_check` reads the remaining balance for free.
2. If `company` is a domain: `enrichlayer_company_logo_search(q=<domain>)`; keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. No match → stop and ask for the company profile URL (do not retry with guessed names).
3. **Company profile:** `enrichlayer_company_enrich(url=<url>, funding="include", acquisitions="include", extra="include")` (no `activities`: posts come from `enrichlayer_company_posts`). If `funding.rounds` is still left out, page it with `enrichlayer_results_more` (fallback only). Extract:
   - Snapshot: `location` (`type: "hq"`), `foundedYear`, `industries[]` (primary first), `categories[].name`, `companySize.employeeCount` alongside `companySize.range` (flag "range may be stale" when they disagree), `stock.ipoStatus`, `meta.updatedAt`. Label every headcount figure with its source field.
   - Total raised = `funding.summary.totalFundingAmountUsd` first; else sum non-missing `funding.rounds[].moneyRaisedUsd` labelled `"partial (N undisclosed rounds)"`.
   - Round history strictly from `funding.rounds[]` (count rounds from entries, not `funding.summary.roundsCount`): `announcedDate`, `fundingType`, `moneyRaisedUsd` (show `moneyRaised` + `currency` when USD is missing). Clean each `investors[]`: strip every Unicode format character (general category `Cf` — e.g. U+200E/U+200F bidi marks and U+FEFF); map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`, `Fidelity`/`Fidelity Investments`, `National Treasury Management Agency (NTMA)`/`Ireland National Treasury Management Agency`). Never merge on a suffix alone: merge only alias-list pairs, or a URL-less entry whose name equals a URL-bearing entry's name after alias mapping. List every other near-match (e.g. `American Express Ventures`/`American Express`) under the table as "possible duplicate (unmerged)". Dedupe investors within each round; then collapse duplicate rounds dated within 45 days of each other that share an identical cleaned investor set (keep the earlier record, count it once). Firm vs angel only from `type` (organization → `firm`, person → `angel`, missing → `unknown`); mark `isLead`.
   - `acquisitions.acquired[]` missing → `"no acquisition data on file"` (never `0`); `acquisitions.acquiredBy` is one object or missing.
   - `affiliatedCompanies[]` (drop `/showcase/` URLs; label with `relationship`, else "declared affiliate (unverified ownership)"), `similarCompanies[]`, `jobs.count`, `headcountGrowthMetrics`.
   - Recent Posts: `enrichlayer_company_posts(url=<url>, page=1, pageSize=10)` (free) — `title`, `publishedDate`, `likes`, `comments`.
4. **Headcount curve:** when `employeeCountOverTime` is left out, the series pages oldest-first and the latest 12 months are on the last page (1 credit per page). Page only if the approved budget covers it; otherwise report `companySize.employeeCount` plus `headcountGrowthMetrics` and mark the curve "not fetched (N credits)". From `companySize.employeeCountOverTime[]` take the point nearest today, nearest today − 6 months, and nearest today − 12 months; show each point's own `date` and `value`, and report growth between the shown points. Never interpolate; a missing point is "n/a". Add `headcountGrowthMetrics` (`quarterlyGrowthRate`, `annualGrowthRate`, `trend`, `lastComputedAt`) as reported. Headcount at an exact arbitrary date is not available on v3.
5. **Founders & leadership:** if `leader_urls` is empty, find founders and leaders (see [Finding people](#finding-people)). If none are found or picked, list the leadership team as an open question and skip to step 6 — do not guess names or URLs. For each supplied or picked leader: `enrichlayer_people_profile_enrich(profile=<url>, activities="include")` (or with `workEmail="include"` when `include_email=true`). Keep a leader as current only if `experience[]` has an entry with no `endDate` whose normalized `company.url` (trailing slash and `www.` removed) equals the company URL; otherwise report "not current at <company> per profile". Summarize prior `experience[]` (company, title, years) from `headline` and `experience[]`; never quote `about` verbatim; date posts with `activities.posts[].publishedDate`; show year-only dates as approximate and clamp future year-only `endDate` to today (`"approx (year-only)"`). `relatedProfiles[]` may be listed as unverified co-founder suggestions; do not fetch them without the user's confirmation.
6. **Hiring pulse:** report `jobs.count` from the company profile as "N open postings on the company profile". Job titles, locations and descriptions are not available on v3 yet (no job search or job profiles); do not infer roles. `0` or missing → `"0 postings listed on the profile (may recruit elsewhere)"`. If the profile carries dated posting-count history, show the two latest points with their dates. If `jobs.count` is exactly 1000, report "at least 1,000 (possible cap, unconfirmed)" and do not speculate further.
7. **Peer comps (similar companies, not curated comps):** use `peer_urls` when supplied (named peers resolve free via `enrichlayer_company_search(q=<name>)`). Otherwise, before paying, list the `similarCompanies[]` candidates and pick up to `max_peers` that share the target's primary industry or a category when the entries carry that data; else take them in order. Call `enrichlayer_company_enrich(url=<peer url>, funding="include", extra="include")` for `companySize.employeeCount` and `companySize.range` (flag disagreement), HQ `location`, `funding.summary.totalFundingAmountUsd`, and latest round (`funding.summary.lastRoundType`, `lastRoundDate`). Always add a one-line peer-fit caveat.
8. **Deep founders (opt-in `deep_founders=true`, verified leaders only):** for each kept leader pick up to `max_prior_employers` prior `experience[]` entries where they held a Founder/C-level/VP title (or `seniority`/`isDecisionMaker` says so) or that a `claims` entry names, and call `enrichlayer_company_enrich(url=<prior company.url>, acquisitions="include", extra="include")` once per distinct prior employer. Record prior-company scale from `companySize.employeeCount` (prefer it) or `companySize.range`.
   - **Exit status — only two labels:** `verified` when the prior employer shows `acquisitions.acquiredBy` with `announcedDate` after the founder's `startDate` there, or `stock.ipoDate` after that start (`ipoStatus` public or delisted); otherwise `not on file`. Acquisition and exit fields are empty for most companies, so absence is never evidence against a claim — never label a claim false, and never upgrade `not on file` to `verified`. Exit status is reported, not scored.
   - **Track-record rubric (show evidence, /14):** career progression — rising seniority and avg role ≥ 2 years (0–3); domain years in the same industry (0–3); prior founding experience (0–3); prior company scale — largest `companySize.employeeCount` (0–3); market-relevant dated `activities.posts[]` (0–2). Flag tenure overlaps, unexplained gaps > 12 months, and Founder titles at entries with no `company.url`.
9. Opt-in `include_email=true`: use `type: "work"` addresses in `contactInformation.emails[]`; when none, `enrichlayer_work_contact_find(full_name=<fullName>, domain=<company domain>, limit=3)`. Only `validity: "valid"` is confirmed; `catchall` → "unconfirmed (catch-all domain)".
10. Sum `creditCost` across all calls and report it next to the quote. Never invent growth rates, ARR, valuation multiples, leaders, job titles, or thesis claims not present in API responses; label open questions for the partner instead.

### Finding people

Use this when `leader_urls` is empty. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(founder OR cofounder OR ceo OR chief)", "company": {"name": "<company name>"}}}, pageSize=5)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
# IC Brief — Acme (acme.example) — as of 2026-12-17
Credits: quoted 18 (worst case 99 if fetched live), spent N (sum of creditCost)
Data as of: company meta.updatedAt 2026-12-02

## Snapshot
HQ · foundedYear · industries/categories · employees (companySize.employeeCount) vs companySize.range (flag "range may be stale") · total raised (funding.summary.totalFundingAmountUsd) · acquiredBy: not on file · acquisitions: no acquisition data on file · stock.ipoStatus

## Round History
| announcedDate | fundingType | Amount (USD) | Investors (type, lead) |
|---|---|---|---|
| 2025-04-02 | series_a | $12,000,000 | Example Ventures (firm, lead), Jane Example (angel) |

## Headcount Curve (employeeCountOverTime points)
| ~12m ago (date) | ~6m ago (date) | Latest (date) | growth 12m→6m | growth 6m→latest | annualGrowthRate / trend |
|---|---|---|---|---|---|

## Founders & Leadership (user-supplied profiles)
| Name | jobTitle | Current at company | Prior roles (experience[]) | Profile |
|---|---|---|---|---|
(None found or picked → "Leadership team: open question.")

## Founder Track Record (only when deep_founders=true)
| Founder | Prior company | Size (companySize.employeeCount) | Claim | Exit status (verified / not on file) | Rubric /14 |
|---|---|---|---|---|---|

## Hiring Pulse
Open postings on the company profile: N (jobs.count) · titles and descriptions not available on v3

## Recent Posts (enrichlayer_company_posts)
| publishedDate | title (short) | likes | comments |
|---|---|---|---|

## Peer Benchmark — similar companies (not curated comps)
| Peer | HQ | employeeCount | companySize.range | Total raised | Latest round |
|---|---|---|---|---|---|
Peer fit: (one line — e.g. which peers share the target's industry, which are weak comps)

## Open Questions for the Partner
(data gaps only — no invented metrics)
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (one identifier, typed values); do not retry unchanged. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop, return completed sections with credits spent. |
| 404 (free) | Company: stop and ask for the company profile URL. Leader/peer/prior employer: mark "not found" and continue. |
| 409 | Fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; mark the section "unavailable". |
| `funding.rounds[]` missing | "No funding on file"; do not guess rounds. |
| `acquisitions.acquired[]` missing | `"no acquisition data on file"`. |
| `employeeCountOverTime[]` has no point near a target date | Show "n/a"; never interpolate. |
| No `leader_urls` supplied | Find them with a people search (see [Finding people](#finding-people)); do not guess. |
| Supplied leader not current at the company | Report as "not current per profile"; do not drop silently. |
| Fewer than `max_peers` in `similarCompanies[]` | Benchmark the ones available and note it. |
| Prior employer has no exit/acquisition data (`deep_founders`) | `not on file` — never treat absence as evidence against a claim. |
| Long list left out (`more` with `cursor`) | Use `enrichlayer_results_more(cursor=...)` only if the memo needs it and the approved budget covers it; state any overrun first. |
