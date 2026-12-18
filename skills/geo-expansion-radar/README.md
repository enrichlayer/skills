# Geo Expansion Radar

Spot companies entering a new market: their company profile lists no office in your target country or city, yet their recent posts mention it or the job postings you supply show hiring there. Each row adds total open postings and headcount growth as context. Ideal for EOR and payroll providers, international agencies, regional BD, and commercial real estate.

It works on the companies you list; it does not discover companies by itself. You give the target as an ISO country code (e.g. `GB`) plus any cities to match.

**On v3:** office footprint, post mentions, open-posting counts and headcount growth work directly. Hiring in the target geo, local staff and the expansion lead need your input — a job-board or ATS export of postings, or profile URLs to verify — because v3 has no job search by location, person search or employee lists yet.

## Example prompts
- "Which of acme.example, globex.example have no UK office but are talking about the UK? Target GB, London."
- "Check these 15 SaaS companies for expansion into Germany (DE). Here's our job-board export of German postings."
- "Expansion radar for Singapore (SG) on acme.example — here are three profile URLs we think are their local hires; verify them."

## Credit estimate
1 credit per company profile (stored copy); domain resolution and post scans are free. Each supplied profile you want verified costs 1 more. Example: 15 companies + 5 profiles = 20 credits. Worst case, if profiles must be fetched live, add 9 per profile (20 lookups → up to 200 credits). The skill quotes the estimate and waits for your go-ahead, then reports the actual total.

## Output preview

Each company gets a one-line verdict first. Post mentions are split into announced expansion (office, hub, entity, launching in the place), hiring mentions (roles in the place, which may mean staff are already there), and incidental mentions (event stops, customer stories), with a short quote. Announced entry ranks above hiring.

| Company | Office in GB? | Geo postings (supplied) | Post mentions | Open postings (all geos) | Signal |
|---|---|---|---|---|---|
| Acme | No | 4 | 2 announced: "opening our London hub" | 37 | NO OFFICE + GEO POSTINGS |
| Initech | None listed (remote-first / profile may lag) | — | 1 announced; 2 incidental | 15 | NO OFFICE + EXPANSION ANNOUNCED |
| Hooli | No | — | 1 hiring: "open roles in Dublin, London…" | 210 | NO OFFICE + HIRING MENTION |
| Globex | Yes (London) | — | 5 | 120 | HAS OFFICE |

Geo postings, local staff and lead columns are omitted when you don't supply that data.
