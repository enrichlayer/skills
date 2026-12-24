---
name: tech-adoption-signals
description: Finds honest, evidence-tiered signals that a company uses a given tool or technology from the company profile's detected website technologies and software products, its post archive, and (optionally) skills on employee profiles the user supplies. Use when asked "does X use [tool]", "which accounts run [technology]", "tech adoption signals", or "technographic-style prospecting" for a known account list.
---

# Tech Adoption Signals

> **In Claude, results go in a sheet.** Whenever this skill returns a list of rows (companies, people, accounts, rounds), create a Claude Sheet for it — the Sheets artifact, which opens in the side panel — with one row per result and the columns from Output Format. Do this without being asked, including for partial results, and do not print the rows as a table in chat: give only a short summary and the cost there. If the user gave a file or a list, keep their rows and columns and add the new columns beside them. Print a Markdown table only when a sheet cannot be created.

Check a list of accounts for evidence that they use a tool, labeling every match with its evidence tier and confidence instead of claiming a verified install base.

Reduced scope on v3: job search and job postings are not available on v3 yet, so this skill does not read posting descriptions. It uses the company profile's `technologies` and `products` lists, the company's posts, the skills of employee profiles the user supplies, and a count of employees who list the tool (`enrichlayer_people_search`; see [Finding people](#finding-people)).

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `tools` | Yes | — | 1–3 tool or technology names (e.g. `Snowflake`, `dbt`). |
| `accounts` | Yes | — | Company domains or company profile URLs to check. To build the account list first, use `icp-account-list` or `lookalike-accounts`. |
| `max_accounts` | No | `10` | Cap per run. |
| `window` | No | `90d` | Only company posts with a `publishedDate` inside this window count as evidence. |
| `employee_profiles` | No | — | Profile URLs of people at an account (e.g. from a CRM export). Needed for employee-skill evidence: when left out, the skill can count and find people (see [Finding people](#finding-people)). Max 5 per account. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrichlayer_people_search(filters=..., pageSize=10)` | 0; each person returned uses one of the plan's free results | Finds people who list the tool as a skill when none are supplied (teasers only) |
| `enrichlayer_company_logo_search` | 0 | Resolve a domain to its company profile URL (`linkedinUrl`); pick per step 2. |
| `enrichlayer_company_enrich` | 1 (no paid sections requested); +9 if fetched live | `websiteUrl` (the site the technologies were detected on), `technologies.items[]` (a short sample of web technologies, plus `technologies.count`), `products.items[]` (a short sample of software detected or listed as used by the company, may overlap with web technologies, with `status`, plus `products.count`), `jobs.count` (context only), `meta.updatedAt`. |
| `enrichlayer_company_posts` | 0 | Post archive, newest first; scan `title` for the tool name. |
| `enrichlayer_people_profile_enrich` | 2 with `careerInsight="include"` (1 base + 1); +9 if fetched live | Optional: `careerInsight.skills` and current role in `experience[]` for supplied or picked employee profiles. |

**Per account:** company profile 1 + posts 0 = **1 credit per account**, for any number of tools (one profile serves all tools). Each user-supplied employee profile adds 2. Examples (stored copies): 10 accounts × 1–3 tools = **10 credits**; 10 accounts plus 3 employee profiles each = 10 + 60 = **70 credits**. Worst case adds 9 per profile that must be fetched live (10 accounts: up to 100; with 30 employee profiles: up to 70 + 360 = 430). 404s and errors are free.

Guardrails:
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.
- Dedupe domains and URLs before calling; never repeat a 404.
- Do not pass `maxAgeSeconds` unless the user asks for fresh data (the 30-day default avoids the +9 live fetch).
- Request no company sections: `technologies`, `products`, `jobs` and `meta` come with the base profile.
- `technologies` and `products` show a short sample (often far fewer than `count`). Always report "<shown> of <count> shown"; when shown/count is below about 20%, say that tier "cannot rule the tool in or out". Absence is never proof of non-use.
- `jobs.count` is a number of open postings with no titles or descriptions. Show it as hiring context only; never present it as evidence for a tool. A round maximum (e.g. 1000) may be a cap: report it as "1,000+ (possibly capped)".

## Workflow

1. **Estimate.** Count accounts and supplied employee profiles; quote the stored-copy estimate and the live worst case; confirm if > 5 paid calls or > 20 credits.
2. **Resolve.** For each domain, `enrichlayer_company_logo_search(q=<domain>)`, then pick one match and take its `linkedinUrl`. Never pick on `domain.resolved` alone: sub-brands and unrelated pages often share it (e.g. "DoorDash for Business", 92 employees, resolves to doordash.com; the main DoorDash page resolves to careersatdoordash.com).
   1. Among matches whose `domain.resolved` equals the domain, prefer the one whose `domain.original` also equals it and whose `companyName` matches the domain's brand label.
   2. If none passes, accept a match whose `companyName` equals the brand label and whose `employeeCount` is clearly the largest, even if its domain differs; flag "domain mismatch: profile lists <domain.resolved>".
   3. If neither gives one clear candidate, record "unresolved domain", list the top 3 candidates (`companyName`, `domain.resolved`, `employeeCount`) for the user, and skip; do not guess.
3. **Company profile (once per account).** `enrichlayer_company_enrich(url=<company url>)`.
   1. Record `websiteUrl`. If its domain differs from the input domain, caveat: "website technologies are for <websiteUrl>, not <input domain>".
   2. Match each tool name (case-insensitive, whole word) against `technologies.items[].name` and `products.items[].name`. Record the item's `categories` or `status`, "<shown> of <count> shown" for each list, and `meta.updatedAt` as the source date.
   3. A `products.items[]` entry whose `status` says the company does not use the product is recorded as "listed as not used", not as adoption.
   4. Record `jobs.count` as context ("N open postings on profile"; a round maximum such as 1000 → "1,000+ (possibly capped)"). 0 means none listed there; the company may recruit elsewhere.
4. **Company posts (free).** `enrichlayer_company_posts(url=<company url>, page=1, pageSize=50)`. Count the posts whose `publishedDate` is inside `window` (not the page size, not undated posts) and report that number as coverage. Scan their `title` for the tool name; keep matches with a ≤ 20-word quote and the post `url`. Read `page=2` only if every post on page 1 is inside the window. Word a negative as "no post excerpt in the window names <tool>".
5. **Employee skills (on request).** Count people who list the tool (see [Finding people](#finding-people)). For each supplied URL, `enrichlayer_people_profile_enrich(profile=<url>, careerInsight="include")`. Count the person only if an `experience[]` entry with no `endDate` has a `company.url` matching the account URL (normalize trailing slashes and `www.`), and `careerInsight.skills` contains the tool. When it was not asked for, write "Employee-skill check: not run."
6. **Not checked.** Say so once in the report: job-posting text (job search and job profiles) is not available on v3 yet. Do not infer stack from `jobs.count`, `relatedProfiles[]` or guessed names, and do not spend credits trying.
7. **Tag evidence tier and confidence:**
   | Tier | Rule | Confidence |
   |---|---|---|
   | `Product Listing` | Tool in `products.items[]` with an in-use `status` | High |
   | `Web Technology` | Tool in `technologies.items[]` (detected on `websiteUrl`) | High |
   | `Company Post` | Tool named in a post `title` excerpt inside the window | Medium |
   | `Employee Skill` — 2+ supplied profiles | Current employees from the supplied list whose `careerInsight.skills` lists the tool | Medium |
   | `Employee Skill` — 1 supplied profile | One current employee lists the tool | Low |
   Two or more independent tiers for one company raise confidence by one level (max High).
8. **Caveats, always shown.** `technologies` covers the public website at `websiteUrl` only, so back-office tools (warehouses, ETL) rarely appear there. `technologies` and `products` show only a short sample of `count`. Post titles are truncated excerpts (about the first 150 characters); a tool named later in the post is not seen. Posts can mention a partner or an evaluation, not a deployment. Skills are self-reported and can be stale. This is proxy evidence, not an installed-software inventory.
9. **Dates.** Never fabricate signals or fields; stamp every claim with its date (`publishedDate` for posts, `meta.updatedAt` for profiles).

### Finding people

Use this when the user asks for employee-skill evidence and gave no `employee_profiles`. People the user supplies always come first and need no search.

1. **Search (0 credits).**
   - People listing the tool (count only): `enrichlayer_people_search(filters={"skills": "dbt", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=0)`
   - A few of them: `enrichlayer_people_search(filters={"skills": "dbt", "currentRole": {"company": {"name": "<company name>"}}}, pageSize=5)`
   Search by company `name` (`domain` finds fewer people), then drop teasers whose `currentRoles[].company.domain` is another company's. `totalCount` comes with no names, so also check a few teasers for the right company before using it. Report "about N profiles at the company list the skill", which shows familiarity, not that the company uses the tool. The count needs no profile lookup. `title` takes words with `OR` and parentheses; a quoted phrase matches only the whole title.
2. **Show the teasers:** first name, masked last name, current role and location. They are unverified matches; never complete a masked name.
3. **Quote and confirm:** 2 credits per person the user picks, +9 each if fetched live. Then `enrichlayer_people_profile_enrich(personId="<personId>")` for those people only, with the same sections and checks as for a supplied profile.
4. **Limits:** each person returned uses one of the plan's free results (`freeResults`), and so does a search that finds nobody. A page has at most 25 people; for the next one send `nextToken` with the same filters. The rate limit is low: no guess searches, and wait when a call is refused. If the free results run out, say when they reset and ask for profile URLs. The search is in beta. Ask for contact sections only when the user wants contact details.

## Output Format

```markdown
## Tech Adoption Signals — Snowflake — run 2026-12-15
Verdict: Snowflake evidence at acme.example (High) and globex.example (Low); no evidence found at initech.example.

| Account | Resolved as | Evidence tier | Confidence | Evidence | Source date |
|---|---|---|---|---|---|
| acme.example | Acme (exact domain) | Product Listing + Company Post | High | `products.items[]`: Snowflake (in use); post: "…moved our analytics to Snowflake…" | updated 2026-12-01; posted 2026-11-20 |
| globex.example | Globex (exact domain) | Employee Skill — 1 supplied profile | Low | 1 of 3 supplied current employees lists Snowflake (`careerInsight.skills`) | updated 2026-11-28 |
| initech.example | Initech (domain mismatch: profile lists careers.initech.example) | — | — | No evidence found; see below | updated 2026-12-03 |

### What was checked — initech.example
(Add this block for runs of three or fewer accounts, and for every account with no evidence.)
| Source | Result | Coverage | Source date |
|---|---|---|---|
| Product Listing | Not in sample | 4 of 60 shown — cannot rule the tool in or out | updated 2026-12-03 |
| Web Technology | Not in sample (detected on https://careers.initech.example/) | 5 of 42 shown — cannot rule the tool in or out | updated 2026-12-03 |
| Company Post | No post excerpt in the window names Snowflake | 18 posts in 90-day window | 2026-09-16 – 2026-12-10 |
| Employee Skill | Not run (no profiles supplied) | — | — |
Hiring context: 7 open postings on profile. Caveat: website technologies are for careers.initech.example, not initech.example.

Not checked: job-posting text (not available on v3 yet).
Credits: estimate 9 (3 company profiles × 1 + 3 employee profiles × 2; worst case 63 if all 6 are fetched live); actual 9.
```

```json
{
  "tool": "Snowflake",
  "run_date": "2026-12-15",
  "accounts": [
    {
      "company": "acme.example",
      "company_url": "",
      "resolved_domain": "acme.example",
      "match_note": "exact domain",
      "website_scanned": "https://acme.example/",
      "confidence": "High",
      "jobs_count": 12,
      "jobs_count_possibly_capped": false,
      "evidence": [
        {"tier": "Product Listing", "source": "products.items[]", "item": "Snowflake", "status": "", "date": "2026-12-01"},
        {"tier": "Company Post", "source_url": "", "quote": "", "date": "2026-11-20"}
      ],
      "checked": [
        {"source": "Product Listing", "result": "match", "shown": 4, "count": 60, "date": "2026-12-01"},
        {"source": "Web Technology", "result": "not in sample", "shown": 5, "count": 42, "date": "2026-12-01"},
        {"source": "Company Post", "result": "match", "shown": 18, "count": 18, "date": "2026-11-20"},
        {"source": "Employee Skill", "result": "not run", "shown": 0, "count": 0, "date": ""}
      ]
    }
  ],
  "not_available_on_v3": ["job postings"],
  "caveat": "Proxy evidence from website technologies, product listings, posts and self-reported skills; not a verified install base.",
  "credits_estimate": 9,
  "credits_worst_case": 63,
  "credits_spent": 9
}
```

## Error Handling

| Case | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed URL or quoted number) — fix the call once; otherwise skip the account and note it. |
| 401 | Invalid or missing API key — stop and ask the user to reconnect. |
| 403 | Out of credits or no access — stop, return the evidence gathered so far, report the actual `creditCost` total. |
| 404 | Company or profile not found (free) — record "not found", continue. |
| 409 | Fresh copy unavailable and the stored one is older than `maxAgeSeconds` — retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age (free). |
| 429 | Back off and retry the same call (max 3 tries). |
| 5xx | Retry once after a pause; then mark "temporarily unavailable". |
| `technologies` / `products` missing | Report "not on file", not "none". |
| No matches in any tier | Report "no evidence found" — absence is not proof of non-use. |
| Unresolved domain | Record "unresolved domain" and list the top candidates (step 2.3); do not guess a company. |
| Asked for job-posting or employee-count evidence | State that job-posting text is not available on v3 yet; count employees who list the skill with a people search (see [Finding people](#finding-people)). |
