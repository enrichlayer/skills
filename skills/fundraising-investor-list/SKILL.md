---
name: fundraising-investor-list
description: Builds a ranked investor target list by reading who backed 3–15 comparable funded startups round by round, with a co-investor pairing matrix; optionally verifies partner profiles the user supplies at the top firms (partner discovery is not available on v3 yet). Use when asked to "find investors for my raise", "who invests in companies like ours", "build a VC target list", or "which funds backed our comparables".
---

# Fundraising Investor List

Find the investors most likely to fund you by reading the actual round-by-round `funding.rounds[].investors[]` of comparable startups, and rank them by how often, how recently, and at which stage they backed your comparables.

Finding partners at a firm needs an employee list or role lookup, which v3 does not have yet. The investor ranking and pairing matrix work in full; the partner step only verifies and enriches partner profile URLs the user supplies.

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
| `search_company_logos` | 0 | Resolve a comparable's domain to its profile URL. |
| `search_companies` | 0 | Resolve a firm name to its profile URL when `investors[].url` is missing. |
| `get_company_profile` | 1 base + 1 when `funding` returns data = 2 per funded comparable (1 when no funding is on file); +9 per live fetch | Funding rounds and investors per comparable. |
| `get_more` | Same as the lookup that produced the cursor | Only when `funding.rounds` is left out of a long answer. |
| `get_person_profile` | 1 per partner (`activities` free); +1 per work email returned with `workEmail="include"`; +9 per live fetch | Opt-in: verify a user-supplied partner profile. |
| `find_work_emails` | 1 (0 when not found) | Opt-in: fallback when `workEmail` returns no address. |

There is no credit-balance tool. Errors and 404s are not charged.

**Quote two numbers separately before spending:**
- **Startup scan:** comparables × 2 at the stored-copy price; domain resolution is free. 10 comparables given as domains ≈ `10 × 2 = 20` credits. Worst case if every profile must be fetched live: +9 each, `20 + 90 = 110` credits.
- **Partner verification (opt-in):** 1 credit per supplied partner profile, +1 per work email returned. 3 firms × 2 partners with emails ≈ `6 + 6 = 12` credits; worst case with live fetches `12 + 54 = 66` credits.

Ask for confirmation before more than five paid calls or above 20 credits.

## Workflow

1. **Quote.** Quote the startup-scan estimate and, separately, the optional partner-verification estimate, each with its live-fetch worst case. Wait for confirmation.
2. **Resolve comparables (free).** For domains: `search_company_logos(q=<domain>)`; keep the match whose `domain.resolved` equals the domain and use its `linkedinUrl`. Dedupe first; mark no match as "not found".
3. **Fetch funding.** `get_company_profile(url=<company url>, funding="include")` per comparable. Keep the default `maxAgeSeconds`; lower it only if the user asks for fresh data. If `funding.rounds` is named in `more`, read it with `get_more(cursor=<cursor>)` once.
4. **Extract rounds.** For each `funding.rounds[]` entry, keep `fundingType`, `announcedDate` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`; show it as given), `moneyRaisedUsd` (may be missing), and `investors[]`. Drop rounds outside `recency_years`; treat a year-only date at the window edge as approximate. Label rounds with no `investors[]` as `"investor list undisclosed"`. Company total raised = `funding.summary.totalFundingAmountUsd` first; otherwise sum the present `moneyRaisedUsd` values and label `"partial (N undisclosed)"`. `funding.summary.roundsCount` can differ from the number of returned rounds; always count rounds strictly from the returned `funding.rounds[]` entries.
5. **Aggregate investors.** First clean every `investors[].name`: strip every Unicode format character (general category `Cf` — U+200E/U+200F bidi marks and U+FEFF), then map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `Bedrock`/`Bedrock Capital`, `Greenoaks`/`Greenoaks Capital Partners`, `GIC`/`GIC Private Limited`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`). Drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `Private Limited`, `LLC`, `LP`) **only** when the stripped base key collides with another name in the same round — never globally, so distinct firms such as `Bain Capital` and `Bain Capital Ventures` stay separate. Deduplicate investors within each single round, then **collapse duplicate rounds**: two rounds of the same company dated within 45 days of each other with an identical cleaned investor set are one round (keep the earlier record). Only then count. Group by normalized investor name (and `investors[].url` when present). For each investor compute, strictly over the in-window rounds retained in Step 4:
   - (a) number of distinct comparables backed in those retained rounds,
   - (b) count of those retained rounds,
   - (c) stage alignment: count of rounds matching `target_stage` (or adjacent stage).
   Rank by (a), then (b), then (c). Mark lead roles from `investors[].isLead`. Set Type strictly from `investors[].type`: an organization → `firm`, a person → `angel`, missing → `unknown`. Never guess VC vs. corporate vs. PE from the firm name.
   - **Co-Investor Pairing Matrix (0 extra credits).** Strictly from the cleaned, intra-round-deduped `funding.rounds[].investors[]` retained in Step 4, form every unordered pair of distinct normalized investors `(Investor A, Investor B)` that appear in the same round (when `focus_investor` is set, keep only pairs that include it). For each pair count (i) distinct comparables co-backed, (ii) co-invested rounds in-window, and (iii) the stages of those rounds. Sort by (i), then (ii). Rounds labelled `"investor list undisclosed"` contribute no pairs; never infer co-investment across different rounds. If `focus_investor` matches no retained investor, say so and show the unfiltered top pairs.
