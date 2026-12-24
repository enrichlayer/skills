# Deal War Room

One offline HTML workspace per deal: account overview, the buying committee you name, warm paths from your own LinkedIn connections export, dated headcount, funding, open-posting and company-post signals, and suggested plays. Built on the Enrich Layer MCP server (`https://mcp.enrichlayer.com/mcp`) plus two stdlib-only Python scripts.

## Example prompts

- "Build a deal war room for northwind.example. Here are the six people on the buying committee: <profile URLs>."
- "War room for these three accounts from my CRM export, and use my Connections.csv to find warm intros."
- "Build a deal room for https://www.linkedin.com/company/globex and find work emails for the top 3 stakeholders."
- "Turn my account-dossier JSON for globex.example into a war room."

## Credit estimate

~11 credits per account when stored copies are used: company profile with `funding` + `extra` 3 (headcount series, open-posting count and investors come in the same answer), 8 stakeholder profiles 8. Domain lookup and the company post archive are free. Worst case, every profile fetched live: +9 each, up to ~92 per account. Optional work emails add about 1 per stakeholder (`enrichlayer_work_contact_find` costs 0 when nothing is found). With an `account-dossier` JSON the company call is skipped (≈ 8 per account). The skill quotes the estimate, waits for your go-ahead, and reports the actual total from each answer's `creditCost`.

Committee members must currently work at the exact account URL. The growth card is labelled from the real dates of the two `employeeCountOverTime` points used (e.g. "6m growth (since 2026-06-01)"). For an org chart or warm-intro routes alone, use `buying-org-chart` or `warm-intro-paths`.

**On v3:** account overview, headcount trend, funding, posts, open-posting count, stakeholder verification, warm paths and work emails all work. Finding the buying committee needs your input (profile URLs, emails or a CRM/CSV export), because employee lists and role search are not available yet; open postings are a count only, without titles or dates.

## Scripts

```bash
python3 scripts/parse_connections.py Connections.csv --stakeholders stakeholders.json --company "Northwind Labs"
python3 scripts/build_war_room.py payload.json deal-war-room.html
python3 -m unittest scripts/test_war_room.py
```

## Output preview

| Account | Employees | Growth (window) | Stakeholders | Warm paths | Open postings | As of |
|---|---|---|---|---|---|---|
| Northwind Labs | 420 | +8.2% (6m) | 6 | 2 | 9 | 2026-12-15 |

The HTML file opens offline with an account switcher and Overview / Stakeholders / Relationship Map / Signals / Plays tabs.
