# Renewal Churn Radar

One customer-health monitor for your post-sale book. For each account it checks whether your champions are still there, whether the company is shrinking (from its employee-count curve), whether an ownership change is on file, and whether the company has any open postings — scoring churn risk RED, YELLOW, or GREEN — and, from the very same calls, flags expansion signals: seat growth (≥ +15%), a fresh funding round, and new buyers you point it to.

A missing acquisition record is shown as "acquisition data not on file (not a clean signal)", never as a clean bill of health. Declared affiliates are listed only when they are real company pages (brand showcase pages are dropped), labelled with their relationship or "declared affiliate (unverified ownership)", and never scored.

Optional add-ons: verify candidate buyers or new execs from profile URLs you supply (1 credit each), with work emails on request.

## Example prompts
- "Renewal risk check for acme.example (champion linkedin.com/in/example-champion) and globex.example."
- "Run churn radar on my 10 Q1 renewals with a 12-month headcount lookback."
- "Expansion signals for my accounts — where can I upsell?"
- "Did any of my champions leave? Also check whether linkedin.com/in/example-cfo is a new finance exec at Acme."

## Credit estimate
Up to 4 credits per account from stored copies (1 company profile + up to 2 sections that return data + 1 champion); +1–3 for large accounts whose headcount curve must be paged. +1 per extra champion, +1 per candidate profile, +1 per work email. Domain resolution and open-posting count are free. 15 accounts ≈ up to 60 credits plus any paging. Worst case, if every profile has to be fetched live: +9 per profile (up to 22 per account, 330 for 15, plus any paging). You get the estimate first and a per-call credit breakdown at the end.

## On v3
Champion checks, headcount trend, ownership change, funding and total open postings work as before. Department-level hiring is not available (only the total posting count), and new buyers or execs cannot be searched: supply their profile URLs and the skill verifies them.

## Output preview

| Account | Risk | Expansion | Champion | Headcount Δ (6m) | Ownership change | Open postings |
|---|---|---|---|---|---|---|
| Acme | RED | NONE | LEFT_COMPANY → Globex | −4% | acquisition data not on file (not a clean signal) | 3 |
| Globex | GREEN | HIGH (SEAT GROWTH, FUNDING UNLOCK) | IN_ROLE | +18% | acquisition data not on file (not a clean signal) | 42 |
