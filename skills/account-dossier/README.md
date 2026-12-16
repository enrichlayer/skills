# Account Dossier

A one-page, dated brief on a single account: who they are, funding, headcount trend, recent company updates, and open roles. Leadership and a recommended first contact are opt-in (`include_leaders=true`).

## Example prompts

- "Build an account dossier on acme.com before my QBR prep."
- "Research globex.com: funding, headcount change over the last year, and engineering leaders (include_leaders=true)."
- "Full brief on Initech with open sales roles and the best buyer's work email."

## Credit estimate

About 11 credits on Growth+ plans or 15 on other plans for the default company-only dossier: lookup 2, profile 4 (`categories`, `funding_data`, `extra`, `use_cache="if-present"` — no paid `exit_data` / `acquisitions`, which came back empty live), current headcount 1 + `at_date` snapshot 2 / 6, job search 2. `include_leaders=true` adds 31 (3 leaders) or 45 (5 leaders via `boolean_role_search` with enriched profiles, post-filtered to people currently at the exact company URL). Total funding comes from `extra.total_funding_amount`. Affiliates linking to `/showcase/` are labelled "brand showcase page" and never treated as subsidiaries. Add 3 for an opt-in work email (charged up front, refunded if not found; async, shown as `pending (async)`). You confirm whenever the total exceeds 20.

## Output preview

> **Acme Corp** · Software · 501–1000 employees · headcount 742 (+13.3% vs 2025-12-15)
>
> | Posted | Update |
> |---|---|
> | 2026-12-08 | Announced EU data center expansion |
>
> **Leadership:** not fetched (opt-in `include_leaders`).
> **Affiliates:** Acme Developers — brand showcase page.
