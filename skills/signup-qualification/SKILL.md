---
name: signup-qualification
description: Qualify a batch of product signup emails with Enrich Layer — filter free and disposable addresses at zero cost, identify the person and company behind business emails, and rank product-qualified leads. Use for "score today's signups", "which trial users are worth a sales call", or "PQL triage".
---

# Signup Qualification

Turn raw signup emails into a ranked PQL list for sales, spending credits only on business addresses.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | List/CSV of signup emails; optional `signup_date`, `product_events` columns. |
| `icp` | No | — | Target industries, employee range, countries, min funding. |
| `target_titles` | No | — | Titles/seniorities that count as buyers. |
| `identify_person` | No | `true` | Run `enrich_reverse_email` for business emails. |
| `max_paid_rows` | No | `50` | Cap on business emails processed. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight. |
| `enrich_disposable_email` | 0 (~2 calls / 30s live rate limit) | `is_disposable_email` / `is_free_email` triage for domains not resolved by the local fast-path or cache. |
| `enrich_reverse_email` | 3 + 1 with `enrich_profile="enrich"` = 4 (no charge on null with `lookup_depth="superficial"`) | Person behind a business email. |
| `enrich_company_lookup` | 2 + 1 with `enrich_profile="enrich"` = 3 (charged on 200 even on null) | Domain → company, `enrich_profile="enrich"`. Once per unique domain. |
| `enrich_company_profile` | 1 base (+1 `funding_data`; +1 under the `use_cache="if-recent"` default) | Funding for resolved companies. |

Budget: `business_emails × 4 + unique_domains × 5` (`× 6` under the `if-recent` default). Example: 100 signups → 40 business, 30 domains → 160 + 150 = **~310 credits** (~340 with `if-recent`).

Guardrails:
- Screen every email before any paid call: local free-webmail/disposable domain lists first, then a per-domain verdict cache, then `enrich_disposable_email` only for unknown domains (live limit ~2 calls / 30s).
- If headcount is ever checked with `enrich_employee_count`, always pass `url=..., coy_name_match="exclude", use_cache="if-present"` (omitting `use_cache` returns HTTP 400 on accounts defaulting to `if-recent`).
- `enrich_credit_balance`, then quote the estimate and confirm if > 20 credits.
- Always `lookup_depth="superficial"` on reverse email.
- Deduplicate domains; company lookup charges even on null matches.
- Work and personal email tools are not needed — the signup email is already known.

## Workflow

1. **Normalize.** Lowercase, trim, dedupe emails; reject malformed addresses as `INVALID`.
2. **Free triage.** Classify known free webmail (gmail.com, outlook.com, …) and common disposable providers (mailinator.com, yopmail.com, …) locally; reuse cached per-domain verdicts; call `enrich_disposable_email(email=...)` only for unknown domains and cache the result. On HTTP 429, **fail open** — treat the email as business with `check_skipped=true` so valid corporate leads are still qualified. `is_disposable_email=true` → `DISPOSABLE` (drop). `is_free_email=true` → `CONSUMER` (keep, unscored; optional reverse lookup only if the user asks).
3. **Pre-flight.** `enrich_credit_balance`; estimate on remaining business emails; confirm.
4. **Company.** Per unique domain: `enrich_company_lookup(company_domain=..., enrich_profile="enrich")`, then `enrich_company_profile(url=..., funding_data="include", use_cache="if-present")`. Total funding = `extra.total_funding_amount` when present (preferred — individual `funding_data[].money_raised` values are frequently `null`), else the sum of non-null `money_raised` labeled partial.
5. **Person.** If `identify_person`: `enrich_reverse_email(email=..., lookup_depth="superficial", enrich_profile="enrich")`.
6. **Score 0–100.**
   - Company fit (industry 15, size 15, country 10) = 40
   - Funding: round within 18 months = 15; any funding = 8
   - Person: title matches `target_titles` or Director+ = 25; Manager = 15; IC = 5; unknown = 0
   - Identity confidence: person's current company matches email domain = 10
   - Product signal (if user supplied events): 10
   Tier: `HOT` ≥ 70, `WARM` 45–69, `NURTURE` < 45.
7. **Rank & report.** Sort by score, then signup date. Stamp the retrieval date. Never fabricate signals or fields; unknown inputs score 0.

## Output Format

```markdown
## Signup qualification — 100 signups (retrieved 2026-12-15 UTC)
Disposable: 7 · Consumer: 53 · Business: 40 · HOT: 6 · WARM: 14
| Rank | Email | Person / Title | Company | Size | Last round | Score | Tier |
|---|---|---|---|---|---|---|---|
| 1 | jane@example.com | Jane Doe / VP Engineering | Example Co | 201-500 | Series B (2026-05) | 88 | HOT |
```

```json
{
  "retrieved_at": "2026-12-15",
  "summary": {"total": 100, "disposable": 7, "consumer": 53, "business": 40, "hot": 6, "warm": 14, "nurture": 20},
  "leads": [{"email": "jane@example.com", "class": "BUSINESS", "profile_url": "...", "title": "VP Engineering",
    "company_url": "...", "company_name": "Example Co", "employee_range": "201-500", "last_round": {"type": "Series B", "date": "2026-05"},
    "score": 88, "tier": "HOT", "score_breakdown": {"company_fit": 40, "funding": 15, "person": 25, "identity": 8, "product": 0}}],
  "credits_used_estimate": 240
}
```

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid API key — stop. |
| 403 | Credits exhausted — stop; return triage + partial scores. |
| 404 | Company/profile not found → score that component 0. |
| 429 | `enrich_disposable_email`: fail open (`check_skipped=true`) and continue — never drop a business lead because triage was rate limited. Other tools: back off and retry up to 3 times. |
| 503 | Retry once; mark `retry_later`. |
| Empty/null | Reverse email null → person component 0 (no charge). Company lookup null → `COMPANY_NOT_FOUND` (lookup credits spent). |
| Pending `enrich_work_email` | Not used; signup email is already known. |
