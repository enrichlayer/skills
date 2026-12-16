# Champion Moves

Finds people who recently left a customer account (alumni), scores their new company against your ICP and funding criteria, and suggests warm, fact-based re-engagement angles.

## Example prompts
- "Who recently left Example Co in sales or RevOps leadership, and where did they go?"
- "Which Example Co alumni from the last 6 months moved to companies that fit our ICP (B2B SaaS, 100–1000 employees, US)?"
- "Find Example Co alumni now at funded startups and give me an outreach angle for each."

## Credit estimate
≈ 99 credits by default (1-credit alumni pool count, 10 enriched leavers with `boolean_role_search` = 80, plus lookup and 8 destinations), filtered locally by `ends_at` within `lookback_months`. `sort_by="recently-left"` is suggested only when the pool exceeds one page and adds `+50` per call `+10` per employee (≈ 249 total; 64 credits even for one leaver). Tracking named contacts? Use `contact-job-changes`.

## Output preview
| Person | New company | New role | Fit | Tier |
|---|---|---|---|---|
| Jane Doe | Sample Ltd | VP Operations | 85 | A |
