# Hiring Intent

Find companies that are actively staffing the team that would buy your product, ranked by how fresh and strong the hiring signal is, with the likely hiring manager attached.

## Example prompts

- "We sell SOC 2 compliance automation. Which of these 8 domains are hiring GRC or security people right now?"
- "Find US SaaS companies with 200–1000 employees that posted RevOps roles in the past month, and tell me who the hiring manager probably is."
- "Score acme.com and globex.com for data-engineering hiring intent and get the manager's work email."

## Credit estimate

About 36 credits per account (enriched lookup 3, one `enrich_job_search` 2 — shown as "10+" when more postings exist — and a 3-profile `boolean_role_search` manager list up to 31 with `coy_name_match="exclude"` and a strict company-URL filter). Accounts with zero matching openings stop after ~5 credits and stay listed as "0 LinkedIn postings (may recruit off-LinkedIn)". In ICP mode, search results headquartered outside your country are dropped and counted. `enrich_role_lookup` is only an optional fast try (3 credits even on no match). Work emails add 3 each (charged up front, refunded when not found; async, so they show as `pending (async)`). The skill checks your balance and asks before spending more than 20 credits.

## Output preview

| Rank | Account | Score | Tier | Matching openings | Newest posting | Hiring manager |
|---|---|---|---|---|---|---|
| 1 | acme.com | 80 | Hot | 4 | 2026-12-10 (5d) | Head of Security |
| 2 | globex.com | 45 | Warm | 1 | 2026-11-22 (23d) | Director of Compliance |
