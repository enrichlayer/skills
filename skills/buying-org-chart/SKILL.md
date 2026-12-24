---
name: buying-org-chart
description: Builds an inferred buying-committee org chart for one department (or the cross-functional executive team) at a target company from people the user supplies (profile URLs, a CSV/CRM export, or a leaders JSON from a sibling skill), verifying each person's current role and sorting them C-level → VP → Director (Manager tier opt-in), rendered as a Markdown table and a Mermaid tree. Use for "org chart for [team] at [company]", "map the buying committee", "who's in the [function] team", or "reporting lines in [department]".
---

# Buying Org Chart

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Map the people in one function at a target account into an inferred C-level → VP → Director tree (Manager tier opt-in), clearly labeled as inferred from titles and tenure.

**Reduced scope on v3:** v3 has no employee list, person search or role lookup, so this skill cannot discover who works in a department. It builds the chart from people the user supplies (profile URLs, a CSV/CRM export, or a `leaders` JSON), verifies each one is currently at the company, and can suggest extra names from `relatedProfiles[]` for the user to approve. Coverage is only as complete as the supplied list.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain or company profile URL. |
| `function` | Yes | — | e.g. `Marketing`, `Security`, `Finance`, or `Executive / cross-functional` (for "executive leadership" / "leadership team": no function filter, stated in the header). |
| `people` | Yes (or `leaders`) | — | Profile URLs or usernames, or a CSV/CRM export with a profile URL column. A `title` column only skips rows whose title clearly maps to an excluded tier (step 4). |
| `leaders` | No | — | JSON leaders array exported by `warm-intro-paths`, `account-dossier` (`include_leaders=true`), or `deal-war-room` (`name`, `title`, `profile_url`, `start_date`). Used as-is at 0 credits unless the user asks to re-verify. |
| `tiers` | No | `C, VP, Director` | Add `Manager` to opt in. Supplied people outside the chosen tiers are left out; ambiguous supplied titles are still fetched (step 4). |
| `country` | No | — | Local filter on `location.country` of verified people; free. |
| `suggest_related` | No | `false` | Pre-authorises verifying the `relatedProfiles[]` candidates listed for empty tiers (+1 each, within the quote). Candidates are listed either way (step 8). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_company_logo_search` | 0 | Domain → company profile URL (`linkedinUrl`); skip if a URL is given. |
| `enrichlayer_company_search` | 0 | Name → company profile URL when only a name is given. |
| `enrichlayer_company_enrich` | 1 (no sections) | Name, `companySize.range`, `companySize.employeeCount`, `meta.updatedAt` for the header. |
| `enrichlayer_people_profile_enrich` | 1 (no sections) | Verify current role, title, `seniority`, `jobFunction`, `startDate`, photo (`profileImageUrl.linkedin`), and `relatedProfiles[]`. |
| `enrichlayer_results_more` | Same as the person lookup (1 stored) | Page a left-out `experience[]` only when `currentCompanies[]` names the target (step 6). |

No contact or paid sections are requested. Errors and 404s are free.

**Estimate (stored copies):** 1 (company) + 1 × people fetched. Imported `leaders` cost 0 unless re-verified (+1 each). Example: 12 supplied URLs → 13 credits; 3 imported leaders + 4 new URLs → 5 credits. Optional `relatedProfiles` candidates: +1 per candidate the user approves. A left-out `experience[]` that must be paged: +1 per `enrichlayer_results_more` page; when profiles have long histories, include a likely page or two in the quote.

**Worst case:** +9 per profile that has to be fetched live (not looked up in the last 30 days), so 12 URLs could reach 13 + 13 × 9 = 130 credits. Quote both figures and wait for confirmation before the fetches. There is no balance check; report the actual total as the sum of `creditCost`.

Guardrails: never fetch the same normalized profile URL twice in one run; never guess profile URLs or usernames from names; do not lower `maxAgeSeconds` unless the user asks for fresh data.

## Workflow

1. **Check inputs.** If neither `people` nor `leaders` is supplied, say: "Finding the people in a department (employee list / person search) is not available on v3 yet. Send profile URLs, a CSV/CRM export, or a leaders JSON and I'll build the chart." Stop there; do not search by name or guess people.
2. **Resolve.** `enrichlayer_company_logo_search(q=<domain>)` → keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. If several share `domain.resolved` (brand pages, programs, partners), take the one whose company name matches the brand with the largest employee count, and name the pick in the output; never decide on `domain.original`. Still unclear → ask for the company profile URL. Name only → `enrichlayer_company_search(q=<name>)` and say when several match. No match → ask for the company profile URL.
3. **Import leaders (optional).** Keep entries with a `profile_url`, assign each to a tier by title, dedupe by normalized `profile_url`, and label them `imported (as of <source run date>)`. They are not re-fetched unless the user asks.
4. **Pre-filter and quote.** Normalize supplied URLs (strip trailing slash, `www.`, query string), dedupe against imported leaders. Skip a row unfetched only when its supplied title clearly maps to an excluded tier (Manager wording without the Manager opt-in, or IC wording such as Engineer, Analyst, Specialist, Associate); record it as "outside tiers (not fetched)". Always fetch ambiguous titles (Advisor, Founder, Board, Chair, President, Partner, Fellow). If the user asks to verify everyone, skip the title pre-filter and fetch all rows within the approved budget. Quote the stored-copy estimate and the live-fetch worst case; wait for confirmation.
5. **Company header.** `enrichlayer_company_enrich(url=<company url>)` → `name`, `companySize.range`, `companySize.employeeCount`, `meta.updatedAt`.
6. **Verify people.** `enrichlayer_people_profile_enrich(profile=<url>)` for each remaining person.
   - **Strict company filter:** keep a person only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the target URL. Same-name companies, subsidiaries and parents are dropped unless the user asked for them; report the dropped count with reasons.
   - If `experience[]` is left out of `data` and named in `more`, use `currentCompanies[]` as a free pre-check: no entry names the target → drop as "not current (per currentCompanies; experience not paged)"; one does → `enrichlayer_results_more(cursor=...)` (+1, in the quote) and apply the URL filter before placing.
   - If `meta.experienceRestrictedOn` is set and no matching entry is visible, list the person as "work history hidden — not placed".
   - Function match from `experience[].jobFunction` and `title`; drop people outside `function` and say how many. Skipped for `Executive / cross-functional`.
   - Apply `country` locally on `location.country`.
7. **Assign tiers.** Use the current entry's `title` and `seniority`: C = CxO, Chair, Vice Chair, President; VP = EVP, SVP, VP; Director = Sr Director, Director, Head of; Manager (opt-in) = Manager, Sr Manager. `isDecisionMaker` supports the C and VP calls. Verified titles that fit none (e.g. Advisor, Fellow) are listed as "unplaced (title outside tier scheme)", not dropped silently. Dedupe across tiers, keeping the higher tier.
8. **Related suggestions.** On an empty tier, always list up to 5 `relatedProfiles[]` candidates (`name`, `headline`, `url`) from verified people whose `headline` names the company (and function, unless executive), at 0 credits, labelled unverified. `suggest_related=true` only pre-authorises verifying them (+1 each); otherwise ask first. Verify with step 6 and place only those that pass.
9. **Infer structure.**
   - Parent of each node = the person in the tier above with the closest matching sub-function keyword in the title (e.g. "Demand Gen"); otherwise the most senior person in the tier above.
   - Tenure (months) = run date − current entry `startDate`. A year-only `startDate` gives an approximate tenure ("~"). Leaders under 6 months are flagged `new`.
   - Label every edge `inferred`. Never claim a confirmed reporting line.
10. **Committee roles.** Tag: Economic buyer (top tier present), Champion candidate (Director — or Manager when opted in — with most relevant title), Evaluators (remaining Directors/Managers). Without the Manager tier, say "Manager tier not included (opt-in)".
11. **Evidence rule.** Never fabricate people, signals or fields; stamp each person with `meta.updatedAt` and tenure with `startDate`. Missing fields are "not on file".

## Output Format

```markdown
## Marketing Org Chart — Acme Corp — inferred from titles/tenure, built 2026-12-15 from 12 supplied profiles
Coverage: supplied list only (v3 has no employee search). 8 placed, 2 dropped (not current at acme), 1 dropped (outside Marketing), 1 skipped unfetched (outside tiers: "Marketing Analyst").
| Tier | Name | Title | In role since | Tenure (mo) | Committee role | Reports to (inferred) | Profile updated |
|---|---|---|---|---|---|---|---|
| C | A. Lee | CMO | 2024-03 | 33 | Economic buyer | — | 2026-11-30 |
| VP | B. Ortiz | VP Demand Gen | 2026-08 | 4 (new) | Champion candidate | A. Lee | 2026-12-02 |
```

```mermaid
graph TD
  CMO["A. Lee — CMO"] -. inferred .-> VP1["B. Ortiz — VP Demand Gen (new)"]
  VP1 -. inferred .-> D1["C. Kim — Director, Growth"]
