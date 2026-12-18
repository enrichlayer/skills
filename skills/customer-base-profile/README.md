# Customer Base Profile

Find out who your customers are from the emails you already have. Upload the customer file you already have, or just paste the list into the chat — emails are enough, and names and spend are used if they're there — and get a shareable one-file report on the whole base, with charts and the main findings in plain words: how many are on work vs personal email, which companies have several users, what kinds of companies they are (industry, size, country, and optionally 12-month headcount change and funding), and who the people are (location, seniority, job function, education).

Free and disposable addresses are sorted out locally before anything is paid for. Results are aggregate: small groups are hidden, and birth date, gender, and personal contact details are never reported. Income isn't available, so seniority is shown instead and labelled as a proxy.

## Example prompts
- "Profile my customer base from this CSV of signup emails."
- "What kinds of companies are our users from? Include growth and funding."
- "Where are our users located and how senior are they? Sample 50 people."
- "Which customer domains have the most users?"

## Credit estimate
The email mix and the users-per-domain table are free, and so is matching each domain to its company. Company details cost **1 credit per company**, or at most **3** with headcount change and funding (funding sections are charged only when they return data). Each person matched costs **1 credit**, or 2 when the skill has to find them through their work email; emails with no match cost nothing. Checking up to 10 unknown domains for throwaway addresses costs 1 credit each. A default run of 25 companies and 25 people is at most **85 credits**, typically 40–55. Records not refreshed in the last 30 days are fetched live at up to +9 credits each, and the quote states that worst case. The skill quotes the cost and waits for your go-ahead, then reports the actual total.

## Output preview

| Industry | Companies | Share | Customers | Share |
|---|---|---|---|---|
| Software Development | 9 | 39% | 188 | 44% |
| Financial Services | 5 | 22% | 71 | 17% |

| Seniority (proxy, not income) | People | Share |
|---|---|---|
| Manager | 6 | 43% |
| Individual contributor | 5 | 36% |

In plain words: most business customers are 51–1,000 person software and financial-services companies based in the US.

**On v3:** everything works from your email list alone. Looking someone up by name isn't available yet, so a customer whose email finds no profile is matched only through a verified work email at their company, otherwise counted as unmatched; 12-month headcount change uses the nearest dated point on file.
