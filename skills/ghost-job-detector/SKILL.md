---
name: ghost-job-detector
description: Audit whether a company's open LinkedIn postings reflect active team growth or stale, evergreen, or saturated listings by combining posting recency, applicant counts, job description wording, and verified 6-month headcount change. Use when asked "is this job real", "are they actually hiring", "ghost jobs at", "evergreen postings", or "which of these companies is really growing".
---

# Ghost Job Detector

Combine posting recency (`list_date`), applicant saturation (`total_applicants`, capped at `200+`), description wording, and verified 6-month net headcount change to classify each company's postings. Every classification is an **evidence-based likelihood, never proof** — a stale posting can still be a real backfill, and companies may recruit off-LinkedIn.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `companies` | Yes, unless `job_url` | — | 1–10 company domains or LinkedIn URLs |
| `job_url` | No | — | A single LinkedIn job posting URL ("is this job real?"); its company is audited and the posting is one of the sampled JDs |
| `role_keyword` | No | none | Passed as `keyword` to job search |
| `when` | No | `"anytime"` | Or `"past-month"`, `"past-week"`, `"yesterday"` |
| `sample_jobs` | No | `2` | Job descriptions fetched per company |
| `check_recent_joiners` | No | `false` | Opt-in; uses `sort_by="recently-joined"` (+50/call +10/employee) — separate confirmation |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s) | Pre-flight; confirm batches > 20 credits |
| `enrich_company_lookup` | 2/domain (charged on null) | Domain → company URL |
| `enrich_company_profile` | 1 with `use_cache="if-present"` | `search_id`, `company_size`, dated `updates[]` |
| `enrich_job_search` | 2/page (single page per call) | Open postings + `list_date` |
| `enrich_job_profile` | 2/job | `total_applicants`, `seniority_level`, `employment_type`, `job_description` |
| `enrich_employee_count` | 1 now; `at_date` snapshot 2 on Growth+ / 6 on other plans (so 3 / 7 for the pair) | 6m net headcount delta |
| `enrich_employee_list` | 3/employee + `boolean_role_search` +10/call +3/employee + `sort_by` +50/call +10/employee + `enrich_profiles="enrich"` +1/employee | Opt-in recent joiners only |

Estimate per company (URL given, 2 sampled JDs): 1 + 2 + 4 + 3 = **10 credits (Growth+)** / 1 + 2 + 4 + 7 = **14 credits (other plans)**; `+2` per domain lookup. 10 companies by domain ≈ **120 / 160**. Opt-in recent joiners: 10 + 50 + 5 × 17 = **145 worst case per company**.

Rules:
- `enrich_credit_balance()` first; quote Growth+ and other-plans totals; confirm any batch > 20 credits.
- Always pass `use_cache="if-present"` and `coy_name_match="exclude"` on `enrich_employee_count`; never mix cache policies inside one delta.
- Valid `job_type` values are hyphenated (`full-time`, `part-time`).

## Workflow

1. **Pre-flight.** `enrich_credit_balance()` → show estimate (both tiers), confirm.
2. **Single posting input.** If `job_url` is given: `enrich_job_profile(url="<job_url>")` first (2 credits, counts as one sampled JD), read the hiring company's LinkedIn URL from the job's `company` object, and audit that company (ask for the company URL if it is missing).
3. **Resolve domains.** `enrich_company_lookup(company_domain="<domain>", enrich_profile="skip")` → company URL.
4. **Profile.** `enrich_company_profile(url="<company_url>", use_cache="if-present")` → `search_id`, `company_size`, dated `updates[]`.
5. **Postings.** `enrich_job_search(search_id="<search_id>", when="<when>", keyword="<role_keyword>")` — single page; show `"10+"` when `next_page_no` is present; retry once on HTTP 503; parse ISO `list_date` into age in days. On 0 postings report `"0 LinkedIn postings in <when> (may recruit off-LinkedIn)"`.
6. **Sample JDs.** For up to `sample_jobs` postings (oldest and newest first): `enrich_job_profile(url="<job_url>")`.
   - Render `total_applicants == 200` as `"200+"` (LinkedIn cap).
   - Read `seniority_level` and `employment_type`.
   - `job_description` arrives as HTML or Markdown: strip HTML tags (`<br/>`, `<ul>`, `<li>`, `<strong>`, `<p>`) and Markdown markers (`**`, `__`, leading `* ` / `- ` bullets, `#` headings), then look for `"evergreen"`, `"pipeline"`, `"talent pool"`, or "future opportunities" wording.
   - Ignore `job_functions` and `apply_url`.
