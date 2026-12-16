# Talent Flow Report

See which companies feed talent into a target company and where its departing people go — overall or for one department. It finds people who joined or left within a window using person search, checks each profile to separate external hires from internal promotions, and drops anyone who still works there from the leaver side. Accepts a domain or a LinkedIn company URL.

## Example prompts
- "Where are example.com's recent hires coming from?"
- "Talent flow report for examplecorp.io engineering — feeders and destinations."
- "Where do people go after leaving example.ai?"

## Credit estimate
**~203 credits** by default (25 joiners + 25 leavers: 3 per search result + 1 per profile check, plus lookup 2 and headcount 1); 50 per direction is ~403. Every search result is opened, so nothing is paid for and discarded. Confirmed before running.

## Output preview

| Feeder Company | Joiners | Example Titles |
|---|---|---|
| AlphaSoft | 3 | Senior Engineer, SRE |

| Destination Company | Leavers | Example Titles |
|---|---|---|
| BetaLabs | 2 | Product Manager |
