# Warm Intro Paths

Find out which of your teammates — or contacts at your customers — actually worked or studied alongside leaders at a target account, with overlapping dates verified, and get ranked intro routes plus ready-to-send double-opt-in asks. Includes a free power-map appendix (leader alliances, feeder companies, shared schools).

## Example prompts

- "Find warm intro paths from our team at mycompany.com to finance leaders at globex.com."
- "Here are 5 teammates' profile URLs — who can get me an intro to Acme's CRO?"
- "Rank intro routes into Initech and get the top leader's work email."
- "Power map Globex and find customer intro paths via acme.com and initech.com."

## Credit estimate

Base 82 credits: target lookup 2 + 10 leaders via `boolean_role_search` 80 (`coy_name_match="exclude"`, kept only if currently at the exact company URL, so same-name companies never become intro routes).

- **Domain mode** (+2 team lookup): for each leader's recent past employers, one `enrich_person_search` across your whole team (`current_company_profile_url` = your company, `past_company_profile_url` = their employer, `page_size="3"`), then a 1-credit `enrich_person_profile` (`use_cache="if-present"`) per hit to confirm overlapping dates. Up to 12 per leader-employer pair, 0 when nobody matches — 84 to 324 for 10 leaders × 2 employers.
- **URL mode:** 1 per teammate profile (5 teammates ≈ 87).
- **Customer intro paths** (`customer_domains`, route type `via_customer`): per customer 2 lookup + 3 per returned URL + 1 profile per URL (≤ 14 with 3 URLs).
- The alliances / feeder / shared-school appendix costs 0 (reuses leader profiles); `people_also_viewed[]` is bonus context.
- A work email adds 3 (charged up front, refunded if not found; async, shown as `pending (async)`). You confirm before it runs.

## Output preview

| Rank | Target leader | Route | Via | Shared context | Overlap | Score |
|---|---|---|---|---|---|---|
| 1 | VP Finance | employer | S. Chen | Initech | 2019-04 → 2021-08 | 95 |
| 2 | VP FP&A | via_customer | J. Ito @ Customer A | Globex | 2018-01 → 2020-06 | 83 |
