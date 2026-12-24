# PE Add-on Sourcing

Screen a list of companies for good buyout or add-on targets: founded years ago, mid-sized, headquartered in your target country, no VC funding on file (or only small rounds), no acquirer, parent, or sponsor on file, and with a stable or growing team over the past year. Give it your own candidate list (names, domains, URLs or a CSV/CRM export) or a platform company, whose similar companies become the candidates. For the top 3 it checks a long-tenured founder or owner as the main ownership evidence, using leader profiles or names you supply. Acquisition data is sparse and PE-owned companies have no VC rounds, so results say "not on file" rather than claiming a company is bootstrapped or independent. Work emails are opt-in.

## Example prompts
- "Screen these 10 US HVAC services companies (CSV attached) for add-on targets founded before 2016 with 25–250 employees."
- "Our platform is https://www.linkedin.com/company/acme-example — find similar UK founder-owned firms with no outside funding."
- "Check these Texas industrial distributors under $2M raised; here are the owners' profile URLs — include their emails."

## Credit estimate
Up to about **43 credits** for 10 candidates with the owner check on the top 3 (up to 4 per company for the profile with funding, acquisition and extra data; 1 per owner profile), **44** when starting from one platform company. Companies with no funding or acquisitions on file cost 1–2, so bootstrapped lists often come in around 20–30. Headcount trend and name/domain lookups are free, and candidates whose search-result headcount or country is clearly out of range are dropped before any paid call. Worst case, if every profile must be fetched live, +9 each (up to about 160–170). Work emails +1 each. The skill quotes the estimate, waits for your go-ahead, and reports the actual total.

## On v3
Screening, funding/acquirer/ownership checks, 12-month headcount trend and owner tenure all work. Finding companies by industry, country, size and founding year is not available on v3 yet: supply a candidate list or platform company. Owners come from profile URLs or names you supply, or from people search.

## Output preview

| Company | Founded | Headcount now / 12m ago | Trend | Funding | Ownership evidence |
|---|---|---|---|---|---|
| Acme | 2004 | 86 / 80 | stable | no VC funding on file | founder/owner on file (20 years) |
| Globex | 2009 | 140 / 121 | growing | low funding ($750,000) | operator CEO only |
