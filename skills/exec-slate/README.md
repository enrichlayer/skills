# Exec Slate

Rank leadership candidates you already have and check whether they actually scaled organizations: each past company's headcount history is read at the points nearest the candidate's start and end dates.

## Example prompts
- "Here are 8 VP Engineering profile URLs for a Series B fintech; rank them and show who scaled teams 3x."
- "Rank the CFO candidates in this ATS export (CSV attached) by verified growth-round experience."
- "Verify scale-up claims for these 6 Chief Product Officer candidates: <profile URLs>."

## Credit estimate
Defaults (8 candidates, 2 roles verified each): 8 profiles × 1 + up to 16 unique companies × 2 (base + funding) ≈ **40 credits** from stored copies, less when candidates share employers, plus +1 per `enrichlayer_results_more` page for long career histories or large companies' headcount series (typically ~40–80 in total). Worst case if every profile must be fetched live: +9 each. Growth and scale only score for roles with an in-tenure round at the brief's funding stage (± one step); other roles' headcount series are not paged unless you opt in. Roles that ended before about 2013 are flagged up front as unlikely to be verifiable. Board, advisor and investor seats are skipped. Company name/domain resolution is free. Headcount comes from `employeeCountOverTime` points (shown with their own dates, never interpolated); scale is company-wide headcount, not the candidate's own team. The estimate is confirmed before running and the actual total is reported afterwards.

On v3: verification, headcount-during-tenure and funding context work; candidate sourcing does not (no person search yet), so you supply the candidate profile URLs or a CSV export.

## Output preview

| Rank | Candidate | Role Checked | Status | Headcount Start → End | Growth % | Stage-relevant | Score | Updated |
|---|---|---|---|---|---|---|---|---|
| 1 | A. Smith | VP Eng @ ExampleCo (2021-03 → 2024-06) | verified | 80 (2021-03-01) → 410 (2024-06-01) | 413% | Y | 95 | 2026-12-15 |
