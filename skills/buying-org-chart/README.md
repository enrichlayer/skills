# Buying Org Chart

Map a department at a target company from C-level down to Director (Manager tier opt-in), with photos, tenure, and suggested buying-committee roles. Reporting lines are inferred from titles and tenure and are always labeled that way.

## Example prompts

- "Build the marketing org chart at acme.com."
- "Who's in the security team at Globex? Just VP and Director levels, 5 each."
- "Map the finance buying committee at initech.com in the US."
- "Reuse the leaders from my warm-intro-paths run and build the finance org chart at globex.com."

## Credit estimate

7 credits per person returned (3 base + 3 `boolean_role_search` + 1 enriched profile) plus 10 per tier query and 3 for setup. Default (C, VP, Director × 5) is up to 138 credits; adding the Manager tier makes it 183. Paste a `leaders` JSON from `warm-intro-paths`, `account-dossier`, or `deal-war-room` and covered tiers are not re-pulled (saves 45 per tier), so you never pay twice for the same leaders. Photos are free. All pulls use `coy_name_match="exclude"` and keep only people currently at the exact company URL, so same-name or subsidiary profiles never enter the chart; the size check uses `use_cache="if-present"`. If a key executive is missed, an optional `enrich_person_search` + `enrich_person_profile` fallback costs about 4 credits per person. You confirm the estimate before the pulls run.

## Output preview

```mermaid
graph TD
  CMO["CMO"] -. inferred .-> VP["VP Demand Gen (new)"]
  VP -. inferred .-> D["Director, Growth"]
```
