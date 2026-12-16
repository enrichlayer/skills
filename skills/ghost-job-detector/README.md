# Ghost Job Detector

Checks whether a company's open job postings look like real, active hiring or stale "evergreen" listings. It combines how old each posting is, how many people have applied (LinkedIn caps this at 200+), the wording of the job description, and whether the company's verified headcount actually grew over the last 6 months. Results are likelihoods based on evidence — never proof. Companies with no LinkedIn postings get their own "insufficient data" label instead of a guess, and you can paste a single job posting URL to audit just that job's company.

## Example prompts

- "Are acme.example and globex.example actually hiring engineers, or are those ghost jobs?"
- "Is this job real? https://www.linkedin.com/jobs/view/1234567890"
- "Audit these 5 companies' open postings from the past month — which look evergreen?"
- "Is the Staff Designer role at Acme real? Also check who recently joined the design team."

## Credit estimate

| Scenario | Growth+ | Other plans |
|---|---|---|
| Per company (URL, 2 sampled job descriptions) | ~10 | ~14 |
| Per company given as a domain | +2 | +2 |
| 10 companies by domain | ~120 | ~160 |
| Opt-in recent joiners check | up to 145 per company | same |

The skill checks your balance first and asks before spending.

## Output preview

```
| Company | Postings | Freshest / oldest | Applicants | 6m Δ | Signal |
|---|---|---|---|---|---|
| acme.example | 10+ | 3d / 92d | 200+ | −4% | EVERGREEN / STALLED SIGNAL |
| globex.example | 4 | 2d / 12d | 37 | +9% | LIKELY ACTIVE HIRING |
| initech.example | 0 | — | — | +1% | NO LINKEDIN POSTINGS (insufficient data) |
```
