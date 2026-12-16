# Renewal Churn Radar

One customer-health monitor for your post-sale book. For each account it checks whether your champions are still there, whether the company is shrinking, whether an ownership change is on file, and whether hiring has stalled — scoring churn risk RED, YELLOW, or GREEN — and, from the very same calls, flags expansion and upsell signals: seat growth (≥ +15%), a fresh funding round, and hiring in the department you want to expand into.

A missing acquisition record is shown as "acquisition data not on file (not a clean signal)", never as a clean bill of health. Declared affiliates are listed only when they link to a real LinkedIn `/company/` page (brand showcase pages are dropped), labelled "declared affiliate (unverified ownership)", and never scored.

Optional add-ons: a new-department buyer lookup (up to 31 credits per account) and a "new execs" check (up to 145 credits per account), each needing separate approval.

## Example prompts
- "Renewal risk check for acme.example (champion linkedin.com/in/example-champion) and globex.example."
- "Run churn radar on my 10 Q1 renewals with a 12-month headcount lookback."
- "Expansion signals for my accounts — where can I upsell our Data product?"
- "Did any of my champions leave? Also check for new finance execs at Acme."

## Credit estimate
About 11 credits per account on Growth+ plans or 15 on other plans for both churn and expansion (1 champion, URLs given; each `at_date` headcount snapshot costs 2 / 6), +2 per domain resolved and +2 per extra champion. Affiliate sizing defaults to 0 calls. The new-department buyer (≤ 31) and new-exec check (≤ 145) are quoted separately per account.

## Output preview

| Account | Risk | Expansion | Champion | Headcount Δ (6m) | Ownership change | Postings |
|---|---|---|---|---|---|---|
| Acme | RED | NONE | LEFT_COMPANY → Globex | −4% | acquisition data not on file (not a clean signal) | 3 |
| Globex | GREEN | HIGH (SEAT GROWTH, FUNDING UNLOCK) | IN_ROLE | +18% | acquisition data not on file (not a clean signal) | 10+ |
