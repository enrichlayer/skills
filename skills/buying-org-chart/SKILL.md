---
name: buying-org-chart
description: Builds an inferred buying-committee org chart for one department at a target company, tier by tier from C-level to Director (Manager tier opt-in), reusing leaders already pulled by sibling skills, rendered as a Markdown table and a Mermaid tree. Use for "org chart for <team> at <company>", "map the buying committee", "who's in the <function> team", or "reporting lines in <department>".
---

# Buying Org Chart

Map the people in one function at a target account into an inferred C-level → VP → Director tree (Manager tier opt-in), clearly labeled as inferred from titles and tenure.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company` | Yes | — | Domain or company profile URL. |
| `function` | Yes | — | e.g. `Marketing`, `Security`, `Finance`. |
| `tiers` | No | `C, VP, Director` | Add `Manager` to opt in (+45 at `per_tier=5`); drop tiers to save credits. |
| `per_tier` | No | `5` | 1–10 (MCP cap with `enrich_profiles="enrich"`). |
| `leaders` | No | — | JSON leaders array exported by `warm-intro-paths`, `account-dossier` (`include_leaders=true`), or `deal-war-room` (`name`, `title`, `profile_url`, `starts_at`). Tiers already covered are not re-pulled. |
| `country` | No | — | Optional filter on `enrich_employee_list`. |
| `with_photos` | No | `true` | 0-credit `enrich_person_picture`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_company_lookup` | 2 (charged on 200 even on null match) | Domain → company `url` (skip if URL given). |
| `enrich_employee_count` | 1 with `use_cache="if-present"` (required — omitting it returns HTTP 400 on `if-recent` accounts) | Size check before tiered pulls. |
| `enrich_employee_list` | 3/employee + `boolean_role_search` (`+10`/call, `+3`/employee) + `enrich_profiles="enrich"` (`+1`/employee) = `10 + 7N` per tier; `page_size` ≤ 10 with `enrich_profiles="enrich"`; single page per call | One query per tier. |
| `enrich_person_search` (fallback) | 3 per URL returned (URL-only in MCP: `results[].profile` is `null`) | Only if a key executive tier comes back empty after post-filtering. |
| `enrich_person_profile` (fallback) | 1 each with `use_cache="if-present"` | Enrich each fallback search URL. |
| `enrich_person_picture` | 0 | Headshot URL per person. |

**Estimate:** 2 + 1 + pulled tiers × (10 + per_tier × 7). Default 3 tiers × 5 = up to **138 credits**; adding the Manager tier = 183; the old 4 tiers × 10 maximum was 323. Each tier covered by imported `leaders` saves 45 (at `per_tier=5`). Optional executive fallback: +4 per person found (`enrich_person_search` 3 + `enrich_person_profile` 1), e.g. `page_size="3"` → ≤ 12 per missed tier. No `sort_by` is used (it would add `+50`/call and `+10`/employee). Quote the maximum and confirm (always > 20).

Guardrails: balance check first; confirm before the tier pulls; `enrich_company_lookup` bills on null so never retry it; because each call returns one page of at most 10 enriched profiles, a full tier is flagged "first 10 only — there may be more".

## Workflow

