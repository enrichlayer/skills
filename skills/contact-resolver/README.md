# Contact Resolver

One skill for both directions: identify who is behind an email or phone number, or find work (and opt-in personal) contact details for a known person. Free disposable-email screening and no-charge-on-miss settings come first.

## Example prompts
- "Who owns the email ops.lead@example.com?"
- "Identify the person behind +12020000123 who called us this morning."
- "Find the work email for Jane Doe at example.com — personal email too if available."

## Credit estimate
- Reverse email: 4 credits on match (3 + 1 for the enriched profile), 0 on miss. Reverse phone: 3 on match + 1 for the mandatory corroborating profile, 0 on miss; fictional/test `555` numbers are rejected before any call.
- Forward: 3 (enriched lookup) + 3 (work email, deducted upfront and refunded if not found; async — shown as `pending (async)`) + 2 per precise-validated personal email (0 when none found) / 1 per number (opt-in).

Phone matches are labeled `HIGH confidence` only when a corroborating profile agrees with the caller's name, company, location, or CRM context; otherwise `UNVERIFIED / LOW CONFIDENCE — confirm identity before referencing`.

## Output preview
| Input | Status | Person | Work email |
|---|---|---|---|
| jane@example.com | MATCH | linkedin.com/in/janedoe | — |
| Jane Doe @ example.com | MATCH | linkedin.com/in/janedoe | pending (async) |
