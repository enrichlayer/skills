# Prospect Search

Person-first lead finder: search people by title, location, and keywords; verify they currently hold the role; score their employers against your ICP; and optionally queue work emails for the best fits. If a search comes back empty, it relaxes filters step by step and tells you what changed.

## Example prompts
- "Find 10 VPs of Sales in Austin and score their companies against our ICP (50–500 employees, Series A+)."
- "Person-first search: Heads of RevOps in the UK with Salesforce skills; emails for the top 3."
- "Search for Data Engineering Managers in Berlin working in fintech."

## Credit estimate
10 people with 10 unique employers ≈ 70 credits (30 for search at 3 per URL, 10 to verify profiles, 30 to score companies at 3 each). Shared employers are scored once. Work emails are opt-in at 3 each (refunded if not found, `pending (async)`). An empty search costs 0 (multi-word cities are quoted, e.g. `"San Francisco"`, and relax to region if empty). Company size is scored from `company_size_on_linkedin` rather than the often-stale size bucket.

## Output preview

| Rank | Name | Title | Company | ICP score | Email |
|---|---|---|---|---|---|
| 1 | Jane Doe | VP Sales | Acme (acme.example) | 4/4 | pending (async) |
| 2 | John Roe | VP Sales | Globex (globex.example) | 3/4 | not_requested |
