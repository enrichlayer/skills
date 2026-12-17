---
name: inbound-lead-router
description: Route inbound signups to Enterprise, Mid-Market, or Self-Serve and assign an owner using Enrich Layer company profiles (headcount, industry, HQ country, funding) and declarative rules, or score them HOT / WARM / NURTURE with optional person identification by email. Use when asked to "route inbound leads", "segment signups by company size", "assign leads to reps", "qualify these signups", "which signups should sales contact", or "build a lead routing rule set".
---

# Inbound Lead Router

Classify each inbound email into a sales segment and owner using company size, industry, and funding data plus a user-supplied rule file. An optional **qualification mode** also identifies the person behind each business email and scores leads `HOT` / `WARM` / `NURTURE`.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | One or more signup emails (optionally with name/source columns). |
| `rules` | No | `snippets/rules.json` | Declarative segment + owner rules (see schema below). |
| `fetch_funding` | No | `borderline` | `never`, `borderline` (lazy: only when no earlier rule matched and the first undecided rule inspects funding), or `always`. |
| `mode` | No | `route` | `route` (segment + owner) or `qualify` (adds HOT / WARM / NURTURE scoring). |
| `identify_person` | No | `false` (`true` in `qualify` mode) | Run `get_person_profile(email=...)` for business emails (1 credit on hit, 0 on 404). |
| `verify_unmatched` | No | `true` | Run `validate_email` (1 credit) on emails whose domain is not on the local free/disposable lists and does not resolve to a company. |
| `icp` / `target_titles` | No | — | Qualify mode only: target industries, employee range, countries, min funding; buyer titles/seniorities. |
| `round_robin_state` | No | in-memory | Persisted per-segment cursor so serverless instances rotate owners fairly. |
| `company_urls` | No | — | Optional `domain → company profile URL` overrides (e.g. from a CRM export) for domains that resolve ambiguously. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Email triage | local free/disposable lists | 0 |
| Domain → company URL | `search_company_logos(q=<domain>)` | 0 |
| Unmatched-domain check (optional) | `validate_email(email=...)` | 1 per unmatched domain |
| Firmographics | `get_company_profile(url=...)` | 1 per unique company |
| Funding (lazy) | `get_company_profile(url=..., funding="include", extra="include")` | 1 base + 1 per section that returns data (≤ 3); 0 extra sections when not on file |
| Funding (`fetch_funding="always"` or `qualify` mode) | same sections on the first call | ≤ 3 per company instead of 1 |
| Person (optional) | `get_person_profile(email=..., activities="exclude")` | 1 on hit, 0 on 404 |

- **Estimate (stored copies):** `unique_companies × 1` + `lazy_funding_fetches × 3` + `unmatched_domains × 1` + `identified_people × 1`. Free, disposable and malformed emails cost 0; domain resolution is free; 404s and errors are free. With lazy funding, companies decided by headcount alone (e.g. `enterprise-headcount`) never trigger the funding fetch.
- **Worst case:** +9 per company or person profile that has to be fetched live (not looked up in the last 30 days). The lazy funding call follows the first call for the same company, so it reads the copy just stored.
- **Confirmation:** quote the estimate and the worst case, and wait for confirmation before more than five paid calls or above 20 credits. There is no credit-balance tool on v3: never state the remaining balance. Report the actual total as the sum of `creditCost` across all answers.
- **Dedupe first:** one company lookup per unique domain; never look up free-mail domains (gmail.com, outlook.com, etc.).
- **Work email (on request only):** `get_person_profile(email=..., workEmail="include")` is synchronous and charges 1 per work email returned. Not part of routing.

## Workflow