7. **Headcount delta.**
   - `enrich_employee_count(url="<company_url>", use_cache="if-present", coy_name_match="exclude")`
   - `enrich_employee_count(url="<company_url>", use_cache="if-present", coy_name_match="exclude", at_date="<YYYY-MM-DD 6 months ago>")`
8. **Opt-in recent joiners** (only with `check_recent_joiners=true` and a separate confirmation after quoting 145 credits):
   `enrich_employee_list(url="<company_url>", coy_name_match="exclude", employment_status="current", sort_by="recently-joined", boolean_role_search="<role_keyword>", enrich_profiles="enrich", page_size="5")`
   Post-filter strictly: keep only profiles whose `experiences[]` has normalized `company_linkedin_profile_url` matching the company with `ends_at == null`; report recent `starts_at` dates as evidence of real hiring.
9. **Classify** (likelihood, not proof):
   - **LIKELY ACTIVE HIRING** — freshest `list_date` ≤ 14 days AND positive 6m headcount delta.
   - **MIXED / COMPETITIVE** — `200+` applicants OR flat headcount with fresh postings.
   - **EVERGREEN / STALLED SIGNAL** — oldest relevant `list_date` > 45–60 days AND flat/negative 6m delta, or evergreen/pipeline wording. Always state caveats: replacement backfills, reposting cadence, off-LinkedIn sourcing.
   - **NO LINKEDIN POSTINGS (insufficient data)** — 0 postings returned for `when` (or no `search_id`). No posting signal to classify; report the 6m headcount delta alone and note the company may recruit off-LinkedIn. Never label a 0-posting company MIXED or EVERGREEN. Headcount can also lag announced layoffs.

## Output Format

```
Ghost job audit — api_date 2026-12-16 (likelihood, not proof)
| Company | Postings (when) | Freshest / oldest | Applicants | JD wording | 6m Δ headcount | Signal |
|---|---|---|---|---|---|---|
| acme.example | 10+ (anytime) | 3d / 92d | 200+ | "talent pool" | −4% | EVERGREEN / STALLED SIGNAL |
| globex.example | 4 (past-month) | 2d / 12d | 37 | — | +9% | LIKELY ACTIVE HIRING |
| initech.example | 0 LinkedIn postings in past-month (may recruit off-LinkedIn) | — | — | — | +1% | NO LINKEDIN POSTINGS (insufficient data) |

Caveats: stale postings can be real backfills; applicant counts cap at 200+.
Credits: ~10/company (Growth+) / ~14/company (other plans)
```

## Error Handling

- **Domain lookup null**: report `company not resolved` (2 credits spent); skip that company.
- **Missing `search_id`**: skip job search; classify as `NO LINKEDIN POSTINGS (insufficient data)` and report headcount only.
- **`job_url` 404**: posting closed or invalid; ask for the company instead.
- **`enrich_job_search` HTTP 503**: retry once; then report `postings unavailable`.
- **`enrich_job_profile` 404**: posting closed; drop from the sample and note it.
- **`enrich_employee_count` HTTP 400 / null or `at_date` not on plan**: classify on postings only and mark `headcount unknown`.
- **Insufficient credits**: reduce `sample_jobs` to 1 or trim the company list and re-quote.
