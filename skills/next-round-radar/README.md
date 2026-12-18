# Next Round Radar

Find which startups on your list are likely to raise soon. You give it the companies (names, domains, profile URLs, a CSV/CRM export) or a few seed companies whose similar companies become candidates. For each one it checks the funding record to confirm the last round closed 12–24 months ago at the stage you asked for and that nothing came after it, then scores runway pressure from 6-month headcount growth and the number of open postings on the company profile (each scored 0–2, shown openly). Companies headquartered outside your country, at a different stage, or already re-funded are excluded and listed in a footnote; duplicate round records are collapsed. Founder checks and work emails are opt-in for founder profiles you supply.

**On v3:** round verification, headcount growth, open-posting counts and scoring work fully. Finding candidates by funding date, stage, country or industry is not available on v3 yet, so you supply the list (or seed companies); founders are not discovered, only checked from URLs you supply; postings are a count only, with no titles or dates.

## Example prompts
- "Next round radar on this CSV of US fintech companies: which raised a Series A 12–24 months ago and haven't raised since?"
- "Here are 8 UK climate tech seed companies (domains below). Which are about to come back to market? Rank by hiring momentum."
- "Use acme.example as a seed: which similar German SaaS companies raised a Series B 18–30 months ago?"

## Credit estimate
About **3 credits per company** from stored copies (1 profile + 1 funding + 1 extra; companies with no funding on file cost 1 and are dropped). 10 companies ≈ **30 credits**; worst case **120** if every profile has to be fetched live (+9 each). Resolving names and domains is free. Seeds add 1 each. Supplied founder profiles add 1 each, plus 1 per work email returned. The skill quotes the estimate, waits for your confirmation, and reports the actual total at the end.

## Output preview

| Rank | Company | Last round | Months since | 6m growth | Open postings | Urgency |
|---|---|---|---|---|---|---|
| 1 | Acme | Series A (2025-03-10) | 21 | +38% | 12 | high (6) |
| 2 | Globex | Series A (2025-06-02) | 18 | +12% | 4 | medium (3) |

Excluded: Initech — HQ GB (outside US); Hooli — stage mismatch (seed)
