---
name: pe-addon-sourcing
description: Sources mature, privately held companies with no VC funding on file (or low funding) as PE add-on or search-fund buyout targets — filters by founding year, size, and HQ country, drops companies with a recorded acquirer or sponsor/parent ownership evidence, confirms steady 12-month headcount, and checks long-tenured founder/owner evidence for the top targets. Use when asked for "add-on targets", "bootstrapped acquisition targets", "search fund deal flow", or "founder-owned companies to buy".
---

# PE Add-on Sourcing

Find established private companies with no VC funding on file (or only small rounds) and no acquirer or parent on file, then confirm their workforce has been stable or growing over the last year and look for a long-tenured founder/owner — the profile of a durable, possibly founder-owned buyout or add-on target. Acquisition fields are sparse live and PE-owned companies have no VC rounds, so "no funding on file" never proves a company is bootstrapped or independent.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `industry` | Yes | — | Maps to `industry`. |
| `country` | Yes | — | ISO alpha-2. |
| `region` | No | — | State/region filter. |
| `founded_before_year` | No | `"2016"` | Maturity floor. |
| `employee_count_min` | No | `"25"` | Size floor. |
| `employee_count_max` | No | `"250"` | Size ceiling. |
| `max_funding_usd` | No | `"2000000"` | Max disclosed outside funding; `"0"` = no funding on file. |
| `max_companies` | No | `"10"` | `page_size` (≤ 25). |
| `max_headcount_checks` | No | `5` | Surviving targets to check 12m headcount for. |
| `ownership_check_top_n` | No | `3` | Top targets checked for long-tenured founder/owner evidence (primary ownership check; `0` to skip). |
| `find_email` | No | `false` | Opt-in `enrich_work_email` for owners found in the ownership check. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | Per run |
|---|---|---|
| `enrich_credit_balance` | 0 (lags 5–30s) | 1 |
| `enrich_company_search(enrich_profiles="enrich")` | 3 per URL + 1 per enriched result | 4 × C |
| `enrich_company_profile(funding_data="include", acquisitions="include", extra="include", use_cache="if-present")` | 1 + 1 + 1 + 1 = 4 | 4 × H (H = results whose HQ is in `country`, ≤ C) |
| `enrich_employee_count(use_cache="if-present", coy_name_match="exclude")` | 1 now; `at_date` 2 on Growth+ / 6 on other plans | 3 (Growth+) / 7 (other) × `max_headcount_checks` |
| `enrich_employee_list(coy_name_match="exclude", boolean_role_search=<query>, enrich_profiles="enrich", page_size="3")` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `+1`/employee | ≤ 31 × `ownership_check_top_n` (93 at the default 3) |
| `enrich_work_email` | 3 up front, refunded if not found; async (HTTP 202) | opt-in |

- **Estimate (10 companies, 5 headcount checks, ownership check on top 3):** `40 + ≤40 + 15/35 + ≤93` = **≤ 188 credits (Growth+) / ≤ 208 credits (other plans)**; without the ownership check (`ownership_check_top_n=0`) **95 / 115** (about 9.5–11.5 per target). Off-HQ results are dropped before verification, so real runs often cost less. Quote both plan tiers when unknown. Mandatory pre-flight and confirmation (> 20 credits).

## Workflow

1. `enrich_credit_balance()`; quote the estimate; confirm.
2. `enrich_company_search(type="PRIVATELY_HELD", founded_before_year="2016", employee_count_min="25", employee_count_max="250", country=<country>, region=<region>, industry=<industry>, page_size="10", enrich_profiles="enrich")` — substitute the user's values, always as quoted strings; omit `region` if not given. Record `total_result_count`.
   - **HQ filter (0 extra credits):** search `country` matches any office. Drop results whose enriched `profile.hq.country` differs from `country` before verification; list them as "HQ outside <country>".
