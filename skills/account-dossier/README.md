# Account Dossier

A one-page, dated brief on a single account: who they are, funding and M&A, headcount trend, current leadership, recent company updates, open roles, and the person you should approach first.

## Example prompts

- "Build an account dossier on acme.com before my QBR prep."
- "Research globex.com: funding, acquisitions, headcount change over the last year, and engineering leaders."
- "Full brief on Initech with open sales roles and the best buyer's work email."

## Credit estimate

About 58 credits on Growth+ plans or 62 on other plans (lookup 2, full profile 6 (documented ceiling ≤ 6; live billing has been 5), current headcount 1 + `at_date` snapshot 2 / 6, five leaders via `boolean_role_search` with enriched profiles 45, job search 2). Headcount calls always pass `use_cache="if-present"` and `coy_name_match="exclude"`; leaders are post-filtered to people currently at the exact company URL. Total funding comes from `extra.total_funding_amount`, and empty acquisition data is shown as "no acquisition data on file". Add 3 for an opt-in work email (charged up front, refunded if not found; it is async, so it shows as `pending (async)`). You'll be asked to confirm before it runs.

## Output preview

> **Acme Corp** · Software · 501–1000 employees · headcount 742 (+13.3% vs 2025-12-15)
>
> | Posted | Update |
> |---|---|
> | 2026-12-08 | Announced EU data center expansion |
>
> **Recommended buyer:** VP Engineering — most open roles are in engineering.
