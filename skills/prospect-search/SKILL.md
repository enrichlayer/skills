---
name: prospect-search
description: Qualifies a person-first B2B prospect list with Enrich Layer — takes profile URLs the user supplies (CSV or CRM export, saved list), verifies each person's current role and location, scores their deduplicated current employers against an ICP, and finds opt-in work emails for top scorers only. Person search by title is not available on v3 yet. Use when the user says "qualify these VPs of Sales", "person-first prospect list from my export", or "verify these people and score their companies".
---

# Prospect Search

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

**Reduced scope on v3:** Enrich Layer v3 has no person search yet, so this skill cannot find people by title, location or keywords. It starts from profile URLs the user supplies (a CSV or CRM export, a saved search, a list pasted into chat), verifies that each person still holds the target role, scores their current employer against your ICP, and finds work emails for the top scorers on request. Complements `icp-account-list`, which starts company-first.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `profile_urls` | Yes | — | Person profile URLs or usernames, pasted or from a CSV/CRM export column. This replaces the search step v3 does not have. |
| `current_role_title` | Yes | — | Target role used to verify, e.g. `VP Sales`, `Head of RevOps`. Synonyms (`Head of Sales`, `Sales Director`) are accepted when the user lists them. |
| `country` / `region` / `city` | No | — | Optional filter applied locally to `location.country` / `location.state` / `location.city` of the fetched profiles. Not a search. |
| `target_icp` | No | from `.enrichlayer/gtm-context.md` | Size / funding / industry / HQ criteria used to score employers. |
| `max_people` | No | 10 | Profiles verified per run; max 25. Remaining URLs are offered as a next batch. |
| `find_email` | No | `false` | Opt-in work emails. |
| `top_n_emails` | No | 5 | Emails looked up only for the top N ICP-qualified prospects. |
| `suggest_related` | No | `false` | List `relatedProfiles[]` of verified prospects as unverified suggestions for a next batch. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`. Numbers are passed unquoted, sections as `"include"`.

| Step | Tool | Credits (stored copy) |
|---|---|---|
| 1 | — (person search) | Not available on v3; user supplies `profile_urls` |
| 2 | `enrichlayer_people_profile_enrich(profile=...)` | 1 per person |
| 2b | `enrichlayer_results_more(cursor=...)` for a left-out `experience[]` (long profiles) | +1 per page, per such person |
| 3 | `enrichlayer_company_enrich(url=...)`, plus `funding="include"` only when the ICP has a funding criterion | 1 base + 1 `funding` when it returns data = up to 2 per unique company |
| 4 | `enrichlayer_work_contact_find(full_name=..., domain=..., limit=3)` (opt-in) | 1 per prospect; 0 when the person is not found |

- Live-fetch worst case: +9 per profile (person or company) not refreshed in the last 30 days.
- 404s and errors are free.
- Example: 10 people, one matching employer each, all unique, no email = `10 + 20` = **≤ 30 credits** on stored copies; worst case if all 20 profiles are fetched live = **≤ 210 credits**. Upper bound to quote: add +1 per person for `experience[]` paging and +2 per extra matching employer (up to 3 per person, see Step 4). Emails for the top 3 add ≤ 3. Shared employers and companies with no funding data cost less.
- There is no credit-balance tool. Quote the estimate and wait for confirmation before running (always when more than five paid calls or above 20 credits). Report the actual total as the sum of `creditCost` across all answers.

## Workflow

1. **Inputs:** if the user asks to "find" or "search" people, say plainly: "Person search by title and location is not available on v3 yet. Send profile URLs (a CSV or CRM export column works) and I'll verify and score them." Do not guess profile URLs, build them from names, or look people up through other paid calls. Normalize the supplied URLs (lowercase, strip trailing `/` and query string), drop duplicates, and take the first `max_people`.
2. **Estimate:** quote the stored-copy estimate (people + up to 2 per company, assuming one unique employer per person, plus emails if opted in), the upper bound (+1 per person for `experience[]` paging, +2 per extra matching employer up to 3 per person), the best case (shared employers) and the live-fetch worst case (+9 per profile). Wait for confirmation.
3. **Verify people:** `enrichlayer_people_profile_enrich(profile="<url>")` per URL. If `experience[]` is named in `more` (long profile), call `enrichlayer_results_more` once; if that page does not cover all items, state "N of M entries read" and either read on until no ongoing entries remain or flag the person `partially verified`.
   - **Title match:** case-insensitive whole-word match of the role or a user-listed synonym inside `title` (so "Founding Partner" matches Partner, "Chairman and CEO" matches CEO). Obvious variants (Chair/Chairman/Chairperson/Board Chair; CEO/Chief Executive Officer; VP/Vice President) are a `near` match: keep the person, label the match `near`, and list it for the user to confirm. Never drop a near match silently.
   - Keep a person only if `experience[]` has an entry with no `endDate` that matches or near-matches. A year-only `endDate` in the current or a future year is ambiguous: keep the person and label the role `approx (year-only)`. If a location filter was given, drop people whose `location` does not match, with the reason. Never quote `about` verbatim; summarize from `headline` and `experience[]`. Stamp each person with `meta.updatedAt`.
4. **Deduplicate & score employers:** take `company.url` from each kept person's ongoing matching entries. If several match, score each, capped at 3 per person in `experience[]` order; name any unscored ones and offer them as a next batch. Normalize (lowercase, strip trailing `/`, `www.` and query string) and deduplicate. Per unique company: `enrichlayer_company_enrich(url="<company_url>")`, adding `funding="include"` only when the ICP has a funding criterion. Score against `target_icp`, one pass/fail/unknown per criterion, shown as `passed/known (+N unknown)`, e.g. `1/1 (+1 unknown)`; `n/a` criteria are left out of both counts:
   - Industry: `industries[]` (`primary: true` first), `categories[]`.
   - Size: prefer `companySize.employeeCount` (employee profiles listed) over the `companySize.range` band, which can lag; record which field was used.
   - HQ: `location` (`type: "hq"`), country and city.
   - Funding: stage from `funding.summary.lastRoundType` / `funding.rounds[].fundingType`, on the ladder pre-seed/seed/angel < Series A < B < C < … < private equity / post-IPO / IPO. `companyType` `PUBLIC_COMPANY` or any post-IPO round passes an "X or later" criterion, noted `public`. `NON_PROFIT`, government or education types, or a primary industry of Venture Capital / Private Equity → `n/a (not a venture-funded entity)`, shown apart from `unknown`. Untyped rounds (equity, venture, private placement) with no lettered stage → `unknown`, quoting the round type. Amount from `funding.summary.totalFundingAmountUsd`; if only rounds are on file, sum `moneyRaisedUsd` of disclosed rounds and label it `partial`. Missing funding is "not on file", not 0 → `unknown`.
   - Stamp each company with `meta.updatedAt`.
   - **Rank** each person by their best-scoring employer: most passes, then fewer fails, then fewer unknowns, then input order. List their other scored employers on an "Other current roles" line.
5. **Opt-in emails (`find_email=true` only):** for the top `top_n_emails` prospects by employer score, call `enrichlayer_work_contact_find(full_name="<fullName>", domain="<domain.resolved of the employer>", limit=3)`. Only a `validity` of `valid` is `found`; `catchall` is reported as `catchall (unconfirmed)`; no candidates is `not_found` (0 credits). Never guess or pattern-build addresses.
6. **Related suggestions (`suggest_related=true` only):** list `relatedProfiles[]` (`url`, `name`, `headline`, `location`) from verified prospects as unverified suggestions. Do not present them as prospects; verify them only if the user sends them back as a next batch (1 credit each).
7. Report the actual credits (summed `creditCost`) next to the estimate, as one consistent figure; if they differ, name the calls that account for the gap. Never fabricate fields.

## Output Format

Source of the list (user-supplied, count received, count verified) and any location filter applied, then:

| Rank | Name | Current title (match) | Company | ICP score | Criteria met | Email status | As of (person / company) |
|---|---|---|---|---|---|---|---|

ICP score as `passed/known (+N unknown)`. Under each row, an "Other current roles" line when applicable; then list `near` matches and `partially verified` people for the user to confirm.

JSON (`role_start` is the matching entry's `startDate` as given; `role_date_note` is only `approx (year-only)` or null):

```json
{"source": {"type": "user_supplied", "received": 0, "verified": 0, "location_filter": {}}, "prospects": [{"name": "", "profile_url": "", "current_title": "", "title_match": "exact|near", "role_start": null, "role_date_note": null, "experience_read": "complete | N of M entries read", "company": {"name": "", "url": "", "domain": "", "industry": "", "employee_count": null, "size_range": [null, null], "size_source": "companySize.employeeCount | companySize.range", "hq_country": "", "last_round_type": null, "total_funding_usd": null, "funding_note": "public | partial | n/a (not a venture-funded entity) | null", "as_of": "YYYY-MM-DD"}, "icp_score": {"passed": 0, "known": 0, "unknown": 0}, "criteria": {"industry": true, "size": true, "funding": "unknown", "hq": true}, "other_current_roles": [{"company": "", "url": "", "icp_score": {"passed": 0, "known": 0, "unknown": 0}}], "unscored_current_roles": [], "work_email": {"status": "not_requested|found|catchall (unconfirmed)|not_found", "value": null}, "as_of": "YYYY-MM-DD"}], "dropped": [{"profile_url": "", "reason": "no current matching role"}], "related_suggestions": [], "not_available_on_v3": ["person search"], "credits": {"estimate": 0, "worst_case": 0, "actual": 0}}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (malformed URL or username) — fix the input or drop the row and note it; not charged. |
| 401 | Invalid key — reconnect; nothing spent. |
| 403 | Out of credits or no access — stop and return verified prospects so far with the credits used. |
| 404 | Profile or company not found — free; drop the row and note it. |
| 409 | Fresh copy unavailable; stored copy older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; then skip and flag. |
| No profile URLs supplied | Say person search is not available on v3 yet and ask for URLs or an export; make no paid calls. |
| No current matching role | Drop the person and list them under `dropped`. |
| Current entry has no `company.url` | Keep prospect, mark ICP score `unknown`. |
| No employer domain for email | Mark `not_found (no domain)`; do not guess one. |
