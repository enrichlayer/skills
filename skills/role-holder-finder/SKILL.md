---
name: role-holder-finder
description: Answer "Who is the <role> at <company>?" for 1–20 accounts with a single low-credit Enrich Layer role lookup, falling back to a filtered employee list, with optional work email. Use when asked "who is the CFO at", "find the head of marketing at these companies", "identify the decision maker by title", or "find the person in this role".
---

# Role Holder Finder

Find the current holder of a named role at each target company quickly and cheaply, with a verified profile and an optional work email.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `role` | Yes | — | Plain title, e.g. `CFO`, `Head of Security`. |
| `companies` | Yes | — | 1–20 company names (or profile URLs for fallback). |
| `role_synonyms` | No | auto | Extra titles for the fallback boolean search. |
| `country` | No | — | ISO alpha-2 filter for the fallback. |
| `fallback` | No | `true` | Use `enrich_employee_list` when the role lookup misses. |
| `want_work_email` | No | `false` | Opt-in; adds `enrich_work_email`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Balance pre-flight | `enrich_credit_balance` | 0 |
| Primary | `enrich_role_lookup` (`company_name`, `role`, `enrich_profile="enrich"`) | 3 + 1 enrich = 4 per company (charged on 200 even with no match) |
| Resolve company URL (fallback, name only) | `enrich_company_lookup` (`company_name`) | 2 (charged on null) |
| Fallback | `enrich_employee_list` (`url`, `boolean_role_search`, `employment_status="current"`, `enrich_profiles="skip"`, `page_size="5"`, `country`) | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `country` (`+3`/employee) → ≤ `10 + 5×9` = 55 (≤ 40 without `country`) |
| Opt-in email | `enrich_work_email` (`profile_url`) | 3, refunded if not found |

- **Estimate:** `companies × 4` primary; worst case adds `2 + 55` per miss, plus `3` per email if opted in. 20 companies, primary only = 80 credits.
- **Pre-flight:** `enrich_credit_balance` for 2+ companies; confirm with the user above 20 credits, showing best and worst case.
- **Charge-on-null:** the role lookup charges even with no match — do not retry it with near-identical phrasing; go to the fallback instead.
- **Single page:** `enrich_employee_list` returns one page per MCP call (no cursor). Keep `page_size` small; with `enrich_profiles="enrich"` the cap is 10.
- **Work email may be pending:** `enrich_work_email` can return without an address when uncached; it is webhook-oriented (`callback_url`). Report `pending` and never invent an address.

## Workflow

1. **Validate:** 1–20 companies; dedupe; trim role.
2. **Budget:** `enrich_credit_balance`; show best (`n×4`) and worst case; confirm if > 20.
3. **Primary:** for each company, `enrich_role_lookup(company_name=<name>, role=<role>, enrich_profile="enrich")`. Verify the returned `profile`: the current `experiences` entry (no `ends_at`) must name this company and contain the role or a synonym. If it fails verification, treat it as a miss.
4. **Fallback (miss and `fallback=true`):**
   - Get the company URL: use the given URL, else `enrich_company_lookup(company_name=<name>)`.
   - Build `boolean_role_search` from role + synonyms with OR and quoted phrases, e.g. `"chief financial officer" OR CFO OR "VP Finance"`. Use only `OR`, `AND`, `NOT`, parentheses, and double quotes.
   - `enrich_employee_list(url=<url>, boolean_role_search=<expr>, employment_status="current", enrich_profiles="skip", page_size="5", country=<country>)`.
   - Pick the most senior title (rank: Chief/C-level > President > SVP/EVP > VP > Head > Director > Manager); ties → mark `ambiguous` and list all.
5. **Work email (opt-in):** `enrich_work_email(profile_url=<url>)` for each found person; record `found`, `not_found`, or `pending`.
6. **Tenure:** `months_in_role` = months between current `starts_at` and today (2026-12-15 if run today); null if `starts_at` missing.
7. **Emit.** Never fabricate signals or fields; stamp every claim with its API date (`last_updated`, else call date).

## Output Format

| Company | Role | Name | Title (verified) | Profile | Months in role | Method | Work email | As of |
|---|---|---|---|---|---|---|---|---|
| Helio Grid | CFO | Marco Vidal | Chief Financial Officer | linkedin.com/in/... | 19 | role_lookup | pending | 2026-12-09 |
| Pinecrest Analytics | CFO | Ruth Okafor | VP Finance | linkedin.com/in/... | 7 | employee_list | — | 2026-12-15 |

```json
{
  "company": "Helio Grid",
  "role": "CFO",
  "status": "found",
  "person": { "name": "Marco Vidal", "title": "Chief Financial Officer", "profile_url": "https://www.linkedin.com/in/...", "months_in_role": 19 },
  "method": "role_lookup",
  "work_email": { "status": "pending", "address": null },
  "as_of": "2026-12-09",
  "credits_spent": 4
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
| Empty/null match | `not_found` after primary + fallback; never guess a name from memory. |
| Pending `enrich_work_email` | Return `work_email.status="pending"`; suggest re-checking later or supplying a `callback_url`. Offer `enrich_personal_email` only if the user explicitly opts in. |
