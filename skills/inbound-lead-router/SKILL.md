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
| `rules` | No | default rules below (also in `snippets/rules.json`) | Declarative segment + owner rules. |
| `fetch_funding` | No | `borderline` | `never`, `borderline` (lazy: only when no earlier rule matched and the first undecided rule inspects funding), or `always`. |
| `mode` | No | `route` | `route` (segment + owner) or `qualify` (adds HOT / WARM / NURTURE scoring). |
| `identify_person` | No | `false` (`true` in `qualify` mode) | Run `enrichlayer_people_profile_enrich(email=...)` for business emails (1 credit on hit, 0 on 404). |
| `verify_unmatched` | No | `true` | Run `enrichlayer_contact_validate` (1 credit) on emails whose domain is not on the local free/disposable lists and does not resolve to a company. |
| `icp` / `target_titles` | No | — | Qualify mode only: target industries, employee range, countries, min funding; buyer titles/seniorities. |
| `round_robin_state` | No | in-memory | Persisted per-segment cursor so serverless instances rotate owners fairly. |
| `company_urls` | No | — | Optional `domain → company profile URL` overrides (e.g. from a CRM export) for domains that resolve ambiguously. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Find people | `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results |
| Email triage | local free/disposable lists | 0 |
| Domain → company URL | `enrichlayer_company_logo_search(q=<domain>)` | 0 |
| Name fallback for unresolved domains | `enrichlayer_company_search(q=<domain label>)` | 0 (+1 to confirm a candidate's profile) |
| Unmatched-domain check (optional) | `enrichlayer_contact_validate(email=...)` | 1 per unmatched domain |
| Firmographics | `enrichlayer_company_enrich(url=...)` | 1 per unique company |
| Funding (lazy) | `enrichlayer_company_enrich(url=..., funding="include", extra="include")` | 1 base + 1 per section that returns data (≤ 3); 0 extra sections when not on file |
| Funding (`fetch_funding="always"` or `qualify` mode) | same sections on the first call | ≤ 3 per company instead of 1 |
| Person (optional) | `enrichlayer_people_profile_enrich(email=..., activities="exclude")` | 1 on hit, 0 on 404 |

- **Estimate (stored copies):** `unique_companies × 1` + `lazy_funding_fetches × 3` + `name_fallback_candidates × 1` (only candidates passing the 4b free pre-check, for emails not already finished by `enrichlayer_contact_validate`) + `unmatched_domains × 1` + `identified_people × 1`. A confirmed fallback candidate's profile call is reused as its firmographics call (not charged twice). Free, disposable and malformed emails cost 0; domain resolution is free; 404s and errors are free. With lazy funding, companies decided by headcount alone (e.g. `enterprise-headcount`) never trigger the funding fetch.
- **Worst case:** +9 per company or person profile that has to be fetched live (not looked up in the last 30 days). The lazy funding call follows the first call for the same company, so it reads the copy just stored.
- **Confirmation:** quote the estimate and the worst case, and wait for confirmation before more than five paid calls or above 20 credits. `enrichlayer_credits_check` reads the remaining balance for free; never state a balance you have not read with it. Report the actual total as the sum of `creditCost` across all answers.
- **Dedupe first:** one company lookup per unique domain; never look up free-mail domains (gmail.com, outlook.com, etc.).
- **Work email (on request only):** `enrichlayer_people_profile_enrich(email=..., workEmail="include")` is synchronous and charges 1 per work email returned. Not part of routing.

## Workflow

1. **Load rules.** Use the user's file, else the inline default below. If the default `snippets/rules.json` cannot be read, use the inline default, say so in one line, and still assign owners. Whenever the default rules are used, say in that same line that their owners are placeholders (`@yourco.example`) and ask the user for real owners; still fill the Owner column. If the user's custom file is unreadable, ask them to paste it before any paid call. Validate: ordered `segments[]` with `when` conditions over `employees_min`, `employees_max`, `industries_any`, `countries_any`, `total_funding_min_usd`, `last_round_within_days`; plus `owners` keyed by segment with `round_robin` or `by_country` assignment. First matching segment wins; `default_segment` applies otherwise.
2. **Normalize** emails (trim, lowercase, extract domain). Reject malformed addresses (`matched_rule="invalid_email"`, segment `Rejected`) before any API call. Group by domain.
3. **Triage locally** (parent-domain aware: `sub.mailinator.com` matches `mailinator.com`), 0 credits, verdicts cached per domain. These lists match `snippets/router.ts`:
   - Free → `default_segment`, `free_email`: gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, msn.com, yahoo.com, icloud.com, me.com, aol.com, proton.me, protonmail.com, gmx.com, gmx.de, mail.com, yandex.com, zoho.com, fastmail.com.
   - Disposable → `Rejected`, `disposable_email`: mailinator.com, guerrillamail.com, 10minutemail.com, temp-mail.org, tempmail.com, yopmail.com, trashmail.com, sharklasers.com, getnada.com, dispostable.com, throwawaymail.com, maildrop.cc.
   - A domain on neither list is never rejected locally, even if it looks disposable: it goes through step 4 (and `enrichlayer_contact_validate` if unresolved).
4. **Resolve domains (free):** a `company_urls` override wins (use it for known alias domains, e.g. a company whose email domain differs from its website). Otherwise `enrichlayer_company_logo_search(q=<domain>)` and accept a match only if `domain.resolved` and `domain.original` both equal the bare domain (not a subdomain) **and** its name plausibly corresponds to the domain label (`stripe.com` → "Stripe"); take its `linkedinUrl`. Hosting/platform domains (e.g. `notion.so`, `vercel.app`) return many unrelated tenants on the same domain: if several unrelated companies share it, or none corresponds to the label, pick none (`reason="ambiguous_domain"`). Never pick a tenant by `location` or `employeeCount`. Unresolved domains continue in this order:
   - **4a. Validate first (`verify_unmatched`):** `enrichlayer_contact_validate(email=...)`. `isDisposable` → `Rejected`, `disposable_email`; `emailStatus="invalid"` → `Rejected`, `undeliverable_email`; `isConsumer` → `default_segment`, `free_email`. These rows are finished: skip 4b. As-of is `validatedAt`. On 429 after one retry, **fail open**: `check_skipped=true` and continue to 4b.
   - **4b. Name fallback (free search, optional paid confirm):** for deliverable/unknown emails only, `enrichlayer_company_search(q=<domain label, e.g. "notion">)` and take at most one plausible candidate. **Free pre-check:** if the candidate's search-result `domain.resolved` is present and differs from the email domain, do not profile it: keep `ambiguous_domain` and name the candidate in the notes. Otherwise pay 1 credit to confirm: accept only if its profile `websiteUrl` host matches the email domain (step 6 check), with `ambiguous_match=true`.
   - **Still unmatched:** `default_segment` with `no_match` (or `ambiguous_domain`), flagged for manual review. If a candidate's name equals the domain label but its website host differs (e.g. notion.so vs notion.com), keep the validator-driven outcome and add `possible_company=<name, url>`, `unconfirmed`, flagged for review; suggest adding it to `company_urls`.
5. **Budget:** compute the estimate from step 4's counts. Above 20 credits or 5 paid calls, quote estimate and worst case and wait. When under the threshold or pre-approved, do not wait, but state the estimate and worst case in one line before the first paid call, and repeat both next to the actual total. Compare both with any user-stated cap: if the estimate exceeds it, ask; if only the worst case does, proceed but say so in that line, track the running `creditCost` after each call, and stop to ask before any call that could cross the cap. Drop optional calls (4b confirmation, `enrichlayer_contact_validate`, person lookups) first.
6. **Firmographics:** `enrichlayer_company_enrich(url=<url>)` once per unique company. Check that the `websiteUrl` host equals the email domain (or is a subdomain of it); if not, discard the match, route as `ambiguous_domain` and flag for manual review. Add `funding="include", extra="include"` when `fetch_funding="always"` or `mode="qualify"`. Read `name`, `companySize.employeeCount`, `companySize.range` (`[min, max]`), the `industries[]` entry with `primary: true`, `location.country` (HQ), and `meta.updatedAt`.
   - Headcount used for rules = `companySize.employeeCount` if present, else `companySize.range[0]`. Neither present → headcount is unknown.
7. **Funding (lazy, conditional):** walk the rules top-down. Skip any rule whose non-funding conditions are not all true. Only when no earlier rule matched **and** the first still-undecided rule inspects funding (`total_funding_min_usd` / `last_round_within_days`) — and `fetch_funding` allows it — call `enrichlayer_company_enrich(url=<url>, funding="include", extra="include")`.
   - `total_funding_usd` = `funding.summary.totalFundingAmountUsd` when present, else the sum of non-null `funding.rounds[].moneyRaisedUsd` (labelled `partial_sum`). No funding section → unknown, not 0.
   - `last_round_date` = `funding.summary.lastRoundDate`, else the latest `funding.rounds[].announcedDate`. Keep its precision (`2025`, `2025-06`, `2025-06-14`); compute `days_since_last_round` from the earliest possible date for "within" checks and the latest for "older than", and treat the condition as unknown when the two disagree.
8. **Evaluate rules** top-down (interleaved with step 7). A condition whose input is missing evaluates to *unknown*; a segment matches only when all its conditions are true (unknown ≠ true). Record which rule matched.
9. **Assign owner** to every row from the rules' `owners` (never "not available"): `round_robin` cycles through the segment's list in input order; `by_country` maps HQ `location.country` to an owner with `*` as fallback. Default-segment rows get the default segment's owner or queue; `Rejected` rows get `—`.
10. **Qualify (optional, `mode="qualify"`):** if `identify_person`, `enrichlayer_people_profile_enrich(email=..., activities="exclude")`. Current role = an `experience[]` entry with no `endDate` whose `company.url` matches the company URL from step 4 (normalize trailing slashes and `www.`); use its `title`, `seniority`, `isDecisionMaker`, else `jobTitle`. Score 0–100:
    - Company fit vs `icp` (industry 15, size 15, country 10) = 40
    - Funding: round within 18 months = 15; any funding = 8 (from the funding sections)
    - Person: title matches `target_titles` or Director+ / `isDecisionMaker` = 25; Manager = 15; IC = 5; unknown = 0
    - Identity confidence: person's current company matches the email domain's company = 10
    - Product signal (if the user supplied events) = 10

    Tier: `HOT` ≥ 70, `WARM` 45–69, `NURTURE` < 45. Unknown inputs score 0; never invent titles or funding.
11. **Emit** results. Never fabricate signals or fields; stamp every claim with `meta.updatedAt` of the answer it came from. Report estimated vs actual credits (sum of `creditCost`).

**Other people at a lead's company** (e.g. "also find their VP Sales"): search by role (see [Finding people](#finding-people)), or profile people the user names by profile URL. Never guess names or titles.

**Default rules** (same as `snippets/rules.json`; use this when no file is given or the file cannot be read):

```json
{
  "default_segment": "Self-Serve",
  "segments": [
    { "id": "enterprise-headcount",   "segment": "Enterprise", "when": { "employees_min": 1000 } },
    { "id": "enterprise-funded",      "segment": "Enterprise", "when": { "employees_min": 500, "total_funding_min_usd": 50000000 } },
    { "id": "midmarket-headcount",    "segment": "Mid-Market", "when": { "employees_min": 51, "employees_max": 999 } },
    { "id": "midmarket-recent-round", "segment": "Mid-Market", "when": { "last_round_within_days": 365 } }
  ],
  "owners": {
    "Enterprise": { "mode": "by_country", "map": { "US": "maya@yourco.example", "GB": "tom@yourco.example", "*": "enterprise-queue@yourco.example" } },
    "Mid-Market": { "mode": "round_robin", "list": ["lee@yourco.example", "nora@yourco.example"] },
    "Self-Serve": { "mode": "round_robin", "list": ["queue:self-serve"] }
  }
}
```

**Fixed `matched_rule` values for non-company outcomes** (use only these; a bare `—` is the empty-cell marker):

| `matched_rule` | Segment | Owner |
|---|---|---|
| `invalid_email` | Rejected | `—` |
| `disposable_email` | Rejected | `—` |
| `undeliverable_email` | Rejected | `—` |
| `free_email` | `default_segment` | default segment's owner (e.g. `queue:self-serve`) |
| `no_match` | `default_segment` | default segment's owner, flagged for review |
| `ambiguous_domain` | `default_segment` | default segment's owner, flagged for review |

A company that matches no segment rule gets `matched_rule="default"` and the default segment's owner.

### Finding people

Use this only when the user asks for other people at a lead's company, after routing. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(vp OR head OR director) sales", "company": {"name": "<company name>"}}}, pageSize=3)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per lead the user asked about. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Email | Company | Headcount | Industry | Funding (USD) | Segment | Owner | Rule | As of |
|---|---|---|---|---|---|---|---|---|
| li@orbitpay.example | OrbitPay | 1,240 | Financial Services | — | Enterprise | maya@yourco.example | enterprise-headcount | 2026-12-10 |
| sam@gmail.com | — | — | — | — | Self-Serve | queue:self-serve | free_email | — |

When the user names the fields they want, keep Email, Company, Segment, Owner, Rule and As of plus those fields, and omit unrequested enrichment columns; otherwise use the full table.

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
| 429 | `enrichlayer_contact_validate`: one short retry, then fail open (`check_skipped=true`). Other tools: back off 1s/2s/4s, max 3 retries; if still failing, mark `status="enrichment_error"` (default segment) — never report it as `no_match`. |
| 5xx | Retry once after 5s; else `reason="upstream_unavailable"`, default segment. |
| Missing field | Never guess size, industry or funding; a missing field is "not on file", the condition is unknown, and the lead is flagged for manual review if no rule matched. |
