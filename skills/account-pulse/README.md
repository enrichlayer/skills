# Account Pulse

A monthly check-in on up to 25 accounts: what verifiably changed in the last 30 days, who to contact, and an opener that cites the evidence.

## Example prompts
- "Run an account pulse on these 10 accounts for the security buyer."
- "What buying triggers happened at acme.com and ledgerly.io this month? We sell to finance."
- "Pulse my top 25 accounts for RevOps, including recently-left departures."

## Credit estimate
About 46 credits per account by default (lookup 2, profile 2, one enriched 10-person employee list 40 with `coy_name_match="exclude"`, job search 2), ≤ 74 if the buyer fallback runs. Recency-sorted pulls (`sort_by="recently-joined"` / `"recently-left"`) are opt-in only and add up to 140 each (`+50` per call `+10` per employee). New hires are found by filtering `starts_at` locally, company `updates[]` and `enrich_job_search` postings (ISO `list_date`) drive most triggers, and opt-in work emails show as `pending (async)` (3 credits up front, refunded if not found). Confirmation always required.

## Output preview

| Account | Triggers | Buyer | Opener |
|---|---|---|---|
| Example Ledger | Series B (2026-11-20); 6 security jobs | Head of Security | "Congrats on the Series B announced 2026-11-20 …" |
| Sample Freight | No verified trigger | Finance Director | Role-based opener (labelled) |
