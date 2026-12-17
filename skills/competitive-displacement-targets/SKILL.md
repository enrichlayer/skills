---
name: competitive-displacement-targets
description: Ranks target accounts by vendor-switch window from dated signals — new functional leaders and competitor alumni among user-supplied contact profiles, plus migration or competitor language in the account's own posts, with the incumbent checked against the company's product and technology lists. Use for "displacement targets", "rip-and-replace prospects", "accounts likely to switch vendors", or "competitive takeout list".
---

# Competitive Displacement Targets

Rank target accounts by how open they likely are to replacing an incumbent vendor right now, using only dated, verifiable leadership, alumni, and migration signals.

On v3 this is a reduced version: there is no employee list, person search, role lookup or job search yet, so the skill cannot discover new leaders, competitor alumni or job postings on its own. Leaders and alumni come from contact profile URLs the user supplies (CRM or CSV export); migration language comes from the account's own posts, and `jobs.count` is shown as hiring context only.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | Target company domains or company profile URLs (cap 10 per run). |
| `competitors` | Yes | — | 1–3 incumbent vendor domains or company profile URLs (resolved once, free). |
| `buyer_function` | Yes | — | Function that owns the purchase (e.g. `Security`, `Data`, `Marketing`). |
| `contacts` | No | — | Person profile URLs at each account, from a CRM or CSV export. Needed for Signals A and B; without them those signals are "not checked". |
| `leader_titles` | No | derived | Title words matched locally against `experience[].title`, e.g. `VP Security`, `Head of Security`, `CISO`. |
| `migration_keywords` | No | `migration`, `replace`, `consolidate` | Plus competitor names. |
| `lookback_days` | No | `90` | Window for new hires and posts. |
| `max_profiles_per_account` | No | `5` | Cap on supplied profiles looked up per account. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `search_company_logos` | 0 | Account and competitor domain → `linkedinUrl`, `companyName` (keep the match whose `domain.resolved` equals the domain). |
| `get_company_profile` | 1 base; `activities` 0; +9 if fetched live | Account `jobs.count`, `products.items[]`, `technologies.items[]`, `headcountGrowthMetrics`, 10 newest posts. |
| `get_company_posts` | 0 | Signal C: the account's post archive in the lookback window. |
| `get_person_profile` | 1 base; +9 if fetched live | Signals A and B: current role, `startDate`, past employers for each supplied contact. |

**Estimate (stored copies):** per account 1 company profile + 1 per supplied contact profile. With 5 contacts: **6 credits per account**; 5 accounts × 5 contacts = **30 credits**. Without contacts: 1 credit per account (Signal C and incumbent check only). Domain resolution and post archives are free; 404s and errors are free.

**Worst case:** +9 for every profile that must be fetched live (not looked up in the last 30 days, or a small `maxAgeSeconds`): 60 per account with 5 contacts, 300 for the 5-account example.

Guardrails: there is no credit-balance tool. Quote the estimate (stored copy and worst case) and wait for confirmation before more than five paid calls or above 20 credits. Dedupe domains and profile URLs before calling. Report the actual total as the sum of `creditCost` across all answers.

## Workflow

1. **Estimate.** Count accounts and supplied profiles; quote the stored-copy estimate and the live-fetch worst case; wait for confirmation when above 20 credits or five paid calls. Say up front: "Finding new leaders, competitor alumni and job postings by search is not available on v3 yet; Signals A and B use the contact profiles you supply, and Signal C reads the account's own posts."
2. **Resolve accounts.** `search_company_logos(q=<domain>)` (free); keep `linkedinUrl` and `companyName` from the match whose `domain.resolved` equals the domain. Skip when a company URL is given. No match → "not found", no paid call.
3. **Resolve competitors** once: `search_company_logos(q=<competitor domain>)`; keep `linkedinUrl` and `companyName`.
4. **Account profile.** `get_company_profile(url=<account url>, activities="include")`. Record:
   - Incumbent check (context, not scored): competitor name in `products.items[].name` (with its `status`) or `technologies.items[].name`. Absent means "not on file", not "not a customer".
   - `jobs.count` as hiring context. It gives no titles or descriptions; 0 means none listed on the profile.
   - `headcountGrowthMetrics.trend` and `annualGrowthRate` as context.
