---
name: tech-adoption-signals
description: Finds honest, evidence-tiered signals that a company uses a given tool or technology from the company profile's detected website technologies and software products, its post archive, and (optionally) skills on employee profiles the user supplies. Use when asked "does X use <tool>", "which accounts run <technology>", "tech adoption signals", or "technographic-style prospecting" for a known account list.
---

# Tech Adoption Signals

Check a list of accounts for evidence that they use a tool, labeling every match with its evidence tier and confidence instead of claiming a verified install base.

Reduced scope on v3: job search, job postings and employee search are not available on v3 yet, so this skill no longer reads posting descriptions or counts employees who list a tool as a skill. It uses the company profile's `technologies` and `products` lists, the company's posts, and the skills of employee profiles the user supplies.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `tools` | Yes | — | 1–3 tool or technology names (e.g. `Snowflake`, `dbt`). |
| `accounts` | Yes | — | Company domains or company profile URLs to check. To build the account list first, use `icp-account-list` or `lookalike-accounts`. |
| `max_accounts` | No | `10` | Cap per run. |
| `window` | No | `90d` | Only company posts with a `publishedDate` inside this window count as evidence. |
| `employee_profiles` | No | — | Profile URLs of people at an account (e.g. from a CRM export). Needed for employee-skill evidence: v3 cannot list or search a company's employees yet. Max 5 per account. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `search_company_logos` | 0 | Resolve a domain to its company profile URL (`linkedinUrl`), keeping the match whose `domain.resolved` equals the domain. |
| `get_company_profile` | 1 (no paid sections requested); +9 if fetched live | `technologies.items[]` (top 10 web technologies on the company website, plus `technologies.count`), `products.items[]` (up to 10 software products with `status`, plus `products.count`), `jobs.count` (context only), `meta.updatedAt`. |
| `get_company_posts` | 0 | Post archive, newest first; scan `title` for the tool name. |
| `get_person_profile` | 2 with `careerInsight="include"` (1 base + 1); +9 if fetched live | Optional: `careerInsight.skills` and current role in `experience[]` for user-supplied employee profiles. |

**Per account:** company profile 1 + posts 0 = **1 credit per account**, for any number of tools (one profile serves all tools). Each user-supplied employee profile adds 2. Examples (stored copies): 10 accounts × 1–3 tools = **10 credits**; 10 accounts plus 3 employee profiles each = 10 + 60 = **70 credits**. Worst case adds 9 per profile that must be fetched live (10 accounts: up to 100; with 30 employee profiles: up to 70 + 360 = 430). 404s and errors are free.

Guardrails:
- There is no credit-balance tool. Quote the stored-copy estimate and the live-fetch worst case, and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.
- Dedupe domains and URLs before calling; never repeat a 404.
- Do not pass `maxAgeSeconds` unless the user asks for fresh data (the 30-day default avoids the +9 live fetch).
- Request no company sections: `technologies`, `products`, `jobs` and `meta` come with the base profile.
- `technologies` and `products` show at most 10 items each. When `count` is larger, the tool may be in use but not listed: absence is never proof of non-use.
- `jobs.count` is a number of open postings with no titles or descriptions. Show it as hiring context only; never present it as evidence for a tool.

## Workflow

1. **Estimate.** Count accounts and supplied employee profiles; quote the stored-copy estimate and the live worst case; confirm if > 5 paid calls or > 20 credits.
2. **Resolve.** For each domain, `search_company_logos(q=<domain>)`; keep the match whose `domain.resolved` equals the domain and take its `linkedinUrl`. No exact match → record "unresolved domain" and skip; do not guess a company.
3. **Company profile (once per account).** `get_company_profile(url=<company url>)`.
   1. Match each tool name (case-insensitive, whole word) against `technologies.items[].name` and `products.items[].name`. Record the item's `categories` or `status`, and `meta.updatedAt` as the source date.
   2. A `products.items[]` entry whose `status` says the company does not use the product is recorded as "listed as not used", not as adoption.
   3. Record `jobs.count` as context ("N open postings on profile"). 0 means none listed there; the company may recruit elsewhere.
4. **Company posts (free).** `get_company_posts(url=<company url>, page=1, pageSize=50)`. Scan `posts[].title` for the tool name; keep matches whose `publishedDate` is inside `window`, with a ≤ 20-word quote and the post `url`. Read `page=2` only if every post on page 1 is inside the window. Skip undated posts.
5. **Employee skills (only with `employee_profiles`).** For each supplied URL, `get_person_profile(profile=<url>, careerInsight="include")`. Count the person only if an `experience[]` entry with no `endDate` has a `company.url` matching the account URL (normalize trailing slashes and `www.`), and `careerInsight.skills` contains the tool. Without supplied profiles, write "Employee-skill check: not available on v3 yet (no employee search); supply profile URLs to run it."
6. **Not available on v3 yet.** Say so once in the report: job-posting text (job search and job profiles) and company-wide employee-skill counts (employee search) cannot be checked. Do not infer stack from `jobs.count`, `relatedProfiles[]` or guessed names, and do not spend credits trying.
7. **Tag evidence tier and confidence:**
   | Tier | Rule | Confidence |
   |---|---|---|
   | `Product Listing` | Tool in `products.items[]` with an in-use `status` | High |
   | `Web Technology` | Tool in `technologies.items[]` (detected on the company website) | High |
   | `Company Post` | Tool named in a post `title` inside the window | Medium |
   | `Employee Skill` — 2+ supplied profiles | Current employees from the supplied list whose `careerInsight.skills` lists the tool | Medium |
   | `Employee Skill` — 1 supplied profile | One current employee lists the tool | Low |
   Two or more independent tiers for one company raise confidence by one level (max High).
8. **Caveats, always shown.** `technologies` covers the public website only, so back-office tools (warehouses, ETL) rarely appear there. Lists are capped at 10 items. Posts can mention a partner or an evaluation, not a deployment. Skills are self-reported and can be stale. This is proxy evidence, not an installed-software inventory.
9. **Dates.** Never fabricate signals or fields; stamp every claim with its date (`publishedDate` for posts, `meta.updatedAt` for profiles).

## Output Format

```markdown
## Tech Adoption Signals — Snowflake — run 2026-12-15
| Account | Evidence tier | Confidence | Evidence | Source date |
|---|---|---|---|---|
| acme.example | Product Listing + Company Post | High | `products.items[]`: Snowflake (in use); post: "…moved our analytics to Snowflake…" | updated 2026-12-01; posted 2026-11-20 |
| globex.example | Employee Skill — 1 supplied profile | Low | 1 of 3 supplied current employees lists Snowflake (`careerInsight.skills`) | updated 2026-11-28 |
| initech.example | — | — | No evidence found (`technologies.count` 42, top 10 shown; 7 open postings on profile) | updated 2026-12-03 |

Not available on v3 yet: job-posting text and company-wide employee-skill counts.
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
      "confidence": "High",
      "jobs_count": 12,
      "evidence": [
        {"tier": "Product Listing", "source": "products.items[]", "item": "Snowflake", "status": "", "date": "2026-12-01"},
        {"tier": "Company Post", "source_url": "", "quote": "", "date": "2026-11-20"}
      ]
    }
  ],
  "not_available_on_v3": ["job postings", "employee search"],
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
| Unresolved domain | Record "unresolved domain"; do not guess a company. |
| Asked for job-posting or employee-count evidence | State it is not available on v3 yet; offer the employee-skill check on supplied profile URLs instead. |
