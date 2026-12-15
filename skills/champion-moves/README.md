# Champion Moves

Finds people who recently left a customer account (or tracks named champions), scores their new company against your ICP and funding criteria, and suggests warm, fact-based re-engagement angles.

## Example prompts
- "Who recently left Example Co in sales or RevOps leadership, and where did they go?"
- "Here are 8 champion profile URLs — which moved to companies that fit our ICP (B2B SaaS, 100–1000 employees, US)?"
- "Find Example Co alumni now at funded startups and give me an outreach angle for each."

## Credit estimate
Alumni mode ≈ 98 credits by default (10 enriched leavers with `boolean_role_search` = 80, plus lookup and 8 destinations), filtered locally by `ends_at`. Opting into `sort_by="recently-left"` adds `+50` per call `+10` per employee (≈ 248 total; 64 credits even for one leaver). Champions mode ≈ 26 credits for 10 URLs.

## Output preview
| Person | New company | New role | Fit | Tier |
|---|---|---|---|---|
| Jane Doe | Sample Ltd | VP Operations | 85 | A |