5. **Signal A — new functional leader (supplied contacts only).** For each supplied URL, up to `max_profiles_per_account`: `get_person_profile(profile=<url>)`. Keep the profile only if `experience[]` has an entry with no `endDate` whose normalized `company.url` equals the account URL (drops same-name companies and subsidiaries). It is a leader when that entry's `title` matches `leader_titles`, or its `jobFunction` matches `buyer_function` with `isDecisionMaker` true. Days in role = run date − `startDate`; `YYYY-MM` uses the 1st of the month and `date_precision: "month"`; `YYYY` only → "start year only", not scored.
6. **Signal B — competitor alumni (same profiles, no extra calls).** In each kept profile, look for an `experience[]` entry whose `company.url` equals a competitor URL with an `endDate` on or before the current role's `startDate`. Record `joined_target` = the current role's `startDate`.
7. **Signal C — migration language in posts.** `get_company_posts(url=<account url>, page=1, pageSize=50)` (free); read the next page only while the oldest post on the page is still inside the lookback window. Match `title` against `migration_keywords` and competitor names; capture a ≤ 20-word quote with `publishedDate` and `url`. Job postings are not available on v3 yet; do not infer them from `jobs.count` or from posts.
8. **Score (0–100):**
   - A: new leader ≤ 30 days → 40, ≤ 60 → 30, ≤ 90 → 20.
   - B: each competitor alumnus in a relevant function → 15, or 10 if they joined before `lookback_days` (max 30).
   - C: post in window naming the competitor or using migration wording → 30; such a post older than the window but within 365 days → 10.
   Window: ≥ 60 Open now, 30–59 Opening, < 30 Monitor. Signals not checked (no contacts supplied) score 0 and are labeled "not checked", not "none found".
9. **Explain the window.** One sentence per account citing the signals and their dates. Never fabricate signals, people or postings; stamp every claim with `startDate`, `publishedDate` or `meta.updatedAt`.

## Output Format

```markdown
## Displacement Targets — vs. <competitor> — run 2026-12-15
| Rank | Account | Score | Window | New leader (start) | Competitor alumni | Migration evidence (post) | Incumbent on file | Open jobs |
|---|---|---|---|---|---|---|---|---|
| 1 | acme.example | 85 | Open now | VP Security, 2026-11-03 (42d) | 1 (ex-<competitor>, joined 2026-10) | "migrating off our legacy SIEM" — 2026-12-04 | yes (products) | 12 |
```

```mermaid
flowchart LR
  A[New leader ≤ 90d in supplied contacts] --> W{Switch window}
  B[Competitor alumni in supplied contacts] --> W
  C[Migration language in company posts] --> W
```

```json
{
  "account": "acme.example",
  "run_date": "2026-12-15",
  "signals": {
    "new_leader": {"profile_url": "", "fullName": "", "title": "", "startDate": "2026-11-03", "days_in_role": 42, "date_precision": "day"},
    "competitor_alumni": [{"profile_url": "", "competitor": "", "joined_target": "2026-10"}],
    "migration_evidence": [{"post_url": "", "quote": "", "publishedDate": "2026-12-04"}]
  },
  "context": {"incumbent_on_file": "products", "jobs_count": 12, "headcount_trend": "", "company_updatedAt": ""},
  "not_available_on_v3": ["leader and alumni discovery by search", "job postings"],
  "score": 85,
  "window": "Open now",
  "credits_estimate": 6,
  "credits_spent": 6
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed URL or domain) — fix the input or skip that item and note it. Not charged. |
| 401 | Bad or missing API key — stop; ask the user to reconnect. |
| 403 | Out of credits or no access — stop, return scored accounts so far with the summed `creditCost`. |
| 404 | Company or profile not found — free; skip that item and note it. |
| 409 | Fresh copy unavailable and stored copy older than `maxAgeSeconds` — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`, and label the data with its age. Not charged. |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once, then mark the signal "unavailable" (not "absent"). |
| No domain match / empty posts | Signal recorded as "none found"; no guessed companies, people or dates. |
| No contacts supplied | Signals A and B "not checked"; say person search is not available on v3 yet and ask for profile URLs. Do not guess URLs. |
| Profile fails company-URL check | Drop it (left the account, same-name company or subsidiary). |
| Missing or year-only `startDate` | Exclude from Signal A scoring; list as "start date not returned" or "start year only". |
