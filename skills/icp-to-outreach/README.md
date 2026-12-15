# ICP to Outreach

A four-stage outbound funnel — companies → growth/funding filter → buyers → emails and drafts — that asks before spending credits at every stage.

## Example prompts
- "Run ICP to outreach: US SaaS, 100–1000 employees, buyer VP Finance, find emails."
- "Build a campaign for UK logistics firms growing 15%+ and target Heads of Operations."
- "Do stages 1 and 2 only for my GTM context ICP; I'll decide on buyers later."

## Credit estimate
10 companies → 5 buyers with emails ≈ 270 credits total on Growth+ plans or ≈ 310 on other plans (each `at_date` headcount snapshot costs 2 / 6; funding checks via `enrich_company_profile` read `extra.total_funding_amount` at 3 each; each buyer pull with `boolean_role_search` and `coy_name_match="exclude"` costs up to 31), approved stage by stage. Company search keeps an `employee_count_min` floor of 11, buyers must currently work at the exact company URL, work emails are async (`pending (async)`, 3 credits up front, refunded if not found), and drafts never quote a profile summary.

## Output preview

| Company | 6m growth | Buyer | Email | Subject |
|---|---|---|---|---|
| Example Ledger | +22% | VP Finance | found | Scaling finance after 22% growth |
| Sample Freight | +4%, Series A 2026-08-14 | Head of Ops | pending (async) | Post-Series A ops |
