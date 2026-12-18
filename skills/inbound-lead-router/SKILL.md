---
name: inbound-lead-router
description: Route inbound signups to Enterprise, Mid-Market, or Self-Serve and assign an owner using Enrich Layer company firmographics and declarative rules, or score them HOT / WARM / NURTURE with optional person identification. Use when asked to "route inbound leads", "segment signups by company size", "assign leads to reps", "qualify these signups", "which signups should sales contact", or "build a lead routing rule set".
---

# Inbound Lead Router

Classify each inbound email into a sales segment and owner using verified company size, industry, and funding data plus a user-supplied rule file. An optional **qualification mode** also identifies the person behind each business email and scores leads `HOT` / `WARM` / `NURTURE`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | One or more signup emails (optionally with name/source columns). |
| `rules` | No | `snippets/rules.json` | Declarative segment + owner rules (see schema below). |
| `fetch_funding` | No | `borderline` | `never`, `borderline` (lazy: only when no earlier rule matched and the first undecided rule inspects funding), or `always`. |
| `mode` | No | `route` | `route` (segment + owner) or `qualify` (adds HOT / WARM / NURTURE scoring). |
| `identify_person` | No | `false` (`true` in `qualify` mode) | Run `enrich_reverse_email` for business emails (4 credits on hit, 0 on null). |
| `icp` / `target_titles` | No | — | Qualify mode only: target industries, employee range, countries, min funding; buyer titles/seniorities. |
| `round_robin_state` | No | in-memory | Persisted per-segment cursor so serverless instances rotate owners fairly (snippet: `roundRobinState`). |
| `company_location` | No | — | ISO 3166-1 alpha-2 hint for `enrich_company_lookup`. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Balance pre-flight | `enrich_credit_balance` | 0 |
| Email triage | `enrich_disposable_email` | 0 |
| Firmographics | `enrich_company_lookup` with `company_domain`, `enrich_profile="enrich"` | 3 per unique domain (2 + 1 for `enrich_profile="enrich"`; charged on 200 even with no match) |
| Person (optional) | `enrich_reverse_email` with `lookup_depth="superficial"`, `enrich_profile="enrich"` | 4 on hit, 0 on null; only when `identify_person` |
| Funding (optional) | `enrich_company_profile` with `url`, `funding_data="include"`, `extra="include"` | 3 with `use_cache="if-present"` (1 base + 1 for `funding_data` + 1 for `extra`; 6 total per corporate domain needing funding); 4 when the `use_cache="if-recent"` default applies (new accounts) |

- `funding_data` is only returned by `enrich_company_profile` when `funding_data="include"` is set; the lookup's embedded profile does not reliably carry it. Fetch it only when `fetch_funding` requires it.
- **Estimate:** `unique_corporate_domains × 3` + `funding_fetches × 3` (`× 4` under the `if-recent` default) + `identified_people × 4`. Free/disposable/invalid emails cost 0. With lazy funding, domains decided by headcount alone (e.g. `enterprise-headcount`) never trigger the funding fetch.
- **Pre-flight:** call `enrich_credit_balance` before every batch; ask for confirmation when the estimate exceeds 20 credits.
- **Charge-on-null guard:** dedupe domains before calling `enrich_company_lookup`; never look up free-mail domains (gmail.com, outlook.com, etc.).
- No person tools are used, so no work-email or search limitations apply. If the user asks to also find the lead's work email, explain that `enrich_work_email` may be pending (webhook via `callback_url`) and is opt-in.

## Workflow

1. **Load rules.** Validate the rules file: ordered `segments[]` with `when` conditions over `employees_min`, `employees_max`, `industries_any`, `countries_any`, `total_funding_min_usd`, `last_round_within_days`; plus `owners` keyed by segment with `round_robin` or `by_country` assignment. First matching segment wins; `default_segment` applies otherwise.
2. **Normalize** emails (trim, lowercase, extract domain). Reject malformed addresses (`matched_rule="invalid_email"`, segment `Rejected`) before any API call. Group by domain.
3. **Triage** each unique email: first a local fast-path (parent-domain aware: `sub.mailinator.com` matches `mailinator.com`) (well-known free webmail such as gmail.com/outlook.com → free; common disposable providers such as mailinator.com/yopmail.com → disposable) and a per-domain verdict cache, then `enrich_disposable_email(email=...)` only for unknown domains — the live endpoint allows only ~2 calls / 30s. Disposable → `segment="Rejected"`. Free → `segment=default_segment`, `reason="free_email"`. Both 0 credits. If the disposable check still returns HTTP 429 after one short retry (or immediately in batch mode), **fail open**: treat the email as corporate with `check_skipped=true` and continue to company enrichment — never turn a valid corporate signup into `enrichment_error` because of the triage rate limit.
4. **Budget:** `enrich_credit_balance`, compute estimate, confirm if > 20 credits.
5. **Firmographics:** `enrich_company_lookup(company_domain=<domain>, enrich_profile="enrich")` once per corporate domain. Read `profile.name`, `profile.company_size` (`[min, max]`), `profile.company_size_on_linkedin`, `profile.industry`, `profile.hq.country`, and `url`.
   - Headcount used for rules = `company_size_on_linkedin` if present, else `company_size[0]`.
