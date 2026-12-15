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
| `competitors` | Yes | — | 1–3 incumbent vendor company names. |
| `buyer_function` | Yes | — | Function that owns the purchase (e.g. `Security`, `Data`, `Marketing`). |
| `leader_titles` | No | derived | Boolean title query, e.g. `"VP Security" OR "Head of Security" OR CISO`. |
| `migration_keywords` | No | `migration`, `replace`, `consolidate` | Plus competitor names. |
| `lookback_days` | No | `90` | Window for new hires. |
| `max_alumni_urls` | No | `10` | Cap for `enrich_person_search` per competitor. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null match) | Domain → profile, `url`, `search_id`. |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles="enrich"` (`+1`/employee) — single page; `page_size` ≤ 10 with `enrich_profiles="enrich"` | Signal A: recently joined leaders. |
| `enrich_person_search` | 3 per URL returned (URLs only in MCP) | Signal B: competitor alumni who started a new role recently. |
| `enrich_person_profile` | 1 base (+1 with `use_cache="if-recent"`) | Confirm the alumnus's current employer and start date. |
| `enrich_job_search` | 2 per request (single page) | Signal C: postings with migration language. |
| `enrich_job_profile` | 2 | Confirm migration/competitor wording in a description. |

**Estimate:** per account lookup 3 (`enrich_profile="enrich"`) + leaders list ≤ 145 (5 leaders: `10 + 50 + 5×(3 + 3 + 10 + 1)`) + job search 2 + 1 job profile 2 ≈ **152**; plus per competitor alumni search 30 + 10 profiles 10–20 ≈ **40–50**. Example: 5 accounts × 1 competitor ≈ 800–810 credits. `sort_by` drives most of the cost; it is required here because Signal A is specifically *recent* leader hires.

Guardrails: check `enrich_credit_balance` first; quote the estimate and confirm any batch over 20 credits; dedupe domains because `enrich_company_lookup` bills on null; report "first page only" for full single-page results from `enrich_employee_list` and `enrich_job_search`.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; compute and quote the estimate; wait for confirmation if > 20 credits.
2. **Resolve accounts.** `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")`; keep `url`, `name`, `search_id`.
3. **Signal A — new functional leader.** `enrich_employee_list(url=<company url>, boolean_role_search=<leader_titles>, employment_status="current", sort_by="recently-joined", enrich_profiles="enrich", page_size="5")`. For each profile, find the current experience matching the title and read `starts_at`. Qualifies if run date − `starts_at` ≤ `lookback_days`. When only month/year is returned, use the 1st of the month and mark `date_precision: "month"`.
4. **Signal B — competitor alumni inside targets.** Per competitor: `enrich_person_search(past_company_name=<competitor>, current_role_after=<run date − lookback_days, YYYY-MM-DD>, page_size="<max_alumni_urls>")`. Then `enrich_person_profile(profile_url=<url>)` for each URL; keep only people whose current employer matches a target account and whose competitor experience has an `ends_at` before the current role's `starts_at`.
5. **Signal C — migration language.** `enrich_job_search(search_id=<id>, keyword=<competitor or migration keyword>, when="past-month")`. For the top posting, `enrich_job_profile(url=<job url>)`; confirm the description names the competitor or uses migration/replacement wording and capture a ≤ 20-word quote.
6. **Score (0–100):**
   - A: new leader ≤ 30 days → 40, ≤ 60 → 30, ≤ 90 → 20.
   - B: each competitor alumnus in a relevant function → 15 (max 30).
   - C: confirmed migration/competitor mention → 30; title-only keyword match → 10.
   Window: ≥ 60 Open now, 30–59 Opening, < 30 Monitor.
7. **Explain the window.** One sentence per account citing the signals and their dates. Never fabricate signals or fields; stamp every claim with its API date.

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
    "migration_evidence": [{"job_url": "", "quote": "", "posted_on": "2026-12-04"}]
  },
  "score": 85,
  "window": "Open now",
  "credits_spent": 152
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
| Missing `starts_at` | Exclude from Signal A; list as "start date not returned". |
