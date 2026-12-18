---
name: role-holder-finder
description: Answer "Who is the <role> at <company>?" for 1–20 accounts using a title-filtered, company-verified Enrich Layer employee list, falling back to person search, with optional work email. Use when asked "who is the CFO at", "find the head of marketing at these companies", "identify the decision maker by title", or "find the person in this role".
---

# Role Holder Finder

Find the current holder of a named role at each target company, with a company-URL-verified profile and an optional work email.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role` | Yes | — | Plain title, e.g. `CFO`, `Head of Security`. |
| `companies` | Yes | — | 1–20 company profile URLs, domains (e.g. `acme.example`), or names. Domains and names are resolved to URLs first. |
| `role_synonyms` | No | auto | Extra titles for the boolean role search. |
| `country` | No | — | ISO alpha-2 filter for the employee list. |
| `try_role_lookup_first` | No | `false` | Opt-in quick pre-try with `enrich_role_lookup` (3 credits even on `null`). |
| `want_work_email` | No | `false` | Opt-in; adds `enrich_work_email`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Balance pre-flight | `enrich_credit_balance` | 0 |
| Resolve company URL (domain or name) | `enrich_company_lookup` (`company_domain` preferred, else `company_name`) | 2 (charged on null) |
| **Primary** | `enrich_employee_list` (`url`, `coy_name_match="exclude"`, `employment_status="current"`, `boolean_role_search`, `enrich_profiles="enrich"`, `page_size="5"`, optional `country`) | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee) → ≤ `10 + 5×7` = 45 (≤ 60 with `country`, `+3`/employee) |
| Fallback | `enrich_person_search` (`current_company_profile_url`, `current_role_title`, `page_size="3"`) | 3 per URL returned (≤ 9); **URL-only in MCP** (`results[].profile` is `null`) |
| Fallback follow-up | `enrich_person_profile` (`profile_url`, `use_cache="if-present"`) | +1 per search result (≤ 3) |
| Optional pre-try (opt-in only) | `enrich_role_lookup` (`company_name`, `role`, `enrich_profile="enrich"`) | 3 even when it returns `null` (4 on a match) |
| Opt-in email | `enrich_work_email` (`profile_url`) | 3 deducted upfront on HTTP 202 (async), refunded if not found |

- **Estimate:** `companies × 45` worst case for the primary list (`+2` per domain or name needing resolution, `+12` per company reaching the search fallback — `enrich_person_search` ≤ 9 + 3 for `enrich_person_profile`), plus `3` per email if opted in. 5 companies by URL ≈ **≤ 225 credits**; fewer matching employees cost less (`10 + 7` per employee returned).
- **Pre-flight:** `enrich_credit_balance` for 2+ companies; confirm with the user above 20 credits, showing best and worst case.
- **Why not `enrich_role_lookup` first:** live tests returned `null` twice for Stripe's CEO while still charging 3 credits each. It is offered only as an explicit opt-in quick pre-try; never retry it with near-identical phrasing.
- **Name collisions:** `coy_name_match="exclude"` plus a strict post-filter — keep only people whose `experiences[]` entry has a normalized `company_linkedin_profile_url` (lowercase, no trailing slash or query) equal to the target URL **and** `ends_at == null`. A future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) counts as current: clamp it to today and label `"approx (year-only)"`.
- **Single page:** `enrich_employee_list` returns one page per MCP call (no cursor). Keep `page_size` small; with `enrich_profiles="enrich"` the cap is 10.
- **Work email is async-only:** `enrich_work_email` returns HTTP 202 and delivers via `callback_url` or dashboard logs. Report `pending (async)` and never invent an address.

## Workflow

1. **Validate:** 1–20 companies; dedupe; trim role.
2. **Budget:** `enrich_credit_balance`; show best and worst case; confirm if > 20.
3. **Resolve URLs:** use given URLs; for domains `enrich_company_lookup(company_domain=<domain>)` (most precise); for names `enrich_company_lookup(company_name=<name>)`.
4. **Optional pre-try (only if `try_role_lookup_first=true`):** `enrich_role_lookup(company_name=<name>, role=<role>, enrich_profile="enrich")`. Accept only if the returned profile's current `experiences` entry names this company and contains the role or a synonym; otherwise continue to step 5 (the 3 credits are spent either way).
5. **Primary — employee list:**
   - Build `boolean_role_search` from role + synonyms with OR and quoted phrases, e.g. `"chief financial officer" OR CFO OR "VP Finance"`. Use only `OR`, `AND`, `NOT`, parentheses, and double quotes.
   - Avoid ambiguous bare acronyms such as `CRO` (it can match "Conversion Rate Optimization"); prefer explicit quoted phrases such as `"Chief Revenue Officer"`.
   - `enrich_employee_list(url=<url>, coy_name_match="exclude", employment_status="current", boolean_role_search=<expr>, enrich_profiles="enrich", page_size="5", country=<country>)`.
   - Apply the strict `company_linkedin_profile_url` + `ends_at == null` post-filter.
   - Pick the most senior matching title (rank: Chief/C-level > President > SVP/EVP > VP > Head > Director > Manager); ties → mark `ambiguous` and list all.
6. **Fallback (no verified holder):** `enrich_person_search(current_company_profile_url=<url>, current_role_title=<role or synonym>, page_size="3")`, then `enrich_person_profile(profile_url=<each url>, use_cache="if-present")` (+1 each) because search results carry no profile. Apply the same post-filter.
7. **Work email (opt-in):** `enrich_work_email(profile_url=<url>)` for each found person; record `found`, `not_found`, or `pending (async)`.
8. **Tenure:** `months_in_role` = months between current `starts_at` and the run date (UTC, stamped in the output); null if `starts_at` missing.
9. **Emit.** Never fabricate signals or fields; stamp every claim with its API date (`last_updated`, else call date).

## Output Format

| Company | Role | Name | Title (verified) | Profile | Months in role | Method | Work email | As of |
|---|---|---|---|---|---|---|---|---|
| Helio Grid | CFO | Marco Vidal | Chief Financial Officer | linkedin.com/in/... | 19 | employee_list | pending (async) | 2026-12-09 |
| Pinecrest Analytics | CFO | Ruth Okafor | VP Finance | linkedin.com/in/... | 7 | person_search | — | 2026-12-15 |

```json
{
  "company": "Helio Grid",
  "role": "CFO",
  "status": "found",
  "person": { "name": "Marco Vidal", "title": "Chief Financial Officer", "profile_url": "https://www.linkedin.com/in/...", "months_in_role": 19 },
  "method": "employee_list",
  "work_email": { "status": "pending (async)", "address": null },
  "as_of": "2026-12-09",
  "credits_spent": 27
}
```

`status`: `found`, `ambiguous`, `not_found`, `error`.

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid key — stop the batch. |
| 403 | Out of credits — stop; return completed rows and balance. |
| 404 | Company or person not found — `not_found` for that row. |
| 429 | Back off 1s/2s/4s, max 3 retries. |
| 503 | Retry once after 5s; else `error`. |
| Empty/null match | `not_found` after the employee list + search fallback (a `null` from the optional role lookup still costs 3 credits); never guess a name from memory. |
| Pending `enrich_work_email` | Return `work_email.status="pending (async)"` (3 credits deducted upfront, refunded if not found); suggest re-checking later or supplying a `callback_url`. Offer `enrich_personal_email` only if the user explicitly opts in. |
