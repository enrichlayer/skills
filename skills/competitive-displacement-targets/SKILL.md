---
name: competitive-displacement-targets
description: Spots vendor-switch windows across target accounts by combining three dated signals — new functional leaders, competitor alumni joining the account, and migration or replacement language in job postings. Use for "displacement targets", "rip-and-replace prospects", "accounts likely to switch vendors", or "competitive takeout list".
---

# Competitive Displacement Targets

Rank target accounts by how open they likely are to replacing an incumbent vendor right now, using only dated, verifiable leadership, alumni, and hiring signals.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `accounts` | Yes | — | Target company domains (cap 10 per run). |
| `competitors` | Yes | — | 1–3 incumbent vendor domains or LinkedIn company URLs (resolved once to company URLs). |
| `buyer_function` | Yes | — | Function that owns the purchase (e.g. `Security`, `Data`, `Marketing`). |
| `leader_titles` | No | derived | Boolean title query, e.g. `"VP Security" OR "Head of Security" OR CISO`. |
| `migration_keywords` | No | `migration`, `replace`, `consolidate` | Plus competitor names. |
| `lookback_days` | No | `90` | Window for new hires. |
| `max_alumni_urls` | No | `3` | Cap for `enrich_person_search` per account × competitor. |
| `allow_recency_sort` | No | `false` | Opt-in `sort_by="recently-joined"` re-run for Signal A (+100 per account) when the unsorted page fills. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Account domain → profile, `url`, `search_id`; competitor domains use `enrich_profile="skip"` (2). |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee); opt-in `sort_by` adds `+50`/call, `+10`/employee — single page; `page_size` ≤ 10 with `enrich_profiles="enrich"` | Signal A: functional leaders (filter `starts_at` locally). |
| `enrich_person_search` | 3 per URL returned, 0 when empty (URLs only in MCP: `results[].profile` is `null`) | Signal B: competitor alumni currently at one target account. |
| `enrich_person_profile` | 1 each with `use_cache="if-present"` (2 with `if-recent`) — budget one per returned search URL | Confirm the alumnus's current employer and start date. |
| `enrich_job_search` | 2 per request (single page, up to 10 jobs; retry once on 503) | Signal C: postings with migration language. |
| `enrich_job_profile` | 2 | Read `job_description`, `seniority_level`, `total_applicants` for migration/competitor wording (`job_functions` is often `[]` and `apply_url` often `null` — ignore both). |

**Estimate:** per account lookup 3 (`enrich_profile="enrich"`) + unsorted leaders list ≤ 45 (5 leaders: `10 + 5×(3 + 3 + 1)`) + job search 2 + 1 job profile 2 = **52**, plus per account × competitor alumni search ≤ 9 (3 URLs) + 3 follow-up `enrich_person_profile(..., use_cache="if-present")` = ≤ 12 (0 when the search is empty) → **~55–65 credits per account** with one competitor; +2 once per competitor domain lookup. Example: 5 accounts × 1 competitor ≈ 280–325 credits. The opt-in `sort_by` re-run adds up to 100 per account and is quoted separately.