6. **Funding (lazy, conditional):** walk the rules top-down. Skip any rule whose non-funding conditions are not all true. Only when no earlier rule matched **and** the first still-undecided rule inspects funding (`total_funding_min_usd` / `last_round_within_days`) — and `fetch_funding` allows it — call `enrich_company_profile(url=<url>, funding_data="include", extra="include", use_cache="if-present")`. Compute `total_funding_usd` = `extra.total_funding_amount` when present (preferred — individual `funding_data[].money_raised` values are frequently `null`), falling back to the sum of non-null `funding_data[].money_raised` only when the aggregate is absent; `last_round_date` = latest `announced_date` (`YYYY-MM-DD`); `days_since_last_round` = today − `last_round_date`.
7. **Evaluate rules** top-down (interleaved with step 6). A condition whose input is null evaluates to *unknown*; a segment matches only when all its conditions are true (unknown ≠ true). Record which rule matched.
8. **Assign owner:** `round_robin` cycles through the segment's owner list in input order; `by_country` maps `hq.country` to an owner with `*` as fallback.
9. **Qualify (optional, `mode="qualify"`):** if `identify_person`, `enrich_reverse_email(email=..., lookup_depth="superficial", enrich_profile="enrich")`. Score 0–100:
   - Company fit vs `icp` (industry 15, size 15, country 10) = 40
   - Funding: round within 18 months = 15; any funding = 8 (requires the funding fetch for that domain)
   - Person: title matches `target_titles` or Director+ = 25; Manager = 15; IC = 5; unknown = 0
   - Identity confidence: person's current company matches the email domain = 10
   - Product signal (if the user supplied events) = 10

   Tier: `HOT` ≥ 70, `WARM` 45–69, `NURTURE` < 45. Unknown inputs score 0; never invent titles or funding.
10. **Emit** results. Never fabricate signals or fields; stamp every claim with its API date (`last_updated`, else call date).

Default rubric shipped in `snippets/rules.json`:

| Segment | Condition |
|---|---|
| Enterprise | headcount ≥ 1000, **or** headcount ≥ 500 and total funding ≥ $50M |
| Mid-Market | headcount 51–999, **or** last round within 365 days |
| Self-Serve | everything else, including free email and no match |

## Output Format

| Email | Company | Headcount | Industry | Funding (USD) | Segment | Owner | Rule | As of |
|---|---|---|---|---|---|---|---|---|
| li@orbitpay.com | OrbitPay | 1,240 | Financial Services | — | Enterprise | maya@yourco.example | enterprise-headcount | 2026-12-10 |
| sam@gmail.com | — | — | — | — | Self-Serve | queue:self-serve | free_email | — |

CSV columns: `email,domain,company,company_url,headcount,industry,hq_country,total_funding_usd,last_round_date,segment,owner,matched_rule,as_of,credits_spent`

JSON per lead:

```json
{
  "email": "li@orbitpay.com",
  "domain": "orbitpay.com",
  "company": { "name": "OrbitPay", "url": "https://www.linkedin.com/company/orbitpay", "headcount": 1240, "industry": "Financial Services", "hq_country": "US" },
  "funding": null,
  "segment": "Enterprise",
  "owner": "maya@yourco.example",
  "matched_rule": "enterprise-headcount",
  "as_of": "2026-12-10"
}
```

## Error Handling

| Condition | Action |
|---|---|
| Missing key | `ConfigurationError` — thrown before any call. |
| 401 | Invalid key — stop (thrown), ask the user to verify the Enrich Layer API key. |
| Other per-lead errors (4xx/5xx, invalid JSON, 30 s timeout) | That lead becomes `status="enrichment_error"` with `error`; the batch continues. |
| 403 | Insufficient credits — stop enriching, keep already-paid rows, route remaining leads to `default_segment` as `status="enrichment_error"` with `error="out_of_credits: …"` (the snippet returns this partial batch instead of throwing). |
| 404 | No company found — `segment=default_segment`, `reason="no_match"`. |
| 429 | `enrich_disposable_email`: one short retry, then fail open (`check_skipped=true`) and keep enriching. Other endpoints: exponential back-off (1s/2s/4s), max 3 retries per call; if still failing, mark the lead `status="enrichment_error"` (default segment) — never report it as `no_match`. |
| 503 | Retry once after 5s; else `reason="upstream_unavailable"`, default segment. |
| Empty/null match | Never guess size or industry; the lead goes to `default_segment` and is flagged for manual review. |
| Pending `enrich_work_email` | Only if the user opted in: report `work_email_status="pending (async)"` (3 credits deducted upfront on HTTP 202, refunded if not found) and keep routing on firmographics. |

`snippets/router.ts` runs directly on Node 26 `node --strip-types` (explicit class fields, no constructor parameter properties), validates `rules` on load (`validateRules`), and only executes its CLI block when run as the entry script.
