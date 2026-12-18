---
name: ic-memo-builder
description: Builds a structured single-company Investment Committee brief — verified round history and cleaned investor syndicate, 3-point headcount curve, founder backgrounds with an opt-in deep founder track-record check (prior-employer scale and verified exits), hiring pulse with sampled job requirements, and a 3-peer LinkedIn-similar benchmark. Use when a VC asks for an "IC memo", "deal brief", "partner meeting prep", "15-minute brief on acme.example", "founder diligence", or "team diligence on this startup".
---

# IC Memo Builder

Turn one company into a 15-minute partner-meeting brief using only verified API data: rounds and investors, headcount trajectory, leadership backgrounds, what they are hiring for, and how they compare to three peers.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain (e.g. `acme.example`) or LinkedIn company URL. |
| `founder_titles` | No | `'Founder OR "Co-founder" OR CEO OR CTO OR "Chief"'` | `boolean_role_search` for leadership. |
| `page_size` | No | `"5"` | Leadership profiles to pull; `"3"` to cut cost. |
| `sample_jobs` | No | `1` | Job descriptions to sample. |
| `max_peers` | No | `3` | Peers from `similar_companies[]`. |
| `include_email` | No | `false` | Opt-in `enrich_work_email` for leadership. |
| `deep_founders` | No | `false` | Opt-in founder track-record check: prior-employer scale and verified exits (3 credits per prior employer). |
| `max_prior_employers` | No | `2` per leader | Prior employers checked when `deep_founders=true`. |
| `claims` | No | none | Founder claims to check when `deep_founders=true` (e.g. "sold previous company to Globex"). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per run |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s) | 1 |
| `enrich_company_lookup(enrich_profile="skip")` | 2 (charged even on null) | 2 if domain input |
| `enrich_company_profile` (4 flags + `use_cache="if-present"`) | 1 base + 1 each for `categories`, `funding_data`, `acquisitions`, `extra` | ≤ 5 |
| `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` | 1 now; `at_date` 2 on Growth+ / 6 on other plans | 1 + 2 + 2 = 5 (Growth+) / 1 + 6 + 6 = 13 (other) |
| `enrich_employee_list(coy_name_match="exclude", boolean_role_search=<query>, enrich_profiles="enrich")` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `+1`/employee | ≤ 45 at `page_size="5"` / 31 at `"3"` |
| `enrich_job_search` | 2 per page (single page per call) | 2 |
| `enrich_job_profile` | 2 per job | 2 × `sample_jobs` |
| `enrich_company_profile(funding_data="include", extra="include", use_cache="if-present")` (peers) | 3 | 3 × `max_peers` = 9 |
| `enrich_company_profile(acquisitions="include", extra="include", use_cache="if-present")` (prior employers, `deep_founders=true` only) | 3 | 3 × prior employers (opt-in) |
| `enrich_work_email` | 3 up front, refunded if not found; async (HTTP 202) | opt-in |

- **Estimate (domain input, `page_size="5"`, 3 peers, 1 JD):** `2 + 5 + 5/13 + 45 + 2 + 2 + 9` = **70 credits (Growth+) / 78 credits (other plans)**; with `page_size="3"` ≈ **56 / 64**; a LinkedIn URL input skips the 2-credit lookup. `deep_founders=true` adds **3 per prior employer** (e.g. 5 leaders × 2 = +30). Quote both plan tiers when the plan is unknown. Mandatory pre-flight and confirmation (> 20 credits).

## Workflow

