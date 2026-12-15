# Buying Org Chart

Map a department at a target company from C-level down to Manager, with photos, tenure, and suggested buying-committee roles. Reporting lines are inferred from titles and tenure and are always labeled that way.

## Example prompts

- "Build the marketing org chart at acme.com."
- "Who's in the security team at Globex? Just VP and Director levels, 5 each."
- "Map the finance buying committee at initech.com in the US."

## Credit estimate

7 credits per person returned (3 base + 3 `boolean_role_search` + 1 enriched profile) plus 10 per tier query and 3 for setup. Default (4 tiers × 10) is up to 323 credits; 3 tiers × 5 is about 138. Photos are free. All pulls use `coy_name_match="exclude"` and keep only people currently at the exact company URL, so same-name or subsidiary profiles never enter the chart; the size check uses `use_cache="if-present"`. If a key executive is missed, an optional `enrich_person_search` + `enrich_person_profile` fallback costs about 4 credits per person. You confirm the estimate before the pulls run.

## Output preview

```mermaid
graph TD
  CMO["CMO"] -. inferred .-> VP["VP Demand Gen (new)"]
  VP -. inferred .-> D["Director, Growth"]
```
