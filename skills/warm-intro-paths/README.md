# Warm Intro Paths

Find out which of your teammates actually worked or studied alongside leaders at a target account — with overlapping dates verified — and get ranked intro routes plus ready-to-send double-opt-in asks.

## Example prompts

- "Find warm intro paths from our team at mycompany.com to finance leaders at globex.com."
- "Here are 5 teammates' profile URLs — who can get me an intro to Acme's CRO?"
- "Rank intro routes into Initech and get the top leader's work email."

## Credit estimate

Domain mode ≈ 124 credits (10 enriched teammates 40 + 10 leaders via `boolean_role_search` 80 + lookups). URL mode with 5 teammates ≈ 87. Team and leader pulls use `coy_name_match="exclude"` and keep only people currently at the exact company URL, so same-name companies never become intro routes. An optional `enrich_person_search` fallback for missed leaders costs ~4 per person (search 3 + a 1-credit `enrich_person_profile` with `use_cache="if-present"`). `people_also_viewed[]` is shown as bonus context. A work email adds 3 (charged up front, refunded if not found; async, shown as `pending (async)`). You confirm before it runs.

## Output preview

| Rank | Target leader | Via | Shared context | Overlap | Score |
|---|---|---|---|---|---|
| 1 | VP Finance | S. Chen | Initech | 2019-04 → 2021-08 | 95 |
