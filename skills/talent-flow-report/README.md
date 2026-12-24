# Talent Flow Report

See which companies feed talent into a target company and where its departing people go — overall or for one department. You supply the people (profile URLs from an ATS, HRIS or CRM export); the skill checks each profile's work history to separate external hires from internal promotions, drops anyone who still works there from the leaver side, and aggregates feeders and destinations. Headcount trend and open-posting count add context. Accepts a domain or a company profile URL.

## Example prompts
- "Here are 30 profile URLs of people who joined acme.example this year — where did they come from?"
- "Talent flow report for acme.example engineering from this CSV of joiners and leavers."
- "Where did these 20 former acme.example employees go after leaving?"

## Credit estimate
**~51 credits** by default (25 joiners + 25 leavers at 1 per profile, plus 1 for the company profile; domain resolution is free). If every record has to be fetched live, the worst case is ~510. 10 + 10 people is ~21. Supplied profiles that turn out to be outside the window are still charged. Confirmed before running; the actual total is reported from each answer's `creditCost`.

## On v3
Profile checks, hire-type split, feeders, destinations and headcount context work. Joiners and leavers come from people search or from a list you supply. A search gives a sample, and it misses leavers who have no new role yet.

## Output preview

| Feeder Company | Joiners | Example Titles |
|---|---|---|
| AlphaSoft | 3 | Senior Engineer, SRE |

| Destination Company | Leavers | Example Titles |
|---|---|---|
| BetaLabs | 2 | Product Manager |
