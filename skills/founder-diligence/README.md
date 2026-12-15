# Founder Diligence

Evidence-only diligence on a startup's founders: funding history (total from `extra.total_funding_amount`), verified career progression, prior company scale, education, recent activity, and verification of claimed prior exits against the prior employer's Enrich Layer acquisition/exit data.

## Example prompts

- "Diligence the founders of brightpath.example before our partner meeting."
- "The CEO of brightpath.example says they sold their last company — verify it."
- "Score the founding team at https://www.linkedin.com/company/brightpath on founder-market fit."

## Credit estimate

~77 credits for 4 founders with 2 prior-employer checks each (lookup 2, target profile 5, founder list via `boolean_role_search` + enriched profiles 38, founder profiles 8, prior employers 24). Confirmed before running. Scoring ignores fields that are usually empty live (GitHub ID, publications, patents, `exit_data`) and shows them as "not on file"; profile summaries are never quoted.

## Output preview

| Founder | Claim | Prior company | Evidence | Status | As of |
|---|---|---|---|---|---|
| Dana Reyes | Sold prior startup | Quillworks | `acquired_by`: Globex (2021) | verified | 2026-12-15 |
| Sam Ito | Exit at Loftly | Loftly | No exit record | unverified | 2026-12-15 |
