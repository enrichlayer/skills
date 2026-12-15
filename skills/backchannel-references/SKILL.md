---
name: backchannel-references
description: Identify likely backchannel reference contacts for a candidate by finding former colleagues whose tenure overlapped at prior employers, bucketed as Manager, Peer, Direct Report, or Cross-Functional. Use when asked for "backchannel references", "who worked with this person", or "find former colleagues of".
---

# Backchannel References

Map a candidate's overlapping former colleagues at their top prior employers, with exact month overlaps and relationship buckets.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidate` | Yes | — | Profile URL, or `Name @ Company` |
| `company_domain` | If no URL | — | Needed by `enrich_person_lookup` |
| `employers_to_check` | No | `2` | Max 3 most recent prior employers |
| `min_overlap_months` | No | `6` | Minimum shared months |
| `function_focus` | No | candidate's function | Drives `boolean_role_search` |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_person_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 — charges on null unless `similarity_checks="skip"` | Resolve `Name @ Company` |
| `enrich_person_profile` | 1 with `use_cache="if-present"` (+1 under `if-recent`) | Candidate history; follow-up for URL-only search results |
| `enrich_person_search` (optional fallback) | 3 per URL returned; **URL-only in MCP** (`results[].profile` is `null`) | Extra colleagues via `past_company_profile_url` — budget `+1` per URL for `enrich_person_profile(..., use_cache="if-present")` |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee) = `10 + 7N` | Colleagues per employer; **single page per MCP call**, `page_size` max 10 with `enrich_profiles="enrich"` |

Estimate: lookup 3 (`enrich_profile="enrich"`) + profile 1–2 + employers × (10 + 10 employees × 7) = 80 each → **~165 credits for 2 employers, ~245 for 3**. Confirm (> 20 credits).

Optional fallback: `enrich_person_search(past_company_profile_url=<company_url>, page_size="5")` costs up to 15 + 5 × 1 for the mandatory `enrich_person_profile(profile_url=..., use_cache="if-present")` follow-ups = **20 per employer** — include it in the estimate only if the user opts in.

Only one page is retrievable per call; run a second call with a different `boolean_role_search` slice rather than paginating.

## Workflow

1. If a URL is given, `enrich_person_profile(profile_url=..., use_cache="if-present")`. Otherwise `enrich_person_lookup(first_name, last_name, company_domain, enrich_profile="enrich")`; confirm identity with the user before spending more.
2. `enrich_credit_balance`; quote estimate; confirm.
3. From `experiences`, pick the top `employers_to_check` prior (ended) employers with a `company_linkedin_profile_url`, ordered by tenure length then recency.
4. Build `boolean_role_search` per employer around the candidate's title family, e.g. for an engineering manager: `"engineering" OR "engineer" OR "product manager" OR "director"`.
5. `enrich_employee_list(url=<company_url>, coy_name_match="exclude", employment_status="all", boolean_role_search=..., enrich_profiles="enrich", page_size="10")`. **Strict post-filter:** keep a colleague only if one of their `experiences[]` has a normalized `company_linkedin_profile_url` (lowercase, no trailing slash, no query) equal to the target company URL — name collisions slip through otherwise. If the user opted into the search fallback, run `enrich_person_search(past_company_profile_url=<company_url>, page_size="5")`, then `enrich_person_profile(profile_url=<each url>, use_cache="if-present")` (+1 each) because search results carry no profile, and apply the same filter.
6. For each returned colleague (excluding the candidate), find their experience at that company and compute overlap:
   - **Clamp year-only future end dates:** an `ends_at` such as `{day: 31, month: 12, year: YYYY}` that lies in the future is a year-only placeholder — clamp it to today and label the overlap `"approx (year-only)"`.
   - `overlap_start = max(cand.starts_at, coll.starts_at)`, `overlap_end = min(cand.ends_at or today, coll.ends_at or today)` (after clamping).
   - `overlap_months = (end.year − start.year) × 12 + (end.month − start.month) + 1`; discard if ≤ 0 or < `min_overlap_months`.
7. **Bucket** using titles held during the overlap:
   - Manager: colleague title contains a higher seniority level (Head/Director/VP/Chief, or "Manager" when candidate is IC) in the same function.
   - Direct Report: candidate senior to colleague in the same function.
   - Peer: same function and same seniority band.
   - Cross-Functional: different function.
8. **Rank** within bucket by overlap months, then recency of overlap end.

Never fabricate signals or fields; reporting lines are inferred from titles only — label them "inferred". Stamp every claim with its API date.

## Output Format

| Bucket | Name | Title During Overlap | Company | Overlap (YYYY-MM → YYYY-MM) | Months | Profile URL | API Date |
|---|---|---|---|---|---|---|---|

JSON:
```json
{"candidate":{"name":"","profile_url":""},"references":[{"bucket":"Manager|Peer|Direct Report|Cross-Functional","name":"","profile_url":"","company":"","title":"","overlap_start":"YYYY-MM","overlap_end":"YYYY-MM","overlap_months":0,"basis":"inferred_from_titles"}],"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: credits exhausted — show balance; reduce employers.
- **404**: company/profile missing — skip employer, note it.
- **429**: back off 2s/4s/8s; continue in smaller iterations.
- **503**: retry once after 10s; else partial output labelled partial.
- **Null lookup**: credit was charged; ask user for profile URL instead of retrying.
- **No overlaps**: report "no overlapping colleagues in returned page" — do not invent references; suggest a different `boolean_role_search` slice.
