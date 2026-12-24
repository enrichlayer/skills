# Hiring Intent

Rank a list of companies by how strongly they are staffing the team that would buy your product: how many open postings their company profile shows, whether their recent posts announce hiring for that team, and whether headcount is growing. If you know who owns the hire, the skill checks that person is still there and can find their work email.

## Example prompts

- "We sell SOC 2 compliance automation. Which of these 8 domains look like they're hiring GRC or security people right now?"
- "Here's a CSV of 10 fintech accounts. Score them for RevOps hiring intent this month."
- "Score acme.example for data-engineering hiring intent. I think the manager is linkedin.com/in/example-cfo — confirm and get their work email."

## Credit estimate

About 1 credit per account from stored data (company profile; domain resolution and company posts are free). 10 accounts ≈ 10 credits. Each manager profile you supply adds 1, plus 1 per work email returned (or 1 for the email-finder fallback): 10 accounts with 3 managers and emails ≈ 16 credits. A profile not looked up in the last 30 days is fetched live for +9, so that run can reach 133 credits in the worst case. Not-found lookups and errors are free. The skill quotes the estimate and waits for your go-ahead, then reports the actual total.

## On v3

Works: open-posting count, dated hiring posts, headcount growth, manager verification and work emails. Needs your input: the account list (domains, URLs, a CSV or seed companies, since filtered company search is not available yet) and, if you have it, the manager's profile URL; otherwise the skill finds managers with people search. Job titles and posting dates cannot be listed until job search is available.

## Output preview

| Rank | Account | Score | Tier | Open postings | Team hiring posts | Headcount growth | Hiring manager |
|---|---|---|---|---|---|---|---|
| 1 | acme.example | 100 | Hot | 24 | 2, newest 2026-12-10 (5d) | +14% | Head of Security (supplied, verified) |
| 2 | globex.example | 58 | Warm | 7 | 1, 2026-11-22 (23d) | +4% | not supplied |
| 3 | initech.example | 40 | Watch (general hiring only) | 1000 | none detected in excerpts | +18% | not supplied |

An account with no buyer-team hiring posts and no verified manager is capped at Watch, however many postings or how much growth it shows. The answer opens with a one-line bottom line and the keywords used.
