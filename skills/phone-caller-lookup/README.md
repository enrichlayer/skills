# Phone Caller Lookup

Know who's on the line. Normalize any phone number to E.164, reverse-resolve it with Enrich Layer, and return a caller card with name, title, and company. Numbers with no profile cost nothing.

## Example prompts

- "Who is calling from (415) 555-0142?"
- "Enrich the phone column of this CRM export (UK numbers) with name and company."
- "Triage these WhatsApp lead numbers — who are they and where do they work?"

## Credit estimate

- No match: 0 credits
- Match only: 3 · with person profile: 4 · with company profile: 5 (with `use_cache="if-present"` passed explicitly)
- Under the `if-recent` default that new accounts use: person 5 · company 7
- 25 numbers at `full` depth: up to 125 credits (175 under `if-recent`) (likely less — unmatched numbers are free)

## Output preview

| E.164 | Status | Name | Title | Company |
|---|---|---|---|---|
| +14155550142 | matched | Elena Park | Head of Procurement | Brightwell Foods |
| +442079460018 | no_match | — | — | — |
