# Account Pulse

A monthly check-in on up to 25 accounts: what verifiably changed in the last 30 days (funding, company posts, role changes of buyers you supply), the current open-posting count, and an opener that cites the evidence.

## Example prompts
- "Run an account pulse on these 10 accounts for the security buyer."
- "What buying triggers happened at acme.example this month? We sell to finance. Our contact there is https://www.linkedin.com/in/example-cfo/."
- "Pulse my top 25 accounts from this CRM export for RevOps, with work emails for the buyers."

## Credit estimate
About 1–2 credits per account from stored copies: company profile 1, +1 when funding data comes back; activities, the post archive and domain resolution are free. Each supplied buyer adds 1 (+1 per work email returned if you opt in, or 1 for `enrichlayer_work_contact_find` when none is returned). Example: 10 accounts, 4 with funding data, 3 buyers → about 17 credits. Worst case adds +9 per profile fetched live (here up to 134), which is likely for accounts not looked up in the last 7 days. The estimate is quoted and confirmed before any paid call; the run reports the actual total.

## On v3
Funding, dated company posts, open-posting counts and supplied buyers' role changes work. Job postings by function or date are not available yet. A buyer by role, or people who joined recently, can be found with people search; or supply buyer profile URLs (e.g. from your CRM) to get a Buyer column.

## Output preview

| Account | Triggers | Funding (last round) | Open postings | Buyer | Opener |
|---|---|---|---|---|---|
| Example Ledger | Series B (function, 2026-11-20) | 2026-11-20 | 6 | Head of Security (supplied) | "Congrats on the Series B announced 2026-11-20; teams scaling that fast usually revisit how security reviews keep up with new hires." |
| Sample Freight | No verified trigger (8 posts in window, none relevant) | 2024-03-02 | 0 | not supplied | — |

Asking for "stored copies" or lowest cost switches to copies up to 30 days old; with a pre-approved budget, the run checks the live worst case against it first.
