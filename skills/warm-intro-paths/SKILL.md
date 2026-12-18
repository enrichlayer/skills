---
name: warm-intro-paths
description: Finds and ranks warm introduction routes into leaders at a target account — teammates with date-verified overlapping employers or schools, and former target employees now at your customers — plus a 0-credit power-map appendix (leader alliances, feeder companies, shared schools), then drafts double-opt-in intro asks. Use for "warm intro to <company>", "who on my team knows someone at X", "mutual connections via past jobs", "intro paths", "power map", "customer intro paths", or "ex-employees at our customers".
---

# Warm Intro Paths

Find teammates who actually overlapped with target-account leaders at the same employer or school, plus reference routes through your customers, rank the routes, and write copy-ready double-opt-in asks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `team` | Yes | — | Your company domain/URL (domain mode) **or** a list of teammate profile URLs (URL mode, max 10). |
| `target` | Yes | — | Target company domain or profile URL. |
| `target_titles` | No | `"VP" OR "Head of" OR Director OR Chief` | Boolean query for target leaders. |
| `target_size` | No | `10` | Target leaders pulled (≤ 10). |
| `max_employers_per_leader` | No | `2` | Domain mode: most recent prior employers searched per leader. |
| `customer_domains` | No | — | Up to 5 customer domains for `via_customer` routes. |
| `max_urls_per_customer` | No | `3` | Cap on `enrich_person_search` URLs per customer. |
| `include_work_email` | No | `false` | Opt-in email for the top target. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 each (charged on 200 even on null match) | Team, target, and customer domains → company URLs. |
| `enrich_employee_list` | 3/employee; `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee; `page_size` ≤ 10 with `enrich_profiles="enrich"`; single page | Target leaders. |
| `enrich_person_search` | 3 per URL returned, 0 when empty (URL-only in MCP: `results[].profile` is `null`) | Domain-mode teammate overlap per leader employer; `via_customer` routes; leader fallback. |
| `enrich_person_profile(use_cache="if-present")` | 1 each (2 if the cache policy is omitted on `if-recent` accounts) | URL-mode teammates; confirming tenure dates for every URL returned by `enrich_person_search`. |
| `enrich_work_email` | 3 deducted up front, refunded if not found | Opt-in; always async (HTTP 202) — mark `pending (async)`; delivered via `callback_url` or dashboard logs. |

**Estimate:**
- Base: target lookup 2 + 10 leaders via `boolean_role_search` + `enrich_profiles="enrich"` (`10 + 10×7` = 80) = **82**.
- Domain mode: + team lookup 2 + per (leader, past employer) search up to `3 × 3` + 3 confirming profiles = ≤ 12, and 0 when the search is empty. Worst case with 10 leaders × 2 employers = 240, so **84–324**; most pairs return nothing.
- URL mode: + 1 per teammate profile (5 teammates → **87**).
- `via_customer`: + per customer 2 lookup + up to `3 × 3` search + 3 profiles = ≤ 14 (3 customers ≤ 42).
- Optional leader fallback: +4 per person (`enrich_person_search` 3 + profile 1).
- The 0-credit appendix reuses the leader profiles. Always confirm (> 20) with the worst-case figure.

Guardrails: balance check first; dedupe domains (lookups bill on null); single-page leader lists are flagged "first 10 only". The combined `current_company_profile_url` + `past_company_profile_url` search is not live-tested — run the first pair, and if the server rejects it, fall back to `past_company_profile_url` only and keep just the profiles whose current employer is the team (or customer).

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote the estimate; confirm.
2. **Target leaders.** `enrich_company_lookup(company_domain=<target>)` → `enrich_employee_list(url=<target url>, coy_name_match="exclude", boolean_role_search=<target_titles>, employment_status="current", enrich_profiles="enrich", page_size="<target_size>")`. Strictly post-filter: keep a leader only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the target URL with `ends_at == null` — same-name companies and subsidiaries must never become intro routes. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)".
   - *Fallback (opt-in):* if key leaders are missing, `enrich_person_search(current_company_profile_url=<target url>, current_role_title=<title>, page_size="5")`, then `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per returned URL, with the same company-URL check.
3. **Teammate routes.**
   - **Domain mode (inverted search):** `enrich_company_lookup(company_domain=<team domain>)` → team URL. For each leader, take up to `max_employers_per_leader` most recent prior employers that have a company profile URL (exclude the target and the team company). Run `enrich_person_search(current_company_profile_url=<team url>, past_company_profile_url=<employer url>, page_size="3")`, then `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per returned teammate to confirm they currently work at the team URL and to read their dates at that employer. This searches the whole team instead of comparing a 10-person sample against 10 leaders.
   - **URL mode:** `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per teammate and compare every (teammate, leader) pair.
4. **Overlap rules** for each teammate route:
   - **Employer overlap:** same company (match on company profile URL; fall back to exact normalized name) where date ranges intersect. Overlap months = min(end A, end B) − max(start A, start B); open-ended roles end at the run date. Require ≥ 3 months. A search hit without a confirmed date intersection is dropped, not ranked.
   - **School overlap:** same school (on profiles already fetched) where attendance years intersect by ≥ 1 year.
   - Missing dates → keep as `unverified` and never rank it above a dated overlap.
