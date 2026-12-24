# Contact Resolver

One skill for both directions: identify who is behind an email address, or find work (and opt-in personal) contact details for a known person. Disposable addresses are screened locally for free, and misses cost nothing.

## Example prompts
- "Who owns the email ops.lead@acme.example?"
- "Find the work email for https://www.linkedin.com/in/example-cfo — personal email and phone too, I opt in."
- "Find Jane Doe's work email at acme.example."

## Credit estimate
- Reverse email: 1 credit on match, 0 on miss.
- Forward with a profile URL: 1 base + 1 per work email returned = 2 typical; +1 if `enrichlayer_work_contact_find` is needed because none came back.
- Forward with name + domain: 0 (domain check) + 1 (`enrichlayer_work_contact_find`) + 1 (profile by the valid email) = 2.
- Personal data (opt-in): +1 per personal email and +1 per phone number returned. Example: profile URL with one work email, one personal email and one phone = 4.
- Worst case: +9 per profile that has to be fetched live. The skill quotes the estimate before a batch and reports the actual total from `creditCost`.

## On v3
Email → person and person → work/personal contacts work. Reverse phone lookup and person search are not available yet: for a phone number, supply a suspected profile URL to compare numbers against; for a name without a profile URL, the skill only resolves the person through a validated work email at the company domain you give.

## Output preview
| Input | Status | Person | Work email |
|---|---|---|---|
| ops.lead@acme.example | MATCH | linkedin.com/in/example-cfo | — |
| Jane Doe @ acme.example | MATCH (resolved via work email) | linkedin.com/in/janedoe | jane.doe@acme.example (valid) |
| +12020000123 | NOT_AVAILABLE_ON_V3 | — | — |
