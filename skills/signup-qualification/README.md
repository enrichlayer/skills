# Signup Qualification

Triage product signups for sales: drop disposable addresses and set aside consumer emails for free, then identify the person and company behind business emails and rank them as HOT / WARM / NURTURE leads.

## Example prompts
- "Score today's 120 signups and tell me who sales should call."
- "Which of these trial emails are from funded B2B companies with 50–500 employees?"
- "Filter out disposable and Gmail signups, then rank the rest by buyer seniority."

## Credit estimate
Triage is free (common free/disposable domains are classified locally and cached; the API check allows ~2 calls / 30s and fails open on 429). ~4 per business email (enriched reverse email) + ~5 per unique company domain (enriched lookup 3 + funding profile 2; 6 under the `if-recent` default). 100 signups with 40 business emails across 30 domains ≈ **up to 310–340 credits**.

## Output preview
| Email | Person / Title | Company | Score | Tier |
|---|---|---|---|---|
| jane@example.com | Jane Doe / VP Engineering | Example Co | 88 | HOT |
