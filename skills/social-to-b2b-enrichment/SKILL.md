---
name: social-to-b2b-enrichment
description: Turns 1–25 X/Twitter handles or URLs (or Facebook profile URLs) into full B2B person profiles — current role, employer, career history, recent activity — plus deduplicated employer firmographics and funding, using Enrich Layer. Use when the user says "who is behind these X handles", "enrich these Twitter accounts", "social to B2B", or "turn these social profiles into leads".
---

# Social-to-B2B Enrichment

Resolve social handles into verified professional profiles and their employers, keeping unresolved or pseudonymous handles clearly separate.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `handles` | Yes | — | 1–25 items: bare `@handle`, `https://x.com/<handle>`, `https://twitter.com/<handle>`, or `https://www.facebook.com/<id>`. |
| `include_employers` | No | `true` | Enrich each unique current employer with firmographics and funding. |
| `include_pictures` | No | `false` | Fetch 0-credit person/company picture URLs. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Credits | When |
|---|---|---|
| `enrich_credit_balance()` | 0 | Pre-flight balance check and cost quote. |
| `enrich_person_profile(twitter_profile_url=..., use_cache="if-present", skills="include")` | 1 per handle (`use_cache="if-recent"` = 2) | Every X/Twitter handle. |
| `enrich_person_profile(facebook_profile_url=..., use_cache="if-present", skills="include")` | 1 per profile | Every Facebook URL. |
| `enrich_company_profile(url=..., funding_data="include", extra="include", use_cache="if-present")` | 3 per unique employer (documented ceiling) | Current employers with a company profile URL. |
| `enrich_company_lookup(company_name=..., enrich_profile="enrich")` | 3 (charges even on null) | Fallback only when the current experience has no company profile URL. |
| `enrich_person_picture(person_profile_url=...)`, `enrich_company_picture(company_profile_url=...)` | 0 | Only when `include_pictures` is true. |

- Estimate: `handles × 1 + unique_employers × 3` (+3 per name-only fallback). Example: 10 handles at 7 unique employers ≈ `10 + 21` = **31 credits**. Quote this ceiling and confirm before paid calls.
- `enrich_credit_balance` lags 5–30 seconds behind charges; do not treat an unchanged balance as a free call.
- Do not set `extra="include"` on person profiles: `github_profile_id`, `twitter_profile_id`, and `website` are usually null and it adds a credit.

## Workflow

1. **Normalize:** convert bare `@handle` to `https://x.com/<handle>`; rewrite `twitter.com` to `x.com`; lowercase the handle; strip query strings, fragments, and trailing slashes. Deduplicate. Cap at 25 and say what was dropped.
2. **Quote:** `enrich_credit_balance()`; show the estimate from the budget table; wait for confirmation.
3. **Resolve people:** for each X URL call `enrich_person_profile(twitter_profile_url="https://x.com/<handle>", use_cache="if-present", skills="include")`; for Facebook URLs use `enrich_person_profile(facebook_profile_url=<url>, use_cache="if-present", skills="include")`.
4. **Classify:** a handle is **Resolved** when the response has a `public_identifier` and at least one `experiences[]` entry. A 404, an empty body, or a profile with no experiences and no headline is **Unresolved / Pseudonymous** — report it honestly and never guess an identity.
5. **Current role:** pick `experiences[]` entries with `ends_at == null` (or a year-only future `ends_at` like `{day: 31, month: 12}`, which you clamp to today and label `approx (year-only)`). Use `headline` as a cross-check. Summarize the role in your own words from `experiences[]`, `headline`, and the 3 most recent `activities[]` titles. **Never quote the person `summary` verbatim** — junk and lorem-ipsum text has been observed live.
6. **Dedupe employers:** collect `company_linkedin_profile_url` from current experiences and deduplicate across all people.
7. **Enrich employers** (if `include_employers`): `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")`. Read `extra.total_funding_amount` first; individual `funding_data[].money_raised` is often null. If a current role has only a company name, fall back to `enrich_company_lookup(company_name=<name>, enrich_profile="enrich")` and flag it as a name match.
8. **Pictures** (optional): `enrich_person_picture(person_profile_url=...)` and `enrich_company_picture(company_profile_url=...)`. URLs under `assets.enrichlayer.com` are temporary — download or mirror them rather than hotlinking permanently.
9. Report missing fields as `not on file`, never `0`. Stamp every row with today's date.

## Output Format

**Resolved B2B Profiles**

| Handle | Name | Current Role | Company | Location | Recent Activity (title → link) |
|---|---|---|---|---|---|

**Employer Firmographics** (deduplicated)

| Company | Industry | Size | HQ | Total Funding | Last Round | People Linked |
|---|---|---|---|---|---|---|

**Unresolved / Pseudonymous Handles**

| Handle | Reason (404 / no experiences / thin profile) |
|---|---|

JSON:

```json
{"resolved": [{"handle": "https://x.com/example", "profile_url": "", "name": "", "role_summary": "", "current_title": "", "company": {"name": "", "linkedin_url": ""}, "career": [{"title": "", "company": "", "starts_at": "YYYY-MM", "ends_at": null}], "recent_activities": [{"title": "", "link": ""}]}], "employers": [{"linkedin_url": "", "name": "", "industry": "", "company_size": "", "hq": "", "total_funding_amount": null, "people": ["https://x.com/example"]}], "unresolved": [{"handle": "", "reason": "404"}], "credits_estimated": 0, "as_of": "YYYY-MM-DD"}
```

## Error Handling

| Condition | Action |
|---|---|
| 404 / empty profile | List under Unresolved / Pseudonymous; no retry, no guessing. |
| Profile with no current experience | Keep in Resolved with role `not on file`; skip employer enrichment. |
| `enrich_company_lookup` returns null | Report `employer not matched` (credits were still charged). |
| HTTP 429 | Back off and retry once; report any skipped handles. |
| Insufficient credits | Stop before paid calls; offer to run the first N handles that fit. |
| More than 25 handles | Process the first 25 and list the rest as deferred. |
