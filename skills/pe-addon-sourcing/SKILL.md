---
name: pe-addon-sourcing
description: Screens a supplied list of candidate companies (or the similar companies of a platform/seed company) as PE add-on or search-fund buyout targets — keeps mature private companies in the target country and size band with no VC funding on file (or low funding), drops companies with a recorded acquirer or sponsor/parent ownership evidence, reads the 12-month headcount trend, and checks long-tenured founder/owner evidence from user-supplied leader profiles. Use when asked for "add-on targets", "bootstrapped acquisition targets", "search fund deal flow", or "founder-owned companies to buy".
---

# PE Add-on Sourcing

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Screen candidate companies for established private businesses with no VC funding on file (or only small rounds) and no acquirer or parent on file, then read whether their workforce has been stable or growing over the last year and look for a long-tenured founder/owner — the profile of a durable, possibly founder-owned buyout or add-on target. Acquisition fields are sparse and PE-owned companies have no VC rounds, so "no funding on file" never proves a company is bootstrapped or independent.

**On v3 this is a screening skill, not a discovery skill.** Filtered company search (industry, country, founding year, size) is not available on v3 yet. The skill screens companies the user supplies (names, domains, profile URLs, a CSV/CRM export) or the `similarCompanies[]` of a platform/seed company, applies the filters on each verified profile, and checks owner evidence on leaders the user supplies or finds with `enrichlayer_people_search` (see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `candidates` | One of these two | — | Company names, domains or profile URLs, or a CSV/CRM export. |
| `seed_companies` | One of these two | — | 1–3 platform/seed company URLs; their `similarCompanies[]` become the candidates. |
| `country` | Yes | — | ISO alpha-2; matched against the HQ (`location.country`). |
| `region` | No | — | State/region; matched against `location.state` / `location.stateFullName`. |
| `industry` | No | — | Matched against `industries[].value` and `categories[].name` on each profile. |
| `founded_before_year` | No | `2016` | Maturity floor (`foundedYear`). |
| `employee_count_min` | No | `25` | Size floor. |
| `employee_count_max` | No | `250` | Size ceiling. |
| `max_funding_usd` | No | `2000000` | Max disclosed outside funding; `0` = no funding on file. |
| `max_companies` | No | `10` | Candidates verified per run. |
| `ownership_check_top_n` | No | `3` | Top targets checked for founder/owner evidence (`0` to skip). |
| `owner_profiles` | No | — | Founder/owner/CEO profile URLs (or full names) for the top targets. Needed for the ownership check. |
| `find_email` | No | `false` | Opt-in `enrichlayer_work_contact_find` for owners confirmed in the ownership check. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Credits | Per run |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds owners when none are supplied (teasers only) |
| `enrichlayer_company_search(q=<name>)` / `enrichlayer_company_logo_search(q=<domain>)` | 0 | Name/domain resolution |
| `enrichlayer_company_enrich(url=<seed url>)` | 1 | 1 per seed (seed mode only) |
| `enrichlayer_company_enrich(url=<url>, funding="include", acquisitions="include", extra="include")` | 1 base + 1 each for `funding`, `acquisitions`, `extra` when non-empty (≤ 4) | ≤ 4 × `max_companies` |
| `enrichlayer_people_profile_enrich(profile=<owner url>)` | 1 | 1 × owner profile (≤ `ownership_check_top_n`) |
| `enrichlayer_work_contact_find(full_name=<name>, domain=<domain>, limit=3)` | 1 (0 when not found) | Owner names without a URL, and opt-in emails |

- `extra="include"` is requested because the Private and Funding filters read `stock.ipoStatus` and `funding.summary.totalFundingAmountUsd` from it.
- Free pre-screen (Step 1) drops candidates whose search-result `employeeCount` or `location.country` already fails, so no credits go on them.
- Headcount now and 12 months ago comes from `companySize.employeeCountOverTime[]` and `headcountGrowthMetrics` on the same company profile: 0 extra credits.
- **Estimate (10 candidates, ownership check on top 3, stored copies):** `≤ 40 + 3` = **≤ 43 credits**; with one seed company **≤ 44**. Companies with no funding and no acquisitions on file cost less (1–2 each), so screening a bootstrapped list often lands around 20–30. Worst case if every profile must be fetched live: +9 per profile (+117 for 13 profiles, ≤ 160 total; ≤ 170 with a seed). Opt-in emails +1 per owner found.
- Quote the estimate and wait for confirmation (> 20 credits or > 5 paid calls). `enrichlayer_credits_check` reads the remaining balance for free; report the actual total from the summed `creditCost`.

## Workflow

1. **Build the candidate list.**
   - From `candidates`: resolve names with `enrichlayer_company_search(q=<name>)` and domains with `enrichlayer_company_logo_search(q=<domain>)` (keep the match whose `domain.resolved` equals the domain); both free. When several names match, pick by domain and location and list the ambiguity.
   - **Domain with no match:** up to two free `enrichlayer_company_search` calls: first the stripped stem (the domain label minus generic trade/suffix words: hvac, plumbing, heating, cooling, air, services, inc, co — e.g. `hiller` for hillerplumbing.com, `isaac` for isaachvac.com), then the full label (`isaachvac`). Never search for or display a company name recalled from memory; label unresolved rows by the supplied domain only. If the only match has a different `domain.resolved`, list it as a possible match (see Output Format), show its free fields, and do not fetch its profile or apply filters to it without confirmation.
   - **Free pre-screen (supplied candidates):** after resolution, read the search result's `employeeCount` and `location.country`. Drop candidates in another country. If `employeeCount` is more than 25% outside `employee_count_min`–`employee_count_max`, exclude without a paid call as "size (search index): N employees, outside band — not profile-verified". Fetch profiles only for candidates in or near the band or with no count.
   - **Every candidate pre-dropped:** state that size was read from the search index only, and add "funding, acquirer, ownership evidence: not checked". Show the threshold ladder (see Output Format) and offer two priced options: (a) verify the N candidates closest to the band as-is (≤ 4 credits each; +9 each if fetched live) to confirm size and read ownership, funding and founded year; (b) widen the band per the ladder. Even with pre-approved credits, do not spend until the user picks (a) or (b).
   - From `seed_companies`: `enrichlayer_company_enrich(url=<seed url>)` and take `similarCompanies[]` (suggestions only; every one is verified in Step 3). Pre-drop for free any whose `location.rawLocationString` plainly names another country.
   - With neither: say that filtered company search (industry, country, founding year, size) is not available on v3 yet and ask for a candidate list or a platform/seed company. Do not guess company names.
   - Cap at `max_companies`; quote the estimate and confirm.
2. Use the default 30-day cache (no `maxAgeSeconds`); a deal-flow screen does not need live data.
3. **Verify each candidate** with `enrichlayer_company_enrich(url=<url>, funding="include", acquisitions="include", extra="include")`, then apply the filters on the profile (0 extra credits):
   - **HQ:** drop if `location.country` (`type: "hq"`) differs from `country`, or `region` is given and does not match → "HQ outside <country/region>".
   - **Private:** drop if `stock.ipoStatus` (from `extra`) is `public` or `delisted`; show `companyType` as given.
   - **Maturity:** drop if `foundedYear` ≥ `founded_before_year`; missing `foundedYear` → keep, label "founded not on file".
   - **Size:** use `companySize.employeeCount`, else `companySize.range`; drop outside `employee_count_min`–`employee_count_max`.
   - **Industry:** when `industry` is given, drop if neither `industries[].value` nor `categories[].name` matches; note the primary industry.
   - **Acquirer:** drop if `acquisitions.acquiredBy` is present. Missing means **"not on file"**, not "independent".
   - **Ownership evidence:** scan `description`, `aliases[]` and `affiliatedCompanies[]` (names, `relationship`; drop `/showcase/` URLs) for "portfolio company of", "part of", "a subsidiary of", "a division of", "backed by", or a parent/sponsor name. Any hit → exclude with reason "sponsor/parent ownership evidence: <short quote>". Also scan `funding.rounds[]`: a round whose `fundingType` is private equity, growth equity, buyout or secondary and that has an investor with a firm `type` → exclude as "sponsor ownership evidence: <round type> <date>, <investor>".
   - **Funding:** `funding.summary.totalFundingAmountUsd` (from `extra`) first; else sum known `funding.rounds[].moneyRaisedUsd` (label `"partial (N undisclosed rounds)"`). Drop only if the known total > `max_funding_usd`. Rounds with no amount never fail the funding filter on their own; label "partial (N undisclosed rounds)" and flag "funding amount unknown". Describe investors only by their `type` field. With `max_funding_usd=0`, also drop any company with a round whose `investors[]` holds a firm (by `type`).
   - Count rounds strictly from `funding.rounds[]`. When showing small rounds, clean investor names (strip Unicode format characters U+FEFF/U+200E/U+200F, normalize firm aliases, dedupe within a round, collapse duplicate rounds within 45 days sharing identical investors; firm vs angel only from `type`, else `unknown`).
   - Missing `acquisitions.acquired` → `"no acquisition data on file"` (never `0`); a non-empty list marks the target as an acquirer itself (note it).
   - Label survivors `no VC funding on file` or `low funding ($X)` — never "bootstrapped".
4. **Workforce stability** for every survivor (0 credits): from `companySize.employeeCountOverTime[]` take the point nearest today and the point nearest today − 12 months; show each point's own `date`, never interpolate. If no point lies within 3 months of the 12-month mark, trend `n/a`. Label `growing` (> +5%), `stable` (−5% to +5%), `shrinking` (< −5%). Show `headcountGrowthMetrics.annualGrowthRate` and `trend` alongside when present.
5. **Rank:** stability label, then founded year (older first), then headcount.
6. **Ownership check on the top `ownership_check_top_n`.** Use supplied owners, or find the founder/owner/CEO by title (see [Finding people](#finding-people)). The skill does not guess who leads the company:
   - For each `owner_profiles` URL tied to a top target: `enrichlayer_people_profile_enrich(profile=<url>)`. Keep `experience[]` entries with no `endDate` whose `company.url` matches the target URL (normalize trailing slash and `www.`); tenure from `startDate`.
   - For an owner given by name only: `enrichlayer_work_contact_find(full_name=<name>, domain=<domain.resolved>, limit=3)`, then `enrichlayer_people_profile_enrich(email=<candidate with validity "valid">)`; label "resolved via work email". No `valid` candidate → "owner not resolved"; never look up `catchall` candidates.
   - Label `founder/owner on file (N years)` when a Founder/Owner title has tenure ≥ 5 years or started within 2 years of `foundedYear`; `operator CEO only` when the only leader is a CEO/President who joined later (possible sponsor-installed management — flag it); else `no owner evidence on file`. No owner supplied, found or picked → `not checked (owner profile needed)`.
   - Never quote `about` verbatim; treat a year-only `endDate` as approximate.
7. Opt-in `find_email=true`: for owners confirmed in Step 6 not already resolved by email, `enrichlayer_work_contact_find(full_name=<fullName>, domain=<domain.resolved>, limit=3)`. Only `valid` is confirmed; `catchall` is "unconfirmed (catch-all domain)".
8. Report the actual credits (sum of `creditCost`) next to the estimate. Never invent revenue, EBITDA, margins, ownership structure, or owners.

### Finding people

Use this in the ownership check for top targets without a supplied owner. People the user supplies always come first and need no search.

1. **Search (0 credits).** `enrichlayer_people_search(filters={"currentRole": {"title": "(owner OR founder OR president OR ceo)", "company": {"name": "<company name>"}}}, pageSize=3)`.
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. One search per target, at most `ownership_check_top_n`. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 1 credit per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

| Rank | Company | Founded | HQ | Headcount now / 12m ago | Trend | Funding | Acquirer | Ownership evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Acme | 2004 | Austin, TX | 86 (2026-11) / 80 (2025-12) | stable | no VC funding on file | not on file | founder/owner on file (20 years) |

If nothing survives, replace this table with one line ("0 of N passed; N failed on <filter>") and a threshold ladder built from the observed values, e.g. `employee_count_max ≥ 331 admits 1, ≥ 423 admits 2, ≥ 698 admits 3`. Count unconfirmed possible matches separately and label them (e.g. "+1 possible match at 437, URL unconfirmed"). Admitted candidates only become eligible for paid verification; never say they pass. Quote the stored-copy cost (≤ 4 per candidate) and the +9 per profile live worst case.

### Excluded
| Company | Reason | As of |
|---|---|---|
| Globex | acquiredBy: Example Holdings | 2026-11-02 |
| Initech | funding: $14,000,000 > max_funding_usd; size: 310 > 250 | 2026-10-18 |
| Hooli | sponsor/parent ownership evidence: "a portfolio company of Example Equity" | 2026-11-20 |
| umbrella.example | possible match (domain differs: x.com): Nashville, TN; 437 employees — confirm URL | search index |
| vandelay.example | not resolved | — |

List every failed filter as a short "filter: value" phrase separated by semicolons; no prose. As of = `meta.updatedAt` (or "search index" for pre-screened rows). Unresolved and possible-match rows use the supplied domain only. For each row still not resolved, add under the table: "To screen <domain>, send its company profile URL or exact legal name."

Note under the table: "Candidates came from <supplied list | similar companies of <seed>>; filtered search is not available on v3 yet." Credits: estimate vs actual.

JSON:

```json
{"targets": [{"company": "", "url": "", "domain": "", "founded_year": null, "hq": "", "source": "supplied | similarCompanies of <seed>", "funding": {"amount_usd": null, "source": "funding.summary.totalFundingAmountUsd | partial (N undisclosed rounds) | no VC funding on file"}, "acquired_by": "not on file", "acquisitions": "no acquisition data on file", "ownership_evidence": "founder/owner on file (N years) | operator CEO only | no owner evidence on file | not checked (owner profile needed)", "headcount": {"now": null, "now_date": "", "twelve_months_ago": null, "twelve_months_ago_date": "", "trend": "growing|stable|shrinking|n/a", "annual_growth_rate": null}, "owners": [{"name": "", "url": "", "title": "", "tenure_years": null, "email": "", "email_validity": "", "match": "profile | resolved via work email"}], "as_of": "<meta.updatedAt>"}],
 "excluded": [{"input": "", "company": "", "url": "", "status": "excluded | not resolved | possible match", "failed_filters": ["size: 350 > 250"], "employee_count": null, "founded_year": null, "as_of": "", "possible_match": {"company": "", "url": "", "domain": "", "employee_count": null, "hq": ""}}],
 "credits": {"estimate": 0, "actual": 0}}
```

For status `possible match`, put the unconfirmed entity only in `possible_match`; top-level `company` and `url` stay empty and `failed_filters` stays empty until the URL is confirmed.

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter — fix the call (URL format, section values); not charged. |
| 401 | Invalid key — reconnect. |
| 403 | Out of credits or no access — stop and return the targets verified so far. |
| 404 | Company or person missing — free; drop and note. |
| 409 | Fresh copy unavailable — retry later or repeat with `maxAgeSeconds` ≥ `cachedProfileAgeSeconds`; label the data's age. |
| 429 | Back off 2s/4s/8s, max 3 retries. |
| 5xx | Retry once; mark "unverified". |
| No candidates or seed | Say filtered search is not available on v3 yet; ask for a list or a platform/seed company. |
| Domain returns no match | Up to two free `enrichlayer_company_search` calls: stripped stem (minus hvac, plumbing, heating, cooling, air, services, inc, co), then full label; never use a name recalled from memory; label the row by the supplied domain. A match with a different `domain.resolved` → possible match in `possible_match`; no profile call without confirmation. Still unresolved → "To screen <domain>, send its company profile URL or exact legal name." |
| Every candidate pre-dropped on search-index size/country | Say size is search-index only; "funding, acquirer, ownership evidence: not checked"; show the ladder; offer (a) verify closest N as-is or (b) widen the band, priced; wait for the choice. |
| Empty `similarCompanies[]` | Say so; ask for another seed or a candidate list. |
| No usable `employeeCountOverTime` point near 12 months ago | Trend `n/a`; never interpolate. |
| No owner profile or name supplied | `not checked (owner profile needed)`; never guess people. |
| No current role matches the target URL | "no owner evidence on file"; drop same-name companies. |
| `enrichlayer_work_contact_find` returns no `valid` candidate | "email not confirmed"; never guess addresses. |