Guardrails: check `enrich_credit_balance` first; quote the estimate and confirm any batch over 20 credits; dedupe domains because `enrich_company_lookup` bills on null; report "first page only" for full single-page results from `enrich_employee_list` and `enrich_job_search`.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; compute and quote the estimate; wait for confirmation if > 20 credits.
2. **Resolve accounts.** `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`; keep `url`, `name`, `search_id`.
3. **Resolve competitors** once: `enrich_company_lookup(company_domain=<competitor domain>, enrich_profile="skip")` (skip when a LinkedIn URL is given).
4. **Signal A — new functional leader.** `enrich_employee_list(url=<company url>, coy_name_match="exclude", boolean_role_search=<leader_titles>, employment_status="current", enrich_profiles="enrich", page_size="5")` — unsorted; a narrow title query usually returns every matching leader. Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the account URL with `ends_at == null` (drops same-name companies and subsidiaries). From that entry read the title and `starts_at`, and filter locally: qualifies if run date − `starts_at` ≤ `lookback_days`. When only month/year is returned, use the 1st of the month and mark `date_precision: "month"`. Only if the unsorted page comes back full (5 results) with no qualifying leader, offer a `sort_by="recently-joined"` re-run (+100) and run it only with `allow_recency_sort=true` or explicit confirmation.
5. **Signal B — competitor alumni inside each target.** Per account × competitor: `enrich_person_search(past_company_profile_url=<competitor_url>, current_company_profile_url=<account_url>, page_size="3")` — targeted, and empty searches cost 0. Search results are URL-only, so call `enrich_person_profile(profile_url=<url>, use_cache="if-present")` for each URL (+1 each, budgeted); keep only people whose current (`ends_at == null`) experience matches the account URL and whose competitor experience ended before the current role's `starts_at`. Record `joined_target` = that `starts_at`; alumni who joined within `lookback_days` score higher.
6. **Signal C — migration language.** `enrich_job_search(search_id=<id>, keyword=<competitor or migration keyword>, when="past-month")`; retry once on HTTP 503. For the top posting, `enrich_job_profile(url=<job url>)`; parse vendor/stack evidence from `job_description` only (confirm it names the competitor or uses migration/replacement wording and capture a ≤ 20-word quote), and record `seniority_level` and `total_applicants` as context. Do not rely on `job_functions` (often `[]`) or `apply_url` (often `null`). `list_date` is an ISO `"YYYY-MM-DD"` string.
7. **Score (0–100):**
   - A: new leader ≤ 30 days → 40, ≤ 60 → 30, ≤ 90 → 20.
   - B: each competitor alumnus in a relevant function → 15, or 10 if they joined before `lookback_days` (max 30).
   - C: confirmed migration/competitor mention → 30; title-only keyword match → 10.
   Window: ≥ 60 Open now, 30–59 Opening, < 30 Monitor.
8. **Explain the window.** One sentence per account citing the signals and their dates. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

```markdown
## Displacement Targets — vs. <competitor> — run 2026-12-15
| Rank | Account | Score | Window | New leader (start) | Competitor alumni | Migration evidence |
|---|---|---|---|---|---|---|
| 1 | acme.com | 85 | Open now | VP Security, 2026-11-03 (42d) | 1 (ex-<competitor>, joined 2026-10) | "migrating off legacy SIEM" — posted 2026-12-04 |
```

```mermaid
flowchart LR
  A[New leader ≤ 90d] --> W{Switch window}
  B[Competitor alumni joined] --> W
  C[Migration language in jobs] --> W
```

```json
{
  "account": "acme.com",
  "run_date": "2026-12-15",
  "signals": {
    "new_leader": {"name": "", "title": "", "starts_at": "2026-11-03", "days_in_role": 42, "date_precision": "day"},
    "competitor_alumni": [{"profile_url": "", "competitor": "", "joined_target": "2026-10"}],
    "migration_evidence": [{"job_url": "", "quote": "", "posted_on": "2026-12-04", "seniority_level": "", "total_applicants": null}]
  },
  "score": 85,
  "window": "Open now",
  "credits_spent": 58
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Bad or missing API key — stop; ask the user to reconnect. |
| 403 | Out of credits — stop, return scored accounts so far with spend. |
| 404 | Profile/company/job not found — skip that item, note it. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once, then mark the signal "unavailable" (not "absent"). |
| Null lookup / empty list | Signal recorded as "none found"; no guessed people or dates. |
| Profile fails company-URL post-filter | Drop it (same-name/subsidiary noise). |
| Empty `job_functions` / null `apply_url` | Expected — ignore; rely on `job_description`. |
| Unsorted Signal A page full, no recent leader | Offer the opt-in `sort_by="recently-joined"` re-run (+100); never run it silently. |
| Combined `past_company_profile_url` + `current_company_profile_url` search rejected | Re-run with `past_company_profile_url` only, `page_size="3"`, and keep profiles currently at the account. |
| Missing `starts_at` | Exclude from Signal A; list as "start date not returned". |