5. **`via_customer` routes** (if `customer_domains` given). Per customer: `enrich_company_lookup(company_domain=<customer>)` → `enrich_person_search(current_company_profile_url=<customer url>, past_company_profile_url=<target url>, page_size="<max_urls_per_customer>")` → `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per URL. Confirm the person currently works at the customer, read their target tenure, and run the employee overlap check against each target leader's tenure (≥ 3 months). Route = your customer contact who worked alongside the leader; asks go through your account owner for that customer.
6. **Score each route (0–100):**
   - Employer overlap: 40 + 2 per overlap month (max 60); +10 if both titles share a function keyword (e.g. both contain "Finance").
   - `via_customer`: 35 + 2 per overlap month with the leader (max 55); +10 if the customer is an active, referenceable account.
   - School overlap: 25 (+10 same degree field).
   - Recency: overlap ended ≤ 3 years ago +15, ≤ 6 years +5.
   - Target seniority: Chief/VP +10.
   Keep the best route per target leader; rank descending.
7. **Power-map appendix (0 credits, from fetched leader profiles; labelled "inferred"):**
   - *Alliances:* leader pairs who worked at the same prior company with ≥ 3 months overlap; note if one followed the other into the target within 18 months.
   - *Feeder companies:* prior employers shared by ≥ 2 leaders, with names and years.
   - *Shared schools:* leaders grouped by school with overlapping years.
   - *Adjacent:* `people_also_viewed[]` names who are also teammates, target employees, or customer contacts (never scored).
   No influence score is computed — alliances are context, not a ranking.
8. **Draft asks.** For each top-5 route, two blurbs:
   - *To teammate / account owner:* "You and <leader> overlapped at <company> (<start>–<end>). Would you be open to asking if they'd take a short intro? Here's a forwardable note…"
   - *Forwardable:* 2–3 sentences, the reason for reaching out, an easy out ("no worries if not").
   Double opt-in: the leader is never contacted until the teammate (or customer contact) confirms and the leader agrees.
9. **Opt-in contact.** If `include_work_email=true`: `enrich_work_email(profile_url=<top leader>)`; it always queues (HTTP 202) → mark `pending (async)` and continue. Never quote a leader's `summary` verbatim; use `headline` and `experiences[]`. Use only after the intro is accepted.
10. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date (role and school dates as returned; run date for fetches).

## Output Format

```markdown
## Warm Intro Paths → Globex — run 2026-12-15
| Rank | Target leader | Route | Via | Shared context | Overlap | Score |
|---|---|---|---|---|---|---|
| 1 | R. Patel, VP Finance | employer | S. Chen (teammate) | Initech (both Finance) | 2019-04 → 2021-08 (28 mo) | 95 |
| 2 | L. Wong, VP FP&A | via_customer | J. Ito @ Customer A | Globex | 2018-01 → 2020-06 (29 mo) | 83 |
| 3 | M. Russo, CRO | school | T. Alvarez (teammate) | State University | 2010–2012 | 50 |

### Power-map appendix (inferred, 0 credits)
| Alliance | Shared employer | Overlap | Followed into target? |
|---|---|---|---|
| R. Patel ↔ L. Wong | Initech | 2016-05 → 2020-11 (54 mo) | Yes, 7 mo apart |
Feeder companies: Initech (2 leaders). Shared schools: State University (2 leaders, overlapping).
```

```mermaid
graph LR
  S["S. Chen (us)"] -- "Initech 2019–2021" --> R["R. Patel, VP Finance @ Globex"]
  C["J. Ito @ Customer A"] -. "Globex 2018–2020" .-> W["L. Wong, VP FP&A @ Globex"]
```

```json
{
  "target": "globex.com",
  "run_date": "2026-12-15",
  "mode": "domain | url",
  "routes": [
    {"rank": 1, "type": "employer | school | via_customer", "via_url": "", "via_company": "", "leader_url": "", "shared": "Initech", "overlap_start": "2019-04", "overlap_end": "2021-08", "overlap_months": 28, "verified_dates": true, "score": 95, "ask_to_teammate": "", "forwardable_note": "", "work_email_status": "not_requested | pending (async)"}
  ],
  "appendix": {
    "alliances": [{"a": "", "b": "", "company": "", "overlap_months": 54, "followed_into_target": true, "inferred": true}],
    "feeders": [{"company": "", "leaders": 2}],
    "schools": [{"school": "", "leaders": [], "overlapping_years": true}],
    "adjacent": [{"leader_url": "", "also_viewed": "", "source": "people_also_viewed"}]
  },
  "credits_spent": 0
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits — compute overlaps on whatever profiles were fetched. |
| 404 | Profile/company not found — skip and list it. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once; then proceed with available profiles. |
| Combined current + past company search rejected | Re-run with `past_company_profile_url` only; keep profiles whose current employer is the team/customer URL. |
| Empty `enrich_person_search` | 0 credits; move to the next employer or customer. |
| No overlaps | Say "no date-verified overlaps found"; suggest more employers per leader, `customer_domains`, or wider `target_titles`; never invent a connection. |
| Null lookup | Report the 2-credit charge; ask for a profile URL or skip that customer. |
| Leader/teammate fails company-URL post-filter | Drop it; never route an intro through same-name or subsidiary profiles. |
| Future year-only `ends_at` | Clamp to today; label "approx (year-only)". |
| `enrich_work_email` HTTP 202 | Show "pending (async)"; `callback_url` or dashboard logs deliver it later. |