3. **Verify each HQ-matched company** with `enrich_company_profile(url=<url>, funding_data="include", acquisitions="include", extra="include", use_cache="if-present")`:
   - **Drop** if `acquisitions.acquired_by` is non-null (scalar) — acquirer on file. A `null` `acquired_by` means **"not on file"**, not "independent" (acquisition data was empty on every profile tested live).
   - **Ownership evidence (0 extra credits):** scan `description` and `affiliated_companies[]` (names and `/company/` links) for "portfolio company of", "part of", "a subsidiary of", "a division of", "backed by", or a parent/sponsor name. Any hit → exclude with reason "sponsor/parent ownership evidence: <quote>".
   - Funding = `extra.total_funding_amount` first; else sum non-null `funding_data[].money_raised` (label `"partial (N undisclosed rounds)"`). **Drop** if funding > `max_funding_usd`. With `max_funding_usd="0"`, also drop any company with a `funding_data[]` round carrying a named `organization` investor.
   - Count rounds strictly from `funding_data[]`. Clean `investor_list[]` (strip every Unicode format character (general category `Cf` — e.g. U+200E/U+200F and U+FEFF), map known aliases (`GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`, etc.), drop a suffix (`Capital`, `Partners`, `Ventures`, …) only when the stripped key collides with another name in the same round, dedupe within each round, and collapse duplicate rounds within 45 days that share identical investors; type `organization` → `firm`, `person` → `angel`, `null` → `unknown`) when showing any small rounds.
   - Empty `acquisitions.acquired` → `"no acquisition data on file"` (never `0`); a non-empty list marks the target as an acquirer itself (note it).
   - Label survivors `no VC funding on file` or `low funding ($X)` — never "bootstrapped".
4. **Workforce stability** on the top `max_headcount_checks` survivors (largest first): `enrich_employee_count(url=<url>, use_cache="if-present", coy_name_match="exclude")` now and `enrich_employee_count(url=<url>, at_date=<today − 12 months>, use_cache="if-present", coy_name_match="exclude")`. Same cache policy for both; label `growing` (> +5%), `stable` (−5% to +5%), `shrinking` (< −5%).
5. **Ownership check — primary evidence for the top `ownership_check_top_n` (default 3) after ranking:** `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search="Owner OR Founder OR President OR CEO OR (Managing AND Director)", enrich_profiles="enrich", page_size="3")`. Strictly post-filter `experiences[]` by normalized `company_linkedin_profile_url` with `ends_at == null`; report tenure from the matching `starts_at`. Label `founder/owner on file (N years)` when a Founder/Owner title has tenure ≥ 5 years or started within 2 years of `founded_year`; `operator CEO only` when the only leader is a CEO/President who joined later (possible sponsor-installed management — flag it); else `no owner evidence on file`. Never quote `summary` verbatim; clamp future year-only `ends_at` to today (`"approx (year-only)"`).
6. Opt-in `find_email=true`: `enrich_work_email(profile_url=<owner url>)` for owners found in Step 5 → `pending (async)`.
7. Rank: stability label, then founded year (older first), then headcount; Step 5 runs on the top `ownership_check_top_n` of this ranking. Never invent revenue, EBITDA, margins, or ownership structure.

## Output Format

| Rank | Company | Founded | HQ | Headcount now / 12m ago | Trend | Funding | Acquirer | Ownership evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Acme | 2004 | Austin, TX | 86 / 80 | stable | no VC funding on file | not on file | founder/owner on file (20 years) |

### Excluded
| Company | Reason |
|---|---|
| Globex | acquired_by: Example Holdings |
| Initech | total funding $14,000,000 > max_funding_usd |
| Hooli | sponsor/parent ownership evidence: "a portfolio company of Example Equity" |
| Umbrella | HQ outside US |

JSON:

```json
[{"company": "", "linkedin_url": "", "founded_year": null, "hq": "", "funding": {"amount": null, "source": "extra.total_funding_amount | partial (N undisclosed rounds) | no VC funding on file"}, "acquired_by": "not on file", "acquisitions": "no acquisition data on file", "ownership_evidence": "founder/owner on file (N years) | operator CEO only | no owner evidence on file | not checked", "headcount": {"now": null, "twelve_months_ago": null, "trend": "growing|stable|shrinking|not checked"}, "owners": [], "as_of": "YYYY-MM-DD"}]
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid key — reconnect. |
| 403 | Out of credits — return verified targets so far. |
| 404 | Company missing — drop and note. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 503 | Retry once; mark "unverified". |
| Empty search | Suggest loosening `founded_before_year`, size band, or `region`. |
| `at_date` count missing | Trend "n/a"; never interpolate. |
| No owner passes the post-filter | "no owner evidence on file"; drop same-name noise. |
| `hq.country` differs from `country` | Drop before verification; list as excluded. |
| `enrich_work_email` HTTP 202 | `pending (async)`; never guess addresses. |
