# Champion Moves

Takes a list of people you know worked at a customer account (profile URLs, emails, or a CRM/CSV export), finds who has left and where they went, scores each new company against your ICP and funding criteria, and suggests warm, fact-based re-engagement angles.

## Example prompts
- "Here are 20 Acme contacts from our CRM. Who left in the last 6 months, and where did they go?"
- "Which of these acme.example alumni moved to companies that fit our ICP (B2B SaaS, 100–1000 employees, US)?"
- "From this CSV of past Acme users, find the ones now at funded startups and give me an outreach angle for each."

## Credit estimate
≈ 40 credits for 20 supplied people (1 credit each), about 6 extra pages for long executive work histories (1 each), and 7 unique destination companies (1 base + 1 for funding data each). Resolving the customer by domain or name is free, and people not found cost nothing. Worst case, if everything has to be fetched live, add 9 credits per lookup or page (≈ 337 total). The skill quotes the estimate and waits for confirmation, then reports the actual total. Tracking named champions across many accounts? Use `contact-job-changes`.

## On v3
Works: checking each supplied person's move, destination fit scoring, funding signals, and angles. Needs user input: the list of people. Without a list, the skill finds past employees with people search and asks which ones to look up. Search cannot filter by leaving date.

## Output preview
| Person | New company | New role | Fit | Tier |
|---|---|---|---|---|
| Jane Doe | Sample Ltd | VP Operations | 85 | A |
