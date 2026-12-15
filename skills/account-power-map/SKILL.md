---
name: account-power-map
description: Maps influence inside a target account — leadership pairs who worked together before, the feeder companies leaders came from, shared schools, and former colleagues of the account who now work at your customers. Use for "power map", "internal alliances at <company>", "who influences who at X", or "ex-employees at our customers".
---

# Account Power Map

Reveal likely alliances and influence lines inside a target account from date-verified shared career history, plus reference paths through your existing customers.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `target` | Yes | — | Target company domain or profile URL. |
| `leader_titles` | No | `Chief OR "VP" OR "Vice President" OR "Head of"` | Boolean query for the leadership pull. |
| `leader_count` | No | `10` | ≤ 10 per call (MCP cap with enrichment). |
| `customers` | No | — | Up to 5 customer domains for the reference-path section. |
| `max_urls_per_customer` | No | `5` | Cap on `enrich_person_search` URLs. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 each (charged on 200 even on null match) | Target and customer domains → URLs. |
| `enrich_employee_list` | 3/employee; `boolean_role_search` `+10`/call `+3`/employee; `enrich_profiles="enrich"` `+1`/employee; `page_size` ≤ 10 with `enrich_profiles="enrich"`; single page | Leadership pull. |
| `enrich_person_search` | 3 per URL returned (**URLs only in MCP**: `results[].profile` is `null`; there is no `enrich_profiles` param) | Ex-target people now at a customer. |
| `enrich_person_profile` | 1 each with `use_cache="if-present"` (2 with `if-recent`) — budget one per returned search URL | Verify dates/titles for customer-side matches. |

**Estimate:** target 2 + leaders 80 (10 via `boolean_role_search` + `enrich_profiles="enrich"`: `10 + 10×7`) = **82**; each customer adds 2 + up to 15 (5 URLs) + 5 (follow-up `enrich_person_profile(..., use_cache="if-present")`, 1 each) = 22. Target + 3 customers ≈ 148. Always confirm (> 20).

Guardrails: balance first; dedupe domains (lookups bill on null); single-page leader pull flagged "first 10 only"; `enrich_person_search` is capped with `page_size` and only the returned URLs are enriched.

## Workflow

1. **Pre-flight.** `enrich_credit_balance`; quote; confirm.
2. **Leadership.** `enrich_company_lookup(company_domain=<target>)` → `enrich_employee_list(url=<target url>, coy_name_match="exclude", boolean_role_search=<leader_titles>, employment_status="current", enrich_profiles="enrich", page_size="<leader_count>")`. Strictly post-filter: keep a leader only if `experiences[]` contains an entry whose normalized `company_linkedin_profile_url` equals the target URL with `ends_at == null`; drop same-name companies, subsidiaries, and parent orgs. Year-only `ends_at` values may be padded to `{day: 31, month: 12, year: YYYY}` even in the future — clamp future dates to today and label them "approx (year-only)" before computing overlaps or tenure.
3. **Internal alliances.** For every leader pair, compare prior experiences (excluding the target itself). An alliance exists when both worked at the same company (match by company profile URL, else exact normalized name) with date ranges intersecting ≥ 3 months. Strength: overlap months + 12 if one followed the other into the target within 18 months (later `starts_at` at target − earlier `starts_at` ≤ 18 months — a likely "brought in" signal).
4. **Feeder companies.** Count prior employers across all leaders; list companies with ≥ 2 leaders, with names and years.
5. **Shared schools.** Group leaders by school; mark overlapping attendance years.
6. **Customer reference paths** (if `customers` given). Per customer: `enrich_company_lookup(company_domain=<customer>)` → `enrich_person_search(current_company_profile_url=<customer url>, past_company_profile_url=<target url>, page_size="<max_urls_per_customer>")`. Search results are URL-only, so enrich each URL with `enrich_person_profile(profile_url=<url>, use_cache="if-present")` (+1 credit each, already in the estimate) and confirm the target experience dates and which target leaders overlapped with them. If the server rejects `current_company_profile_url`, rerun with `past_company_profile_url` only and keep just the profiles whose current employer is the customer.
7. **Influence score per leader (0–100):** seniority (Chief 40, VP 30, Head 20) + 10 per alliance (max 30) + 10 if tenure at target ≥ 3 years + 20 if they likely brought in another leader. Highest scores are the power centers.
8. **Adjacency bonus.** Each enriched leader profile already includes `people_also_viewed[]`; list names there who are also at the target or a customer as extra "adjacent" context at zero extra search cost (label inferred; never score on it alone).
9. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date. Alliances are inferences from shared history, labeled "inferred", never stated as confirmed relationships.

## Output Format

```markdown
## Power Map — Globex — run 2026-12-15 (inferred from career history)
### Power centers
| Leader | Title | Tenure at target | Alliances | Influence |
|---|---|---|---|---|
| R. Patel | CFO | 2021-02 (5.8 y) | 2 | 80 |

### Alliances
| Pair | Shared employer | Overlap | Followed into target? |
|---|---|---|---|
| R. Patel ↔ L. Wong | Initech | 2016-05 → 2020-11 (54 mo) | Yes, 7 mo apart |

### Adjacent (people_also_viewed, inferred)
| Leader | Also viewed | Current company |
|---|---|---|

### Feeder companies · Shared schools · Customer reference paths
| Customer | Person (now) | At target | Overlapped with |
|---|---|---|---|
```

```mermaid
graph LR
  P["R. Patel — CFO"] <-- "Initech 2016–2020 (inferred)" --> W["L. Wong — VP FP&A"]
  C["Ex-Globex at Customer A"] -. "overlapped 2019–2021" .-> P
```

```json
{
  "target": "globex.com",
  "run_date": "2026-12-15",
  "leaders": [{"name": "", "title": "", "profile_url": "", "target_start": "", "influence": 80}],
  "alliances": [{"a": "", "b": "", "company": "", "overlap_months": 54, "followed_into_target": true, "inferred": true}],
  "feeders": [{"company": "", "leaders": 2}],
  "schools": [{"school": "", "leaders": [], "overlapping_years": true}],
  "adjacent": [{"leader": "", "also_viewed": "", "source": "people_also_viewed"}],
  "customer_paths": [{"customer": "", "profile_url": "", "target_dates": "", "overlapped_with": []}],
  "credits_spent": 148
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits — render the sections built so far. |
| 404 | Company/profile not found — skip and list it. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once; then mark that section "unavailable". |
| No alliances / no customer paths | State "none found in fetched histories"; never invent links. |
| Null lookup | Report the 2-credit charge; skip that customer. |
| Leader fails company-URL post-filter | Drop it as same-name/subsidiary noise; report the count dropped. |
| Future year-only `ends_at` | Clamp to today; label "approx (year-only)". |
