# Deal War Room

One offline HTML workspace per deal: account overview, buying committee, warm paths from your own LinkedIn connections export, dated hiring, headcount, funding, and company-update signals, and suggested plays. Built on the Enrich Layer MCP server (`https://mcp.enrichlayer.com/v2/mcp`) plus two stdlib-only Python scripts.

## Example prompts

- "Build a deal war room for northwind.example — focus on engineering and procurement leaders."
- "War room for these three accounts, and use my Connections.csv to find warm intros."
- "Build a deal room for https://www.linkedin.com/company/globex and pull work emails for the top 3."
- "Turn my account-dossier JSON for globex.com into a war room."

## Credit estimate

~76 credits per account on Growth+ plans or ~80 on other plans (lookup 2, profile with funding + extra + `use_cache="if-present"` 3 — its dated `updates[]` also become signals for free, current headcount 1 + six-month `at_date` snapshot 2 on Growth+ / 6 on other plans, 8 enriched committee members via `boolean_role_search` 66, job search 2). The opt-in executive-moves pull uses `sort_by` and adds ~140 (≈ 216 / 220 per account). Optional work emails add up to 3 each (charged up front, refunded when not found; always async, so they show as `pending (async)`). Both headcount snapshots use `use_cache="if-present"` + `coy_name_match="exclude"`, committee members must currently work at the exact account URL, and total funding comes from `extra.total_funding_amount`. The growth card is labelled from `growth_window_label` or `snapshot_date` (e.g. "18m growth (since 2025-06-01)"). Paste an `account-dossier` JSON (`dossier_json`) and the company calls are skipped (≈ 66 per account for the committee). For an org chart or warm-intro routes alone, use `buying-org-chart` or `warm-intro-paths`. The skill checks your balance and asks before spending more than 20 credits.

## Scripts

```bash
python3 scripts/parse_connections.py Connections.csv --stakeholders stakeholders.json --company "Northwind Labs"
python3 scripts/build_war_room.py payload.json deal-war-room.html
python3 -m unittest scripts/test_war_room.py
```

## Output preview

| Account | Employees | 6m growth | Stakeholders | Warm paths | Open roles | As of |
|---|---|---|---|---|---|---|
| Northwind Labs | 420 | +8.2% | 6 | 2 | 9 | 2026-12-15 |

The HTML file opens offline with an account switcher and Overview / Stakeholders / Relationship Map / Signals / Plays tabs.
