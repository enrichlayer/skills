---
name: warm-intro-paths
description: Finds and ranks warm introduction routes from your team to leaders at a target account using date-verified overlapping employers and schools, then drafts double-opt-in intro asks. Use for "warm intro to <company>", "who on my team knows someone at X", "mutual connections via past jobs", or "intro paths".
---

# Warm Intro Paths

Find teammates who actually overlapped with target-account leaders at the same employer or school, rank the routes, and write copy-ready double-opt-in asks.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `team` | Yes | — | Your company domain/URL **or** a list of teammate profile URLs (max 10). |
| `target` | Yes | — | Target company domain or profile URL. |
| `target_titles` | No | `"VP" OR "Head of" OR Director OR Chief` | Boolean query for target leaders. |
| `team_size` | No | `10` | Teammates pulled in domain mode (≤ 10). |
| `target_size` | No | `10` | Target leaders pulled (≤ 10). |
| `include_work_email` | No | `false` | Opt-in email for the top target. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 each (charged on 200 even on null match) | Domains → company URLs. |
| `enrich_employee_list` | 3/employee; `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee; `page_size` ≤ 10 with `enrich_profiles="enrich"`; single page | Team (domain mode) and target leaders. |
| `enrich_person_profile` | 1 each with `use_cache="if-present"` (2 with `if-recent`) | Team (URL mode) histories; follow-up for every URL-only `enrich_person_search` result. |
| `enrich_person_search` (fallback) | 3 per URL returned (URL-only in MCP: `results[].profile` is `null`) | Only if target leaders are missing after post-filtering. |
| `enrich_work_email` | 3 deducted up front, refunded if not found | Opt-in; always async (HTTP 202) — mark `pending (async)`; delivered via `callback_url` or dashboard logs. |

**Estimate:** domain mode 2 + 2 + 40 (10 enriched teammates: `10×4`) + 80 (10 leaders via `boolean_role_search`: `10 + 10×7`) = **124 credits**; URL mode with 5 teammates ≈ 2 + 80 + 5 = **87**. Optional leader fallback: +4 per person (`enrich_person_search` 3 + `enrich_person_profile(..., use_cache="if-present")` 1), e.g. `page_size="5"` → 20. Always confirm (> 20).

Guardrails: balance check first; dedupe domains (lookups bill on null); single-page lists are flagged "first 10 only".

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote; confirm.
2. **Team histories.**
   - Domain mode: `enrich_company_lookup(company_domain=<team domain>)` → `enrich_employee_list(url=<team url>, coy_name_match="exclude", employment_status="current", enrich_profiles="enrich", page_size="<team_size>")`.
   - URL mode: `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per teammate.
3. **Target leaders.** `enrich_company_lookup(company_domain=<target>)` → `enrich_employee_list(url=<target url>, coy_name_match="exclude", boolean_role_search=<target_titles>, employment_status="current", enrich_profiles="enrich", page_size="<target_size>")`. Strictly post-filter: keep a leader only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the target URL with `ends_at == null` — same-name companies and subsidiaries must never become intro routes. Apply the same check (against the team URL) to domain-mode teammates.
   - *Fallback (opt-in):* if key leaders are missing, `enrich_person_search(current_company_profile_url=<target url>, current_role_title=<title>, page_size="5")`, then `enrich_person_profile(profile_url=<url>, use_cache="if-present")` per returned URL (+1 each, quoted first), with the same company-URL check.
   - *Bonus context:* enriched leader profiles include `people_also_viewed[]`; list any names there who are also teammates or target employees as optional, inferred adjacency (never scored).
4. **Find overlaps** for every (teammate, leader) pair:
   - **Employer overlap:** same company (match on company profile URL; fall back to exact normalized name) where date ranges intersect. Overlap months = min(end A, end B) − max(start A, start B); open-ended roles end at the run date. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label "approx (year-only)". Require ≥ 3 months. Exclude the target company itself and the teammate's own current employer.
   - **School overlap:** same school where attendance years intersect by ≥ 1 year.
   - Missing dates → keep as `unverified` and never rank it above a dated overlap.
5. **Score each route (0–100):**
   - Employer overlap: 40 + 2 per overlap month (max 60); +10 if both titles share a function keyword (e.g. both contain "Finance").
   - School overlap: 25 (+10 same degree field).
   - Recency: overlap ended ≤ 3 years ago +15, ≤ 6 years +5.
   - Target seniority: Chief/VP +10.
   Keep the best route per target leader; rank descending.
6. **Draft asks.** For each top-5 route, two blurbs:
   - *To teammate:* "You and <leader> overlapped at <company> (<start>–<end>). Would you be open to asking if they'd take a short intro? Here's a forwardable note…"
   - *Forwardable:* 2–3 sentences, the reason for reaching out, an easy out ("no worries if not").
   Double opt-in: the leader is never contacted until the teammate confirms and the leader agrees.
7. **Opt-in contact.** If `include_work_email=true`: `enrich_work_email(profile_url=<top leader>)`; it always queues (HTTP 202) → mark `pending (async)` and continue. Never quote a leader's `summary` verbatim in asks; use `headline` and `experiences[]`. Use only after the intro is accepted.
8. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date (role and school dates as returned; run date for fetches).

## Output Format

```markdown
## Warm Intro Paths → Globex — run 2026-12-15
| Rank | Target leader | Via teammate | Shared context | Overlap | Score |
|---|---|---|---|---|---|
| 1 | R. Patel, VP Finance | S. Chen | Initech (both Finance) | 2019-04 → 2021-08 (28 mo) | 95 |
| 2 | M. Russo, CRO | T. Alvarez | State University | 2010–2012 | 50 |
```

```mermaid
graph LR
  S["S. Chen (us)"] -- "Initech 2019–2021" --> R["R. Patel, VP Finance @ Globex"]
```

```json
{
  "target": "globex.com",
  "run_date": "2026-12-15",
  "routes": [
    {"rank": 1, "teammate_url": "", "leader_url": "", "type": "employer", "shared": "Initech", "overlap_start": "2019-04", "overlap_end": "2021-08", "overlap_months": 28, "verified_dates": true, "score": 95, "ask_to_teammate": "", "forwardable_note": "", "work_email_status": "not_requested | pending (async)"}
  ],
  "adjacent": [{"leader_url": "", "also_viewed": "", "source": "people_also_viewed"}],
  "credits_spent": 124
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
| No overlaps | Say "no date-verified overlaps found"; suggest widening `target_titles`; never invent a connection. |
| Null lookup | Report the 2-credit charge; ask for a profile URL. |
| Leader/teammate fails company-URL post-filter | Drop it; never route an intro through same-name or subsidiary profiles. |
| `enrich_work_email` HTTP 202 | Show "pending (async)"; `callback_url` or dashboard logs deliver it later. |
