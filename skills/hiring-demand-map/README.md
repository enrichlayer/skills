# Hiring Demand Map

Ranks a cohort of companies by hiring activity. You supply the companies (profile URLs, domains, names, or a CSV export), or 1–3 seed companies whose similar companies form the cohort. For each company it reads the open posting count on the company profile (all roles, all locations), headcount and its growth over time, and — for free — recent company posts that mention your role keyword alongside hiring language. An optional region keeps only companies with an office there. Post mentions are reported as posts, not as job listings. To compare a few named peers side by side, use `job-posting-benchmark`.

## Example prompts
- "Here are 10 fintech domains — which are hiring hardest right now, and do any mention data engineers in their posts?"
- "Start from acme.example and find similar companies that are growing headcount and have open postings."
- "From this CSV of German SaaS accounts, rank the ones with an office in Berlin by open postings."

## Credit estimate
- 10 supplied companies: ~10 credits (1 per company profile; domain/name resolution and post scans are free).
- 2 seeds grown to a 10-company cohort: ~12 credits.
- Worst case if profiles must be fetched live: +9 each (up to 100 and 120 credits). Not-found companies and errors are free.
- Optional: +1 per large company if you ask for headcount points that did not fit in the profile answer.
- The estimate is quoted before running; the report shows the actual total.

## On v3
Works: open posting count per company, headcount growth, cohort growth from seeds, keyword hiring mentions in company posts. Needs user input: the company list or seeds, because job search and filtered company search are not available on v3 yet. Not available: postings by keyword or region, job titles and listings, applicant counts, and pay.

## Output preview
| Company | Open postings (all roles) | Demand | Per 100 employees | Annual headcount growth | Keyword hiring posts (90 days) |
|---|---|---|---|---|---|
| Acme Example | 42 | High | 6.1 | +18% | 2 (latest 2026-12-09) |
| Example CFO Labs | 3 | Medium | 1.2 | not on file | 0 |
