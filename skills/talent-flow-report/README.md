# Talent Flow Report

See which companies feed talent into a target company and where its departing people go — overall or for one department.

## Example prompts
- "Where are example.com's recent hires coming from?"
- "Talent flow report for examplecorp.io engineering — feeders and destinations."
- "Where do people go after leaving example.ai?"

## Credit estimate
Default low-cost mode: **~83 credits** (10 joiners + 10 leavers without `sort_by`, dates filtered locally). Opt-in recency sorting: **~383 credits** — `sort_by` adds `+50` per call `+10` per employee (64 credits even for a single enriched employee); +80 per department slice (~463 total); `country` adds 3 per employee. Lists use `coy_name_match="exclude"` plus a strict company-URL filter, and the headcount call uses `use_cache="if-present"`. Confirmed before running.

## Output preview

| Feeder Company | Joiners | Example Titles |
|---|---|---|
| AlphaSoft | 3 | Senior Engineer, SRE |

| Destination Company | Leavers | Example Titles |
|---|---|---|
| BetaLabs | 2 | Product Manager |