6. **Partners (opt-in).** Partner discovery is not available on v3 yet: there is no employee list or role lookup, so the skill cannot find who works at a firm. Say so, and ask for partner profile URLs instead. Do not guess profile URLs, names or emails, and do not mine `relatedProfiles[]` for partners. With `partner_profiles` supplied and the estimate confirmed:
   - Firm URL: `investors[].url` from the rounds; otherwise `search_companies(q=<firm>)` (free), picking by name and domain.
   - `get_person_profile(profile=<partner url>, activities="include")`; add `workEmail="include"` only when `partner_emails=true`.
   - Keep a person as a current partner only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the firm URL. Otherwise report "not a current employee on file" and drop them.
   - Ground any partner note in `headline`, `experience[]` (`title`), and `activities.posts[]` (`title`, `publishedDate`) — never quote `about`.
   - Work email: an address with `type: "work"` in `contactInformation.emails[]`. If none, and `partner_emails=true`: `find_work_emails(full_name=<fullName>, domain=<firm domain>, limit=3)`; report only `valid` candidates as confirmed and `catchall` as unconfirmed.
7. Never invent check sizes, theses, or portfolio companies that are not in the returned data. Sum `creditCost` across all calls and report it next to the estimate.

## Output Format

```markdown
## Investor Target List — comparables: 10 — run 2026-12-16
Credits: quoted 20 (+12 partners; worst case 110 + 66), spent 19

| Rank | Investor | Type | Comparables backed | Recent rounds (3y) | Led | Stages | Example rounds |
|---|---|---|---|---|---|---|---|
| 1 | Example Ventures | firm | 4 | 5 | 2 | Seed, Series A | Acme Series A (2026-03-12), Globex Seed (2025-09) |

### Co-Investor Pairing Matrix
| Investor A | Investor B | Comparables co-backed | Co-invested rounds (in-window) | Stages |
|---|---|---|---|---|
| Example Ventures | Sample Capital | 3 | 3 | Seed, Series A |

### Rounds with undisclosed investors
| Company | Round | Date | Note |
|---|---|---|---|
| Initech | Seed | 2025-06 | investor list undisclosed |

### Partners (opt-in, user-supplied profiles)
| Firm | Partner | Title | Profile | Recent activity | Work email |
|---|---|---|---|---|---|
| Example Ventures | Jordan Example | Partner | https://www.linkedin.com/in/example-partner | Posted on seed SaaS metrics (2026-11-20) | jordan@examplevc.example (valid) |

Partner discovery is not available on v3 yet; partners above were supplied by the user and verified against the firm URL.
Data as of: profile `meta.updatedAt` per company.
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
| Partners requested without profile URLs | Say partner discovery is not available on v3 yet and ask for profile URLs; skip the step. |
