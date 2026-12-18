---
name: crm-hygiene-enrichment
description: Fill gaps in CRM or CSV rows (domain, name, profile URL) with Enrich Layer company and person data, collapse duplicate account rows onto one canonical company URL, then report per-column coverage and remaining gaps. Use for "clean up my CRM export", "enrich this CSV of accounts and contacts", "dedupe my CRM accounts", or "backfill missing firmographics".
---

# CRM Hygiene Enrichment

Deduplicate, enrich, and gap-report CRM/CSV rows with company firmographics, funding, and person profiles — contacts only on opt-in. Rows that resolve to the same canonical LinkedIn company URL are collapsed into one account at no extra lookup cost.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `rows` | Yes | — | CSV or list of `{domain, name?, profile_url?}`; extra columns are preserved. |
| `name` format | No | `First Last` | Split into `first_name` / `last_name` for person lookup. |
| `include_funding` | No | `true` | Adds `enrich_company_profile` with `funding_data="include"` + `extra="include"` (the lookup then skips `enrich_profile`; 5 credits per company either way). |
| `include_affiliates` | No | `false` | Opt-in: list `affiliated_companies[]` as "declared affiliate pages (incomplete)" — `/company/` links only. |
| `include_people` | No | `true` | Resolve/enrich person rows. |
| `include_contacts` | No | `false` | Opt-in `enrich_work_email` (and personal tools if explicitly requested). |
| `max_rows` | No | `50` | Hard cap per run. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/v2/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_disposable_email` | 0 | Optional: screen any email column. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null) | Domain → company, with `enrich_profile="enrich"`. Once per unique domain. |
| `enrich_company_profile` | 1 with `use_cache="if-present"` (+1 `funding_data`, +1 `extra`) = 3 | Firmographics + funding (`extra.total_funding_amount`) for resolved companies. |
| `enrich_person_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (no charge on null with `similarity_checks="skip"`) | Name + domain → person, with `enrich_profile="enrich"`. |
| `enrich_person_profile` | 1 base | Rows that already have `profile_url`. |
| `enrich_work_email` | 3 deducted upfront on HTTP 202 (refunded if not found) | Opt-in; async-only — rows stay `pending (async)` until delivered. |
| `enrich_personal_email` / `enrich_personal_contact` | 1 per item returned (`enrich_personal_email` with `email_validation="precise"` +1 per email) | Explicit opt-in only. |

Budget: `unique_domains × 5` (lookup 2 + profile 3 with funding; or enriched lookup 3 alone when `include_funding=false`) + `person_rows_without_url × 3` + `rows_with_url × 1` (+3 per work email; `enrich_person_profile` is 2 per URL under the `use_cache="if-recent"` default). Example: 40 rows, 25 domains, 30 lookups, 10 URLs → 125 + 90 + 10 = **~225 credits** (~235 with `if-recent`).

Guardrails:
- Run `enrich_credit_balance`, show the estimate, and get confirmation if > 20 credits or if the estimate exceeds 50% of balance.
- Deduplicate domains before any paid call; `enrich_company_lookup` charges even on null matches.
- Normalize domains (lowercase, strip `www.`, protocol, path). Skip free-mail domains (gmail.com etc.) flagged by `enrich_disposable_email` `is_free_email`.
- `enrich_work_email` is async-only (HTTP 202, 3 credits upfront, refunded if not found); supply `callback_url` if available, otherwise results appear in dashboard logs.
- **One canonical industry source per CRM sync.** Industry taxonomies differ by endpoint: `enrich_company_lookup(enrich_profile="enrich")` may return e.g. "Technology, Information and Internet" while `enrich_company_profile` returns "Software Development" for the same company. Pick ONE source per sync configuration (default with `include_funding=true`: `enrich_company_profile`; with `include_funding=false`: the enriched lookup) and never overwrite `industry` from the other endpoint, so repeated runs don't flip the field back and forth.
- **No double-enrich:** when `enrich_company_profile` runs right after the lookup, call `enrich_company_lookup` **without** `enrich_profile="enrich"` — the profile call already returns every field (same 5 credits, with `extra` + `funding_data`).
- If headcount is ever pulled with `enrich_employee_count`, always pass `url=..., coy_name_match="exclude", use_cache="if-present"` (omitting `use_cache` returns HTTP 400 on accounts defaulting to `if-recent`).

## Workflow

