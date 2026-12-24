# Account Dossier

A one-page, dated brief on a single account: who they are, funding and M&A, headcount trend, recent company posts, and how many open postings they list. Leadership and a recommended first contact are opt-in (`include_leaders=true`) and use person profile URLs you supply.

## Example prompts

- "Build an account dossier on acme.example before my QBR prep."
- "Research globex.example: funding, headcount change over the last year, and these engineering leaders: <profile URLs> (include_leaders=true)."
- "Full brief on Initech with the best buyer's work email; here are three leader profiles from our CRM."

## Credit estimate

Up to 4 credits for the default company dossier from a stored copy: domain resolution is free, then one company profile at 1 base + 1 each for `funding`, `extra` and `acquisitions` (charged only when that section has data). Posts, the headcount series and the open-posting count come in the same call at no extra cost. Large accounts (above ~5,000 employees) can overflow one answer: a left-out funding-rounds page adds 2, and the dated headcount series (+1 per page) is fetched only on request because the free 12-month growth rate covers the default; expect 4–6, or 7–8 with the series. `include_leaders=true` adds 1 per supplied profile (3 leaders = +3, 5 = +5), kept only if the person currently works at the exact company URL; a work email adds 1 (0 when not found). A full run with 5 leaders and contact is up to 10 credits. Worst case, each profile that has to be fetched live adds 9 (up to 13 for the company alone, 64 for the full run). Lookups that miss are free. You get the estimate first and confirm; the dossier ends with the actual credits spent.

## On v3

Firmographics, funding, M&A, headcount trend, posts, technologies and the open-posting count work fully. The leadership slice uses profile URLs you supply, or finds leaders with people search and asks which ones to look up; job titles are not available, so open roles show a count only.

## Output preview

> **Acme Corp** · Software · 501–1000 employees · headcount 742 on 2026-12-01 (+13.3% vs 2025-12-01)
>
> | Published | Update |
> |---|---|
> | 2026-12-08 | Announced EU data center expansion |
>
> **Open roles:** 14 open postings on the company profile as of 2026-12-02.
> **Leadership:** not fetched (opt-in `include_leaders`).
