# Buying Org Chart

Turn a list of people at a target company into a department org chart from C-level down to Director (Manager tier opt-in), with photos, tenure, and suggested buying-committee roles. Each person is checked to be currently at the exact company before being placed. Reporting lines are inferred from titles and tenure and are always labeled that way.

## Example prompts

- "Build the marketing org chart at acme.example from these 12 profile URLs."
- "Here's a CSV export of Globex contacts. Map the security team, VP and Director only."
- "Reuse the leaders from my warm-intro-paths run and add these four directors for the finance org chart at globex.example."
- "Finance org chart at tinyco.example from these three profiles; suggest people for the empty tiers."

## Credit estimate

1 credit for the company profile plus 1 per person checked (stored copy). Company lookup by domain or name is free, and photos come with the profile. Twelve supplied profiles cost about 13 credits; if every profile has to be fetched live it can reach 130 (+9 per live fetch). Leaders pasted from `warm-intro-paths`, `account-dossier`, or `deal-war-room` cost nothing unless you ask to re-check them. Suggested names from "people also viewed" cost 1 each, only for the ones you approve. You confirm the estimate before any profile is fetched, and the run reports the actual credits used.

## On v3

Role checks, tenure, photos, tiering and the inferred tree work. Finding the people in a department does not: v3 has no employee list or person search yet, so you supply the profile URLs, a CSV/CRM export, or a leaders JSON.

## Output preview

```mermaid
graph TD
  CMO["CMO"] -. inferred .-> VP["VP Demand Gen (new)"]
  VP -. inferred .-> D["Director, Growth"]
```