1. **Parse & normalize.** Load rows; normalize `domain`; split `name`; trim whitespace. Mark rows with no domain and no profile URL as `UNPROCESSABLE`.
2. **Deduplicate.** Build a unique domain set and a unique person key `(first_name, last_name, domain)`.
3. **Pre-flight.** `enrich_credit_balance`; compute budget; confirm.
4. **Companies.** For each unique domain:
   - `include_funding=true` (default): `enrich_company_lookup(company_domain=...)` (2 credits, no `enrich_profile`), then `enrich_company_profile(url=<resolved>, funding_data="include", extra="include", use_cache="if-present")` (3 credits). `extra="include"` is required — without it `extra.total_funding_amount` is never returned.
   - `include_funding=false`: `enrich_company_lookup(company_domain=..., enrich_profile="enrich")` (3 credits).
   - Null → `COMPANY_NOT_FOUND` (lookup credits still spent). `total_funding` = `extra.total_funding_amount` when present (preferred — individual `funding_data[].money_raised` values are frequently `null`); otherwise the sum of non-null `money_raised`, labeled partial. Keep `industry` from the canonical source only.
4b. **Collapse duplicate accounts (0 extra credits).** Normalize every resolved company URL (lowercase; strip scheme, `www.`/country subdomain, query, hash, trailing `/`; compare `linkedin.com/company/<slug>`). Rows whose domains or names resolve to the same canonical URL are one account: keep the most complete row as the survivor, list the others under **Duplicate CRM Rows Collapsed** with `status=DUPLICATE_OF:<row>`, and never delete user data — merge empty cells only.
4c. **Declared affiliates (opt-in, `include_affiliates=true`, 0 extra credits).** From the profile already fetched, list `affiliated_companies[]` entries whose `.link` contains `/company/` (drop `/showcase/` brand pages) as **declared affiliate pages (incomplete)** with name, industry, location, and whether the CRM already has the URL. These are self-declared page links, not ownership; never describe them as subsidiaries or a parent–subsidiary tree.
5. **People.** Rows with `profile_url` → `enrich_person_profile(profile_url=..., use_cache="if-present")`. Rows with name + domain → `enrich_person_lookup(first_name=..., last_name=..., company_domain=..., similarity_checks="skip", enrich_profile="enrich")`. Verify the current employer matches the row's company; else `MISMATCH`.
6. **Contacts (opt-in).** `enrich_work_email(profile_url=...)` → `FOUND` / `NOT_FOUND` / `pending (async)` (3 credits deducted upfront on HTTP 202).
7. **Merge.** Fill only empty cells; never overwrite user data. If an API value conflicts with an existing value, add it to a `conflicts` column.
8. **Coverage.** For each output column: `coverage % = non-empty / total rows × 100` before and after. List gaps by row.
9. **Stamp.** Add `enriched_at` (UTC date) per row. Never fabricate signals or fields — unreturned values stay blank.

Output columns: `canonical_company_url, duplicate_of, domain, company_name, company_profile_url, industry, company_size, hq_city, hq_country, founded_year, total_funding, last_round_type, last_round_date, first_name, last_name, profile_url, title, location, work_email, work_email_status, status, conflicts, enriched_at`.

## Output Format

```markdown
## CRM enrichment summary (retrieved 2026-12-15 UTC)
| Column | Before | After |
|---|---|---|
| company_name | 40% | 92% |
| title | 10% | 75% |
| work_email | 0% | 48% (6 pending) |

### Duplicate CRM Rows Collapsed
| Canonical company | LinkedIn URL | CRM rows merged |
|---|---|---|
| Example Co | https://www.linkedin.com/company/example | 3, 17, 22 |

### Declared affiliate pages (incomplete; only with `include_affiliates=true`)
| Account | Affiliate page | Industry | In CRM? |
|---|---|---|---|

### Gaps
| Row | Missing | Reason |
|---|---|---|
| 14 | company_* | COMPANY_NOT_FOUND |
```

```csv
domain,company_name,company_profile_url,industry,company_size,first_name,last_name,profile_url,title,work_email,work_email_status,status,conflicts,enriched_at
example.com,Example Co,https://www.linkedin.com/company/example,Software,201-500,Jane,Doe,https://www.linkedin.com/in/janedoe,VP Sales,,pending (async),OK,,2026-12-15
```

```json
{"coverage": {"company_name": {"before": 40.0, "after": 92.0}}, "gaps": [{"row": 14, "missing": ["company_name"], "reason": "COMPANY_NOT_FOUND"}], "credits_used_estimate": 170}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — stop the batch. |
| 403 | Credits exhausted — stop, output partial CSV with `status=NOT_RUN` for remaining rows. |
| 404 | Mark row `NOT_FOUND`, continue. |
| 429 | Exponential back-off, retry up to 3 times, then pause and report progress. |
| 503 | Retry once; mark `retry_later`. |
| Empty/null | `COMPANY_NOT_FOUND` / `PERSON_NOT_FOUND`; note company lookup credits were still spent. |
| Pending `enrich_work_email` | `work_email_status="pending (async)"` (3 credits already deducted, refunded if not found); never fill a guessed address. |
