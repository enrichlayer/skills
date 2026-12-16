# Account Pulse

A monthly check-in on up to 25 accounts: what verifiably changed in the last 30 days, who to contact, and an opener that cites the evidence.

## Example prompts
- "Run an account pulse on these 10 accounts for the security buyer."
- "What buying triggers happened at acme.com and ledgerly.io this month? We sell to finance."
- "Pulse my top 25 accounts for RevOps, including recently-left departures."

## Credit estimate
About 4–6 credits per account by default: company profile with funding and dated `updates[]` 2 (`use_cache="if-present"`), `enrich_job_search` 2 (ISO `list_date`), plus 2 for a domain lookup when no LinkedIn URL is given. Only accounts that fire at least one trigger get a buyer lookup (≤ 31: `enrich_employee_list` with `boolean_role_search`, `page_size="3"`, `coy_name_match="exclude"`). New hires / departures are opt-in, up to 140 credits per sort (`sort_by="recently-joined"` / `"recently-left"`); otherwise they are reported as "not checked (opt-in)". Opt-in work emails show as `pending (async)` (3 credits up front, refunded if not found). Confirmation always required.

## Output preview

| Account | Triggers | Buyer | Opener |
|---|---|---|---|
| Example Ledger | Series B (2026-11-20); 6 security jobs | Head of Security | "Congrats on the Series B announced 2026-11-20 …" |
| Sample Freight | No verified trigger | — (not looked up) | — |
