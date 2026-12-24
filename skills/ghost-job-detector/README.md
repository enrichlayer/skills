# Ghost Job Detector

Checks whether a company's open job postings look like real, active hiring or stale "evergreen" listings. It compares how many postings the company has open with whether its headcount actually grew over the last 6 months (using dated headcount points), and looks for recent hiring posts on the company page. If you paste a posting's details (posted date, applicant count, description), it also scores its age, applicant saturation (200+) and evergreen wording. Results are likelihoods based on evidence, never proof. Companies with no postings listed get their own "insufficient data" label instead of a guess.

**On v3:** posting counts, 6-month headcount change and hiring posts work for any company URL, domain or name. There is no job search or job posting lookup yet, so posting age, applicants and description wording only come from details you paste, and a job URL on its own cannot be opened. Recent-joiner checks use profile URLs you supply or people search.

## Example prompts

- "Are acme.example and globex.example actually hiring, or are those ghost jobs?"
- "Is this Data Engineer role at acme.example real? Posted 92 days ago, 200+ applicants, description below."
- "Audit these 5 companies' open postings — which look evergreen?"
- "Check these 3 profiles to see if Acme really hired recently."

## Credit estimate

| Scenario | Credits (stored copy) | Worst case (live fetch) |
|---|---|---|
| Per company (URL, domain or name) | 1 (2–3 for large companies whose headcount history must be paged) | 10 + paging |
| 10 companies by domain | 10–30 | 100 + paging |
| Pasted posting details | 0 | 0 |
| Opt-in joiner check, per supplied profile | 1 | 10 |

Domain lookup and company posts are free. `enrichlayer_credits_check` reads the remaining balance for free: the skill quotes the estimate, asks before spending, and reports the actual total.

## Output preview

```
| Company | Open postings | Posting age | Applicants | 6m Δ | Signal |
|---|---|---|---|---|---|
| acme.example | 48 | 92d (pasted) | 200+ (pasted) | −4% | EVERGREEN / STALLED SIGNAL |
| globex.example | 4 | — | — | +9% | LIKELY ACTIVE HIRING |
| hooli.example | 1,000 (possibly capped) | — | — | +2.4% after a step change | GROWING, HIRING UNCONFIRMED |
| initech.example | 0 | — | — | +1% | NO POSTINGS LISTED (insufficient data) |
```
