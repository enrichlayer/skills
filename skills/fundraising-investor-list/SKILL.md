---
name: fundraising-investor-list
description: Builds a ranked investor target list by reading who backed 3–15 comparable funded startups round by round, with a co-investor pairing matrix; optionally finds and verifies partners at the top firms. Use when asked to "find investors for my raise", "who invests in companies like ours", "build a VC target list", or "which funds backed our comparables".
---

# Fundraising Investor List

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Find the investors most likely to fund you by reading the actual round-by-round `funding.rounds[].investors[]` of comparable startups, and rank them by how often, how recently, and at which stage they backed your comparables.

The opt-in partner step verifies partner profile URLs the user supplies, or finds partners with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `comparables` | Yes | — | 3–15 comparable funded startups as company profile URLs or domains. |
| `target_stage` | No | — | `Pre-Seed`, `Seed`, `Series A`, or `Series B`; used for stage alignment. |
| `recency_years` | No | `3` | Only count rounds announced within this window. |
| `partner_profiles` | No | — | Opt-in: partner profile URLs the user supplies for the top firms (from the firm's team page, a CRM export, or their own network). Without them the partner step is skipped. |
| `partner_emails` | No | `false` | Opt-in: work emails for the verified partners. |
| `focus_investor` | No | — | Optional investor name (normalized with the same alias rules as Step 5) to spotlight its co-investors in the Co-Investor Pairing Matrix. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds partners at a firm when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Resolve a comparable's domain to its profile URL. |
| `enrichlayer_company_search` | 0 | Fallback to resolve a comparable whose logo match is ambiguous; resolve a firm name to its profile URL when `investors[].url` is missing. |
| `enrichlayer_company_enrich` | 1 base + 1 when `funding` returns data = 2 per funded comparable (1 when no funding is on file); +9 per live fetch | Funding rounds and investors per comparable. |
| `enrichlayer_results_more` | Same as the lookup that produced the cursor | Only when `funding.rounds` is left out of a long answer. |
| `enrichlayer_people_profile_enrich` | 1 per partner (`activities` free); +1 per work email returned with `workEmail="include"`; +9 per live fetch | Opt-in: verify a supplied or picked partner. |
| `enrichlayer_work_contact_find` | 1 (0 when not found) | Opt-in: fallback when `workEmail` returns no address. |

`enrichlayer_credits_check` reads the remaining balance for free. Errors and 404s are not charged.

**Quote two numbers separately before spending:**
- **Startup scan:** comparables × 2 at the stored-copy price; domain resolution is free. 10 comparables given as domains ≈ `10 × 2 = 20` credits. Worst case if every profile must be fetched live: +9 each, `20 + 90 = 110` credits.
- **Partner verification (opt-in):** 1 credit per supplied partner profile, +1 per work email returned. 3 firms × 2 partners with emails ≈ `6 + 6 = 12` credits; worst case with live fetches `12 + 54 = 66` credits.

The confirmation gate is in Step 2.

## Workflow

1. **Resolve comparables (free).** Dedupe first. For domains: `enrichlayer_company_logo_search(q=<domain>)`. Among matches whose `domain.resolved` equals the domain, pick the one whose `companyName` matches the domain label; break ties by largest `employeeCount`; use its `linkedinUrl`. If none fits, call `enrichlayer_company_search(q=<domain label or name>)` (free) and accept only a result whose `domain.resolved` equals the input domain. Otherwise mark it "not found". Report any fallback resolution in Notes.
2. **Quote and gate.** Quote the startup-scan estimate and, separately, the optional partner-verification estimate, each with its live-fetch worst case. Compare the live-fetch **worst case**, not the stored-copy estimate, against any cap the user states and against the 20-credit threshold (also gate above five paid calls). If the worst case exceeds it, stop here, show both numbers and wait for an explicit go-ahead, even when the user pre-approved a budget. Otherwise proceed and report the quote in the output.
3. **Fetch funding.** `enrichlayer_company_enrich(url=<company url>, funding="include")` per comparable. Keep the default `maxAgeSeconds`; lower it only if the user asks for fresh data. If `funding.rounds` is named in `more`, read it with `enrichlayer_results_more(cursor=<cursor>)` once.
4. **Extract rounds.** For each `funding.rounds[]` entry, keep `fundingType`, `announcedDate` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`; show it as given), `moneyRaisedUsd` (may be missing), and `investors[]`. Drop rounds outside `recency_years` from the ranking and matrix (keep them for the stage-matched section and the wider-window check in Step 5); treat a year-only date at the window edge as approximate. A round with no `announcedDate` cannot be placed in the window: exclude it from the counts and list it in the undisclosed table with the note "undated – excluded". Label rounds with no `investors[]` as `"investor list undisclosed"`. Company total raised = `funding.summary.totalFundingAmountUsd` first; otherwise sum the present `moneyRaisedUsd` values and label `"partial (N undisclosed)"`. `funding.summary.roundsCount` can differ from the number of returned rounds; always count rounds strictly from the returned `funding.rounds[]` entries.
5. **Aggregate investors.** First clean every `investors[].name`: strip every Unicode format character (general category `Cf` — U+200E/U+200F bidi marks and U+FEFF), then map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `Bedrock`/`Bedrock Capital`, `Greenoaks`/`Greenoaks Capital Partners`, `GIC`/`GIC Private Limited`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`). Drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `Private Limited`, `LLC`, `LP`) **only** when the stripped base key collides with another name in the same round — never globally, so distinct firms such as `Bain Capital` and `Bain Capital Ventures` stay separate. Deduplicate investors within each single round, then **collapse duplicate rounds**: two rounds of the same company dated within 45 days of each other with an identical cleaned investor set are one round (keep the earlier record). Only then count. Group by normalized investor name (and `investors[].url` when present). For each investor compute, strictly over the in-window rounds retained in Step 4:
   - (a) number of distinct comparables backed in those retained rounds,
   - (b) count of those retained rounds,
   - (c) stage alignment: count of rounds matching `target_stage` exactly, then adjacent rounds, shown separately. Adjacent means one step away on Pre-Seed → Seed → Series A → Series B → Series C (for Seed, only Pre-Seed and Series A count); never chain adjacency.
   Rank by (a), then (b), then (c) exact then adjacent, then most recent in-window round date (newer first), then lead count; mark remaining ties with `=`. Mark lead roles from `investors[].isLead`. Set Type strictly from `investors[].type`: an organization → `firm`, a person → `angel`, missing → `unknown`. Never guess VC vs. corporate vs. PE from the firm name.
   - **Co-Investor Pairing Matrix (0 extra credits).** Strictly from the cleaned, intra-round-deduped `funding.rounds[].investors[]` retained in Step 4, form every unordered pair of distinct normalized investors `(Investor A, Investor B)` that appear in the same round (when `focus_investor` is set, keep only pairs that include it). For each pair count (i) distinct comparables co-backed, (ii) co-invested rounds in-window, and (iii) the stages of those rounds. Sort by (i), then (ii). Rounds labelled `"investor list undisclosed"` contribute no pairs; never infer co-investment across different rounds. If `focus_investor` matches no retained investor, say so and show the unfiltered top pairs. Show the top 15 pairs; list pairs with one co-invested round only if fewer than 15 pairs have two or more, and state how many were omitted. If all pairs come from one comparable, say so in one line above the table.
   - **Stage-matched backers (any date, 0 extra credits).** When `target_stage` is set: for each comparable, list the investors in rounds whose `fundingType` equals `target_stage`, regardless of `recency_years`, with date and lead flag; rank investors by distinct comparables.
   - **Thin window.** If fewer than half the comparables have an in-window round with disclosed investors, say so at the top, and also show the ranking at the smallest wider window (whole years) that brings in at least half, clearly labelled, from data already fetched.
