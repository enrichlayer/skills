# Contact Resolver

One skill for both directions: identify who is behind an email or phone number, or find work (and opt-in personal) contact details for a known person. Free disposable-email screening and no-charge-on-miss settings come first.

## Example prompts
- "Who owns the email ops.lead@example.com?"
- "Identify the person behind +14155550123."
- "Find the work email for Jane Doe at example.com — personal email too if available."

## Credit estimate
- Reverse email: 4 credits on match (3 + 1 for the enriched profile), 0 on miss. Reverse phone: 3 on match, 0 on miss.
- Forward: 3 (enriched lookup) + 3 (work email, refunded if not found) + 2 per precise-validated personal email / 1 per number (opt-in).

## Output preview
| Input | Status | Person | Work email |
|---|---|---|---|
| jane@example.com | MATCH | linkedin.com/in/janedoe | — |
| Jane Doe @ example.com | MATCH | linkedin.com/in/janedoe | PENDING |