1. **Load rules.** Validate the rules file: ordered `segments[]` with `when` conditions over `employees_min`, `employees_max`, `industries_any`, `countries_any`, `total_funding_min_usd`, `last_round_within_days`; plus `owners` keyed by segment with `round_robin` or `by_country` assignment. First matching segment wins; `default_segment` applies otherwise.
2. **Normalize** emails (trim, lowercase, extract domain). Reject malformed addresses (`matched_rule="invalid_email"`, segment `Rejected`) before any API call. Group by domain.
3. **Triage locally** (parent-domain aware: `sub.mailinator.com` matches `mailinator.com`): well-known free webmail such as gmail.com/outlook.com → `segment=default_segment`, `reason="free_email"`; common disposable providers such as mailinator.com/yopmail.com → `segment="Rejected"`. Both 0 credits. Cache verdicts per domain.
4. **Resolve domains (free):** `search_company_logos(q=<domain>)` for each remaining domain. Keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`; a `company_urls` override wins. Several matches with that domain → pick by `location` and `employeeCount` and flag `ambiguous_match=true`.
   - No match and `verify_unmatched`: `validate_email(email=...)`. `isDisposable` → `Rejected`; `isConsumer` → `default_segment`, `reason="free_email"`; otherwise `default_segment`, `reason="no_match"`, flagged for manual review. On 429 after one retry, **fail open**: `reason="no_match"`, `check_skipped=true`.
5. **Budget:** compute the estimate from step 4's counts, quote it with the worst case, and confirm if > 20 credits or > 5 paid calls.
6. **Firmographics:** `get_company_profile(url=<url>)` once per unique company (add `funding="include", extra="include"` when `fetch_funding="always"` or `mode="qualify"`). Read `name`, `companySize.employeeCount`, `companySize.range` (`[min, max]`), the `industries[]` entry with `primary: true`, `location.country` (HQ), and `meta.updatedAt`.
   - Headcount used for rules = `companySize.employeeCount` if present, else `companySize.range[0]`. Neither present → headcount is unknown.
7. **Funding (lazy, conditional):** walk the rules top-down. Skip any rule whose non-funding conditions are not all true. Only when no earlier rule matched **and** the first still-undecided rule inspects funding (`total_funding_min_usd` / `last_round_within_days`) — and `fetch_funding` allows it — call `get_company_profile(url=<url>, funding="include", extra="include")`.
   - `total_funding_usd` = `funding.summary.totalFundingAmountUsd` when present, else the sum of non-null `funding.rounds[].moneyRaisedUsd` (labelled `partial_sum`). No funding section → unknown, not 0.
   - `last_round_date` = `funding.summary.lastRoundDate`, else the latest `funding.rounds[].announcedDate`. Keep its precision (`2025`, `2025-06`, `2025-06-14`); compute `days_since_last_round` from the earliest possible date for "within" checks and the latest for "older than", and treat the condition as unknown when the two disagree.
8. **Evaluate rules** top-down (interleaved with step 7). A condition whose input is missing evaluates to *unknown*; a segment matches only when all its conditions are true (unknown ≠ true). Record which rule matched.
9. **Assign owner:** `round_robin` cycles through the segment's owner list in input order; `by_country` maps HQ `location.country` to an owner with `*` as fallback.
10. **Qualify (optional, `mode="qualify"`):** if `identify_person`, `get_person_profile(email=..., activities="exclude")`. Current role = an `experience[]` entry with no `endDate` whose `company.url` matches the company URL from step 4 (normalize trailing slashes and `www.`); use its `title`, `seniority`, `isDecisionMaker`, else `jobTitle`. Score 0–100:
    - Company fit vs `icp` (industry 15, size 15, country 10) = 40
    - Funding: round within 18 months = 15; any funding = 8 (from the funding sections)
    - Person: title matches `target_titles` or Director+ / `isDecisionMaker` = 25; Manager = 15; IC = 5; unknown = 0
    - Identity confidence: person's current company matches the email domain's company = 10
    - Product signal (if the user supplied events) = 10

    Tier: `HOT` ≥ 70, `WARM` 45–69, `NURTURE` < 45. Unknown inputs score 0; never invent titles or funding.
11. **Emit** results. Never fabricate signals or fields; stamp every claim with `meta.updatedAt` of the answer it came from. Report estimated vs actual credits (sum of `creditCost`).

**Not available on v3 yet:** finding other people at a lead's company (e.g. "also find their VP Sales") needs person search or role lookup, which v3 does not have. Say so, and offer to profile people the user names by profile URL; never guess names or titles.

Default rubric shipped in `snippets/rules.json`:

| Segment | Condition |
|---|---|
| Enterprise | headcount ≥ 1000, **or** headcount ≥ 500 and total funding ≥ $50M |
| Mid-Market | headcount 51–999, **or** last round within 365 days |
| Self-Serve | everything else, including free email and no match |

## Output Format

| Email | Company | Headcount | Industry | Funding (USD) | Segment | Owner | Rule | As of |
|---|---|---|---|---|---|---|---|---|
| li@orbitpay.example | OrbitPay | 1,240 | Financial Services | — | Enterprise | maya@yourco.example | enterprise-headcount | 2026-12-10 |
| sam@gmail.com | — | — | — | — | Self-Serve | queue:self-serve | free_email | — |

CSV columns: `email,domain,company,company_url,headcount,industry,hq_country,total_funding_usd,last_round_date,segment,owner,matched_rule,updated_at,credits_spent`

JSON per lead:

```json
{
  "email": "li@orbitpay.example",
  "domain": "orbitpay.example",
  "company": { "name": "OrbitPay", "url": "https://www.linkedin.com/company/orbitpay", "employeeCount": 1240, "industry": "Financial Services", "hqCountry": "US" },
  "funding": null,
  "segment": "Enterprise",
  "owner": "maya@yourco.example",
  "matched_rule": "enterprise-headcount",
  "updatedAt": "2026-12-10",
  "creditCost": 1
}
```

Qualify mode adds `person` (`fullName`, `title`, `seniority`, `isDecisionMaker`, `url`), `score`, a score breakdown, and `tier`.

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or email) — mark that lead `status="enrichment_error"` with the message; the batch continues. |
| 401 | Invalid or missing key — stop, ask the user to reconnect the Enrich Layer MCP server. |
| 403 | Out of credits or no access — stop enriching, keep already-paid rows, route remaining leads to `default_segment` as `status="enrichment_error"` with `error="out_of_credits"`, and report the actual credits spent. |
| 404 | No company or person found (free) — company: `segment=default_segment`, `reason="no_match"`; person: `person=null`, score 0 for person. |
| 409 | Fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the row with its age. Not charged. |
| 429 | `validate_email`: one short retry, then fail open (`check_skipped=true`). Other tools: back off 1s/2s/4s, max 3 retries; if still failing, mark `status="enrichment_error"` (default segment) — never report it as `no_match`. |
| 5xx | Retry once after 5s; else `reason="upstream_unavailable"`, default segment. |
| Missing field | Never guess size, industry or funding; a missing field is "not on file", the condition is unknown, and the lead is flagged for manual review if no rule matched. |
