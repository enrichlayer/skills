# Contact Job Changes

Checks CRM contacts against current Enrich Layer person data and labels each as still there, promoted, title changed, moved, or unverified — with a stale-data percentage and new-employer context for movers.

## Example prompts
- "Which of these 40 contacts have changed jobs? I've attached profile URLs."
- "Here's my CRM export with emails. Tell me who moved and where."
- "Find movers in this list and get work emails for them at their new companies."

## Credit estimate
1 per contact with a profile URL or email, 2 per name + domain row resolved via work email (1 if no address is found, 0 for a 404), +2 paging allowance per row whose recorded title contains CEO, Chief, Founder, Chair, President, Partner, VP or Board (extra `experience` pages), 1 per distinct new employer (+1 if funding is requested and on file), +1 per opt-in mover email found. Company resolution is free. 40 contacts with URLs and 8 movers' employers ≈ **48 credits** from stored copies; worst case +9 per profile that must be fetched live (48 + 9 × 48 = 480).

## On v3
Works from profile URLs, emails on file, or names with a company domain. There is no person search yet, so name-only contacts (or movers with no valid address at the old domain) are reported as needing a profile URL rather than searched for.

## Output preview
| Contact | Status | Now | Since |
|---|---|---|---|
| Jane Doe | MOVED | Sample Ltd, Director of Sales | 2026-09 |
| Ali Khan | STILL_THERE | Example Co, Sales Manager | 2023-02 |