```

```json
{
  "company_url": "",
  "company_size_range": [201, 500],
  "function": "Marketing",
  "built_on": "2026-12-15",
  "inferred": true,
  "people": [
    {"tier": "VP", "name": "", "title": "", "profile_url": "", "picture_url": "", "start_date": "", "tenure_months": 4, "seniority": "", "is_decision_maker": true, "reports_to_inferred": "", "committee_role": "Champion candidate", "updated_at": "", "source": "supplied | imported | related (verified)"}
  ],
  "tiers_included": ["C", "VP", "Director"],
  "empty_tiers": [],
  "dropped": [{"profile_url": "", "reason": "not current at company | not current (per currentCompanies; experience not paged) | outside function | unplaced (title outside tier scheme) | outside tiers (not fetched) | work history hidden | not found | not checked"}],
  "suggested_unverified": [{"name": "", "headline": "", "url": "", "for_tier": "VP"}],
  "credits_estimated": 13,
  "credits_spent": 13
}
```

## Error Handling

| Case | Action |
|---|---|
| No `people` or `leaders` supplied | Say employee list / person search is not available on v3 yet; ask for profile URLs, a CSV export, or a leaders JSON. No guessed lookups. |
| 400 | Bad parameter (e.g. malformed URL) — fix the input once; otherwise list the person as "not checked". |
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop and render the people already verified, with the credits spent so far. |
| 404 | Profile or company not found (free) — list the person under `dropped` as "not found"; for the company, ask for a profile URL. |
| 409 | Fresh copy unavailable — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Free. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once; then list the person as "not checked" and continue. |
| Person fails company-URL filter | Drop (same-name/subsidiary noise); never place them in the chart. |
| Malformed `leaders` JSON | Ignore it, say so, and re-quote for the supplied URLs only. |
| Empty tier | Show "no supplied person in this tier"; list up to 5 unverified `relatedProfiles` candidates (step 8) and ask for more URLs; no placeholder people. |
