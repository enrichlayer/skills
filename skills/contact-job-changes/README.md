# Contact Job Changes

Checks CRM contacts against current Enrich Layer person data and labels each as still there, promoted, moved, or unverified — with a stale-data percentage and new-employer context for movers.

## Example prompts
- "Which of these 40 contacts have changed jobs? I've attached profile URLs."
- "Check my champion list (name + company) and tell me who moved and where."
- "Find movers in this list and get work emails for them at their new companies."

## Credit estimate
1–2 per contact with URL, 3 per enriched name lookup (0 on miss), 1–2 per new employer, +3 per opt-in work email (deducted upfront; async — rows show `pending (async)` until delivered, refunded if not found). 40 contacts ≈ **50–90 credits**.

## Output preview
| Contact | Status | Now | Since |
|---|---|---|---|
| Jane Doe | MOVED | Sample Ltd, Director of Sales | 2026-09 |
| Ali Khan | STILL_THERE | Example Co, Sales Manager | 2023-02 |
