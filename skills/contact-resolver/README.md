# Contact Resolver

One skill for both directions: identify who is behind an email or phone number, or find work (and opt-in personal) contact details for a known person. Free disposable-email screening and no-charge-on-miss settings come first.

## Example prompts
- "Who owns the email ops.lead@example.com?"
- "Identify the person behind +14155550123."
- "Find the work email for Jane Doe at example.com — personal email too if available."

## Credit estimate
- Reverse email/phone: 3 credits on match, 0 on miss.
- Forward: 2 (lookup) + 3 (work email, refunded if not found) + 1 per personal email/number (opt-in).

## Output preview
| Input | Status | Person | Work email |
|---|---|---|---|
| jane@example.com | MATCH | linkedin.com/in/janedoe | — |
| Jane Doe @ example.com | MATCH | linkedin.com/in/janedoe | PENDING |
