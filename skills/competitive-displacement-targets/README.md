# Competitive Displacement Targets

Find the accounts most likely to switch away from an incumbent vendor. The skill looks for three dated signals: a new functional leader in the last 90 days, former employees of the competitor now at the account, and the account's own posts that mention migration or the competitor by name. It also checks whether the competitor shows up in the account's product and technology lists, and shows the open-job count as context.

**On v3:** account lookups, posts, incumbent checks and profile checks work. Job postings are not available yet. For the leader and alumni signals, supply contact profile URLs (a CRM or CSV export) or let the skill find people with people search; without either, those signals are marked "not checked".

## Example prompts

- "Which of these 5 accounts might move off sentinelcorp.example for security tooling? acme.example, globex.example, initech.example, umbrella.example, hooli.example — contacts attached as CSV."
- "Check these security leaders' profiles at my target accounts: who started in the last 60 days, and did any come from sentinelcorp.example?"
- "Rank my top 10 accounts for a rip-and-replace campaign against our two main competitors, using their recent posts."

## Credit estimate

1 credit per account profile plus 1 per contact profile you supply (2 when a long work history has to be paged), from stored copies. With 5 contacts per account: 6 credits per account (up to 11), about 30 credits for 5 accounts (up to 55). Domain resolution and post archives are free; misses (404) are free. Worst case, if every profile must be fetched live and paged: up to 550 credits for the same 5 accounts. You see the estimate before anything above 20 credits runs, and the final report gives the actual total.

## Output preview

| Rank | Account | Score | Window | Key signal |
|---|---|---|---|---|
| 1 | acme.example | 85 | Open now | VP Security started 2026-11-03 |
| 2 | globex.example | 40 | Opening | Post mentions migration, 2026-12-01 |
