# Investor Portfolio Mapper

Diligence a VC or PE firm with Enrich Layer: investment, lead-investment and exit counts, total funds raised, listed exits, and a partner roster classified by background (operator, founder, career investor) — plus optional fit notes for your sector.

## Example prompts

- "Diligence northstar-ventures.example before we take their term sheet."
- "Who are the partners at https://www.linkedin.com/company/northstar-ventures and what are their backgrounds?"
- "Which of these two firms has more operator partners for a dev-tools seed round?"

## Credit estimate

≤ 89 credits per firm (lookup 2, profile with exit data + extra 3, up to 10 enriched partners via `boolean_role_search` 80, 4 deeper profiles 4). Confirmed before running.

## Output preview

| Firm | Investments | Lead | Lead ratio | Exits | Exit ratio | Fund raised | As of |
|---|---|---|---|---|---|---|---|
| Northstar Ventures | 212 | 74 | 0.35 | 31 | 0.15 | $1.2B | 2026-12-15 |

| Partner | Title | Tenure | Background | As of |
|---|---|---|---|---|
| Priya Nandakumar | General Partner | 6.2 yrs | Operator | 2026-12-15 |
