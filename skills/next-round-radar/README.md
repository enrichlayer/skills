# Next Round Radar

Find startups that are likely to raise soon. It looks for companies whose last round closed 12–24 months ago, checks their funding record to confirm they have not raised again since, and then scores runway pressure from 6-month headcount growth and how many roles they posted in the past month (each scored 0–2, shown openly). Companies headquartered outside your country or whose last round doesn't match the stage you asked for are excluded from the ranking and listed in a footnote; duplicate round records are collapsed. It warns you up front if your window starts less than 12 months ago, because the funding-date search lags about a year. Founder lookups and work emails are opt-in.

## Example prompts
- "Next round radar: US fintech companies that raised a Series A 12–24 months ago and haven't raised since."
- "Which UK climate tech seed companies are about to come back to market? Rank by hiring momentum."
- "German SaaS Series B companies from 18–30 months ago — include founders."

## Credit estimate
At most **12–16 credits per company**: 10 companies ≈ **120 credits on Growth+ plans / 160 on other plans** worst case (off-HQ and stage-mismatched rows are dropped early, so most runs cost less) (search 4 + funding verification 3 + headcount now and 6 months ago 3 or 7 + one job-search page 2). Founder lookup is opt-in at up to 31 per company; work emails are +3 each (async, refunded if not found). The skill checks your balance and confirms before spending.

## Output preview

| Rank | Company | Last round | Months since | 6m growth | Open roles | Urgency |
|---|---|---|---|---|---|---|
| 1 | Acme | Series A (2025-03-10) | 21 | +38% | 10+ | high (6) |
| 2 | Globex | Series A (2025-06-02) | 18 | +12% | 4 | medium (3) |

Excluded: Initech — HQ GB (outside US); Hooli — stage mismatch (seed)
