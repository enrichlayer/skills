# Buying Org Chart

Map a department at a target company from C-level down to Manager, with photos, tenure, and suggested buying-committee roles. Reporting lines are inferred from titles and tenure and are always labeled that way.

## Example prompts

- "Build the marketing org chart at acme.com."
- "Who's in the security team at Globex? Just VP and Director levels, 5 each."
- "Map the finance buying committee at initech.com in the US."

## Credit estimate

3 credits per person returned plus 3 for setup. Default (4 tiers × 10) is up to 123 credits; 3 tiers × 5 is about 48. Photos are free. You confirm the estimate before the pulls run.

## Output preview

```mermaid
graph TD
  CMO["CMO"] -. inferred .-> VP["VP Demand Gen (new)"]
  VP -. inferred .-> D["Director, Growth"]
```
