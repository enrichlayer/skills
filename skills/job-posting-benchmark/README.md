# Job Posting Benchmark

Compare one role across your company and 2–5 companies you compete with for talent. You paste the job descriptions; the skill builds a side-by-side matrix of stated requirements, marks which are table stakes, and adds each company's open-posting count, headcount trend and recent company posts about the role. Domains are checked against each company's website so a mis-resolved company is skipped, and job descriptions are cleaned of HTML and Markdown before reading.

**On v3:** company hiring signals (total open postings, headcount, growth) and role-related company posts work. Finding peers' postings for a role, per-role counts and applicant numbers are not available yet, so you supply the JD text for each company.

## Example prompts

- "Benchmark our Senior Data Engineer JD against these postings from globex.example, initech.example, and umbrella.example." (with the JDs pasted)
- "Here are four Account Executive job descriptions from peers — what do they require that ours doesn't?"
- "Compare this Product Designer JD to these 3 peer JDs and tell me how to stand out."

## Credit estimate

- **1 credit per company** for its profile (open postings, headcount, growth) from the stored copy; up to 10 if it has to be fetched live.
- Domain resolution, company posts and JD analysis are free.

Five companies ≈ **5 credits** (worst case 50). The skill quotes the total and waits for your go-ahead, then reports the actual credits spent.

## Output preview

| Company | Open postings (all roles) | Employees | Annual growth / trend | Role-related posts (30d) |
|---|---|---|---|---|
| Acme (you) | 12 | 240 | +18% / growing | 1 |
| Globex | 45 | 1,150 | +32% / growing | 3 |