6. **Partners (opt-in).** Use `partner_profiles` when supplied; otherwise find partners at the firms the user picks (see [Finding people](#finding-people)). Do not guess profile URLs, names or emails, and do not mine `relatedProfiles[]` for partners. With the estimate confirmed:
   - Firm URL: `investors[].url` from the rounds; otherwise `enrichlayer_company_search(q=<firm>)` (free), picking by name and domain.
   - `enrichlayer_people_profile_enrich(profile=<partner url>, activities="include")`; add `workEmail="include"` only when `partner_emails=true`.
   - Keep a person as a current partner only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the firm URL. Otherwise report "not a current employee on file" and drop them.
   - Ground any partner note in `headline`, `experience[]` (`title`), and `activities.posts[]` (`title`, `publishedDate`) — never quote `about`.
   - Work email: an address with `type: "work"` in `contactInformation.emails[]`. If none, and `partner_emails=true`: `enrichlayer_work_contact_find(full_name=<fullName>, domain=<firm domain>, limit=3)`; report only `valid` candidates as confirmed and `catchall` as unconfirmed.
7. Never invent check sizes, theses, or portfolio companies that are not in the returned data. Sum `creditCost` across all calls and report it next to the estimate.

### Finding people

Use this for the opt-in partner step when no `partner_profiles` were supplied. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(partner OR principal OR (managing director))", "company": {"name": "<company name>"}}}, pageSize=5)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per confirmed top firm. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Investor Target List — comparables: 10 — run 2026-12-16
Credits: quoted 20 (+12 partners; worst case 110 + 66), spent 19
(Thin-window warning here when it applies.)

### Comparable coverage
| Company | Profile URL | In-window rounds | Rounds with investors | Latest round | Total raised | `meta.updatedAt` |
|---|---|---|---|---|---|---|
| Acme | https://www.linkedin.com/company/acme | 2 | 2 | Series A, 2026-03-12 | $14M | 2026-12-01 |

| Rank | Investor | Type | Comparables backed | Recent rounds (3y) | Led | Stage match (exact / adj.) | Last round | Example rounds |
|---|---|---|---|---|---|---|---|---|
| 1 | Example Ventures | firm | 4 | 5 | 2 | 3 / 2 | 2026-03-12 | Acme Series A (2026-03-12), Globex Seed (2025-09) |

### Stage-matched backers (any date)
| Investor | Comparables backed | Rounds (company, date, lead) |
|---|---|---|
| Sample Capital | 2 | Acme Seed (2021-04, lead), Globex Seed (2020-11) |

### Co-Investor Pairing Matrix
| Investor A | Investor B | Comparables co-backed | Co-invested rounds (in-window) | Stages |
|---|---|---|---|---|
| Example Ventures | Sample Capital | 3 | 3 | Seed, Series A |

### Rounds with undisclosed investors
| Company | Round | Date | Note |
|---|---|---|---|
| Initech | Seed | 2025-06 | investor list undisclosed |
| Acme | Accelerator | — | undated – excluded |

### Partners (opt-in, user-supplied profiles)
| Firm | Partner | Title | Profile | Recent activity | Work email |
|---|---|---|---|---|---|
| Example Ventures | Jordan Example | Partner | https://www.linkedin.com/in/example-partner | Posted on seed SaaS metrics (2026-11-20) | jordan@examplevc.example (valid) |

Partners above were <supplied by the user | found by people search> and verified against the firm URL.
Notes: fallback resolutions, omitted pairs, other caveats.
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed URL or domain) — fix the input once; otherwise mark the row "invalid input". Not charged. |
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or no access — stop and show partial results with the summed `creditCost`. |
| 404 | Mark the comparable or partner "not found" (free); do not retry. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once after a pause, then mark "temporarily unavailable". |
| No `funding` in the response | List the comparable as "no funding on file"; do not count it toward investor rankings. |
| Round with no `investors[]` | Label `"investor list undisclosed"`; never guess investors. |
| Partner fails the company-URL check | Drop it (same-name company or former employee); report "not a current employee on file". |
| Partners requested without profile URLs | Find them with a people search (see [Finding people](#finding-people)); skip the step if none are picked. |
