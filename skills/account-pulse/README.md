# Account Pulse

A monthly check-in on up to 25 accounts: what verifiably changed in the last 30 days, who to contact, and an opener that cites the evidence.

## Example prompts
- "Run an account pulse on these 10 accounts for the security buyer."
- "What buying triggers happened at acme.com and ledgerly.io this month? We sell to finance."
- "Light pulse (no departures) on my top 25 accounts for RevOps."

## Credit estimate
Up to 288 credits per account (≤ 316 with the buyer fallback; ≈ 148 in light mode). The two `sort_by` + `boolean_role_search` employee pulls cost up to 140 each (`10 + 50 + 5×(3 + 3 + 10)`). Confirmation always required.

## Output preview

| Account | Triggers | Buyer | Opener |
|---|---|---|---|
| Example Ledger | Series B (2026-11-20); 6 security jobs | Head of Security | "Congrats on the Series B announced 2026-11-20 …" |
| Sample Freight | No verified trigger | Finance Director | Role-based opener (labelled) |
