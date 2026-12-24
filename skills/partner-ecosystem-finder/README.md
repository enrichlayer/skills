# Partner Ecosystem Finder

Find consultancies, agencies, systems integrators, and tech partners that work in your platform's ecosystem. Start from known partners' lookalikes, from a list of companies you already have, or both. Each candidate is checked for your keyword in its profile, categories, website technologies and recent posts, and shown with its open-job count. Optionally verify Partnerships/Alliances contacts you supply.

## Example prompts
- "Expand from our partners acme.example and globex.example — which similar firms work with Snowflake?"
- "Here are 10 US IT consultancies from our CRM export. Which of them show Salesforce focus?"
- "Rank these UK agencies for HubSpot and check these two alliances contacts, with emails."

## Credit estimate
2 seeds + 10 candidates without contacts ≈ 12 credits (1 per company profile, recent posts included free). Worst case, if every profile has to be fetched live: 120 credits. Resolving names and domains and scanning post archives are free. Supplied contacts cost 1 each, plus 1 per work email returned (or 1 for a fallback email lookup, free when no one is found).

## On v3
Works: seed expansion via similar companies, profile/post/technology keyword evidence, open-job counts, contact verification and work emails. Needs your input: a seed list or company list (no filtered company search yet). Contacts come from profile URLs you supply or from people search. Job postings filtered by keyword, with titles, are not available yet; the open-job count covers all roles.

## Output preview

| Rank | Partner | Size | Evidence tier | Ecosystem evidence | Latest keyword post | Open jobs (all roles) | Contact |
|---|---|---|---|---|---|---|---|
| 1 | Acme Consulting | 51-200 | Strong | description, 3 posts | 2026-12-10 | 14 | Head of Alliances |
| 2 | Globex Digital | 11-50 | Weak | technologies only | — | 0 listed (may recruit elsewhere) | — |

Companies you name are never silently dropped: an HQ outside your country is labelled, and names that cannot be resolved are listed so you can supply the URL.