1. **Pre-flight.** `enrich_credit_balance`.
2. **Resolve.** `enrich_company_lookup(company_domain=<domain>)` → `url`. Null → stop.
2b. **Import leaders (optional).** If `leaders` JSON is supplied, keep entries whose `profile_url` is present, assign each to a tier by title (C / VP / Director / Manager), dedupe by normalized `profile_url`, and label them `imported (as of <source run date>)`. Skip the pull for any tier that already has ≥ 1 imported person unless the user asks for a fresh pull; quote the reduced estimate.
3. **Size check.** `enrich_employee_count(url=<url>, employment_status="current", use_cache="if-present", coy_name_match="exclude")`. If < 50, suggest 2 tiers with `per_tier="5"`; quote the final estimate and confirm.
4. **Tiered pulls** for tiers not covered by imported leaders (one call each, `coy_name_match="exclude"`, `employment_status="current"`, `enrich_profiles="enrich"`, `page_size="<per_tier>"`):
   | Tier | `boolean_role_search` (example for Marketing) |
   |---|---|
   | C | `CMO OR "Chief Marketing Officer" OR "Chief Growth Officer"` |
   | VP | `"VP Marketing" OR "Vice President Marketing" OR "SVP Marketing"` |
   | Director | `"Director of Marketing" OR "Marketing Director" OR "Head of Marketing"` |
   | Manager (opt-in) | `"Marketing Manager" OR "Manager, Marketing"` |
   Boolean rules: quote multi-word titles, uppercase `OR`/`AND`/`NOT`, use `NOT` to exclude neighbors (e.g. `NOT "Product Marketing"` when not wanted). Dedupe people returned in more than one tier, keeping the higher tier.
   **Strict company filter:** `coy_name_match` defaults to `"include"` and pulls same-name companies (live: an unrelated `stripe-ca` profile for Stripe). Keep a person only if their `experiences[]` contains an entry whose normalized `company_linkedin_profile_url` equals the target URL with `ends_at == null`; drop subsidiaries/parent orgs unless the user asked for them, and report the dropped count.
   **Executive fallback:** if the C or VP tier is empty after filtering, offer `enrich_person_search(current_company_profile_url=<url>, current_role_title=<tier titles>, page_size="3")` and enrich each returned URL with `enrich_person_profile(profile_url=<url>, use_cache="if-present")` (+1 each), applying the same company-URL check. Quote the extra cost first.
5. **Photos.** `enrich_person_picture(person_profile_url=<url>)` for each person (0 credits).
6. **Infer structure.**
   - Parent of each node = the person in the tier above with the closest matching sub-function keyword in the title (e.g. "Demand Gen"); otherwise the most senior person in the tier above.
   - Tenure (months) = run date − current role `starts_at`; newer leaders (< 6 months) are flagged `new`.
   - Label every edge `inferred`. Never claim a confirmed reporting line.
7. **Committee roles.** Tag: Economic buyer (top tier present), Champion candidate (Director — or Manager when opted in — with most relevant title), Evaluators (remaining Directors/Managers). Without the Manager tier, say "Manager tier not pulled (opt-in)".
8. **Evidence rule.** Never fabricate signals or fields; stamp every claim with its API date (run date for list pulls, `starts_at` for tenure).

## Output Format

```markdown
## Marketing Org Chart — Acme Corp — inferred from titles/tenure, fetched 2026-12-15
| Tier | Name | Title | In role since | Tenure (mo) | Committee role | Reports to (inferred) |
|---|---|---|---|---|---|---|
| C | A. Lee | CMO | 2024-03 | 33 | Economic buyer | — |
| VP | B. Ortiz | VP Demand Gen | 2026-08 | 4 (new) | Champion candidate | A. Lee |
```

```mermaid
graph TD
  CMO["A. Lee — CMO"] -. inferred .-> VP1["B. Ortiz — VP Demand Gen (new)"]
  VP1 -. inferred .-> D1["C. Kim — Director, Growth"]
```

```json
{
  "company_url": "",
  "function": "Marketing",
  "fetched_on": "2026-12-15",
  "inferred": true,
  "people": [
    {"tier": "VP", "name": "", "title": "", "profile_url": "", "picture_url": "", "starts_at": "", "tenure_months": 4, "reports_to_inferred": "", "committee_role": "Champion candidate", "source": "pulled | imported"}
  ],
  "tiers_pulled": ["C", "VP", "Director"],
  "tiers_imported": [],
  "truncated_tiers": [],
  "credits_spent": 138
}
```

## Error Handling

| Case | Action |
|---|---|
| 401 | Invalid API key — stop; ask the user to reconnect. |
| 403 | Out of credits — render the tiers already pulled. |
| 404 | Company not found — stop; ask for a company profile URL. |
| 429 | Back off and retry the same tier call (max 3 tries). |
| 503 | Retry once; then render that tier as "unavailable". |
| `enrich_employee_count` HTTP 400 | `use_cache` was omitted — re-run with `use_cache="if-present"`. |
| Person fails company-URL post-filter | Drop (same-name/subsidiary noise); never place them in the chart. |
| Malformed `leaders` JSON | Ignore it, say so, and pull all requested tiers after re-quoting. |
| Empty tier | Show "no current matches for this title query"; suggest a broader query; no placeholder people. |
| Null lookup | Stop and report the 2-credit charge. |
