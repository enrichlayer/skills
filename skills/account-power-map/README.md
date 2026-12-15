# Account Power Map

See who holds influence at a target account: leaders who worked together before (and may have recruited each other), the companies leadership came from, shared schools, and former employees of the account who now work at your customers and could serve as references.

## Example prompts

- "Power map globex.com's leadership."
- "Who are the internal alliances in Acme's exec team, and which companies feed their leadership?"
- "Map Initech and check whether any ex-Initech people work at our customers hooli.com and umbrella.com."

## Credit estimate

Target only ≈ 82 credits (the 10-leader `boolean_role_search` pull is 80). Each customer adds ~22–27. Target + 3 customers ≈ 148–163. You confirm before it runs.

## Output preview

| Pair | Shared employer | Overlap | Followed into target? |
|---|---|---|---|
| CFO ↔ VP FP&A | Initech | 2016-05 → 2020-11 | Yes, 7 months apart |