1. `enrich_credit_balance()`; quote the estimate; confirm.
2. If `company` is a domain: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")`. Null → stop and ask for the LinkedIn URL (do not retry).
3. **Company profile:** `enrich_company_profile(url=<url>, categories="include", funding_data="include", acquisitions="include", extra="include", use_cache="if-present")`. Extract:
   - Total raised = `extra.total_funding_amount` first; else sum non-null `money_raised` labelled `"partial (N undisclosed rounds)"`.
   - Round history strictly from `funding_data[]` (count rounds from entries, not `extra.number_of_funding_rounds`). Clean each `investor_list[]`: strip every Unicode format character (general category `Cf` — e.g. U+200E/U+200F bidi marks and U+FEFF, all seen live); map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`); drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `Private Limited`, `LLC`, `LP`) only when the stripped base key collides with another name in the same round (so `Bain Capital` and `Bain Capital Ventures` are never merged by default); dedupe investors within each round; then collapse duplicate rounds dated within 45 days of each other that share an identical cleaned investor set (keep the earlier record, count it once). Type `organization` → `firm`, `person` → `angel`, `null` → `unknown`.
   - `acquisitions.acquired[]` — empty → `"no acquisition data on file"` (never `0`); `acquisitions.acquired_by` is a scalar or `null`.
   - `affiliated_companies[].link`, dated `updates[]` (via `posted_on`), `similar_companies[].link` (not `.url`), and `search_id`.
4. **3-point headcount curve:** `enrich_employee_count(url=<url>, use_cache="if-present", coy_name_match="exclude")` for now; then `enrich_employee_count(url=<url>, at_date=<today − 6 months>, use_cache="if-present", coy_name_match="exclude")` and `enrich_employee_count(url=<url>, at_date=<today − 12 months>, use_cache="if-present", coy_name_match="exclude")`. Same cache policy for all three; report 0–6m and 6–12m growth.
5. **Founders & leadership:** `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<founder_titles>, enrich_profiles="enrich", page_size="5")` (or `page_size="3"`). Strictly post-filter: keep a profile only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the company URL with `ends_at == null`. Summarize prior `experiences[]` (company, title, years) cleanly; never quote `summary` verbatim; label `activities[]` `undated (age unknown)`; clamp future year-only `ends_at` to today (`"approx (year-only)"`). Use the enriched list profiles directly — do not re-fetch leaders with `enrich_person_profile`.
6. **Hiring pulse:** `enrich_job_search(search_id=<search_id>, when="past-month")` — single page; `"10+"` when `next_page_no` present; retry once on 503; `0` → `"may recruit off-LinkedIn"`. Sample up to `sample_jobs` newest via `enrich_job_profile(url=<job url>)`: strip raw HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) from `job_description`, render `total_applicants == 200` as `"200+"`, ignore `job_functions` and `apply_url`; extract requirements.
7. **Peer comps (LinkedIn-similar peers, not curated comps):** up to `max_peers` from `similar_companies[].link`: `enrich_company_profile(url=<peer link>, funding_data="include", extra="include", use_cache="if-present")` for size, HQ, `extra.total_funding_amount`, latest round.
8. **Deep founders (opt-in `deep_founders=true`):** for each kept leader pick up to `max_prior_employers` prior `experiences[]` entries where they held a Founder/C-level/VP title or that a `claims` entry names, and call `enrich_company_profile(url=<prior company_linkedin_profile_url>, acquisitions="include", extra="include", use_cache="if-present")` once per distinct prior employer. Record prior-company scale from `company_size_on_linkedin` (prefer it) or the `company_size` bucket.
   - **Exit status — only two labels:** `verified` when the prior employer shows a non-null `acquisitions.acquired_by` or an IPO/exit record (`extra.ipo_status`) dated after the founder's start there; otherwise `not on file`. Acquisition and exit fields are empty for most companies live, so absence is never evidence against a claim — never label a claim false, and never upgrade `not on file` to `verified`. Exit status is reported, not scored.
   - **Track-record rubric (show evidence, /14):** career progression — rising seniority and avg role ≥ 2 years (0–3); domain years in the same industry (0–3); prior founding experience (0–3); prior company scale — largest `company_size_on_linkedin` (0–3); market-relevant `activities[]` (0–2). Flag tenure overlaps, unexplained gaps > 12 months, and Founder titles at companies with no LinkedIn profile.
9. Opt-in `include_email=true`: `enrich_work_email(profile_url=<leader url>)` → `pending (async)`.
10. Never invent growth rates, ARR, valuation multiples, or thesis claims not present in API responses; label open questions for the partner instead.

## Output Format

```markdown
# IC Brief — Acme (acme.example) — as of 2026-12-16
Credits: quoted 70 (Growth+) / 78 (other), spent N

## Snapshot
HQ · founded · industry/categories · total raised (extra.total_funding_amount) · acquired_by: null · acquisitions: no acquisition data on file

## Round History
| Date | Round | Amount (USD) | Investors (type) |
|---|---|---|---|
| 2025-04-02 | series_a | $12,000,000 | Example Ventures (firm), Jane Example (angel) |

## Headcount Curve
| 12m ago | 6m ago | Now | 6–12m growth | 0–6m growth |
|---|---|---|---|---|

## Founders & Leadership
| Name | Title | Prior roles (experiences[]) | Profile |
|---|---|---|---|

## Founder Track Record (only when deep_founders=true)
| Founder | Prior company | Size (company_size_on_linkedin) | Claim | Exit status (verified / not on file) | Rubric /14 |
|---|---|---|---|---|---|

## Hiring Pulse
Open roles past-month: N (or 10+) · sampled JD requirements (HTML stripped) · applicants: 200+

## Peer Benchmark — LinkedIn-similar peers (not curated comps)
| Peer | HQ | Size | Total raised | Latest round |
|---|---|---|---|---|

## Open Questions for the Partner
(data gaps only — no invented metrics)
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return completed sections with credits spent. |
| 404 / null lookup | Stop; ask for the LinkedIn company URL. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; mark the section "unavailable". |
| Empty `funding_data[]` | "No funding on file"; do not guess rounds. |
| Empty `acquisitions.acquired` | `"no acquisition data on file"`. |
| `at_date` count missing | Show "n/a"; never interpolate. |
| No leader passes the post-filter | "No current leadership found"; do not keep same-name noise. |
| 0 job postings | `"0 LinkedIn postings in past-month (may recruit off-LinkedIn)"`. |
| Fewer than `max_peers` in `similar_companies[]` | Benchmark the ones available and note it. |
| Prior employer has no exit/acquisition data (`deep_founders`) | `not on file` — never treat absence as evidence against a claim. |
| `enrich_work_email` HTTP 202 | `pending (async)`. |
