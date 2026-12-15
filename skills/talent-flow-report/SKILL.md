---
name: talent-flow-report
description: Analyze where a company's recent hires came from (feeder companies) and where recent leavers went (destination companies), optionally by department. Use when asked about "talent flow", "where do their people come from/go", "feeder companies", or "attrition destinations" for a company domain.
---

# Talent Flow Report

Show a company's inbound feeders and outbound destinations from its most recently joined and most recently departed employees.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company_domain` | Yes | — | e.g. `example.com` |
| `company_name` | No | none | Improves resolution |
| `department` | No | none | Builds `boolean_role_search`, e.g. `"engineer" OR "developer"` |
| `country` | No | none | ISO alpha-2 filter on employee list |
| `recency_sorted` | No | `false` | Opt-in: pass `sort_by` (`+50` per call `+10` per employee). Default low-cost mode omits `sort_by` and filters `starts_at` / `ends_at` locally. |

## Tools & Credit Budget

Server: `https://mcp.enrichlayer.com/mcp`

| Tool | Cost | Use |
|---|---|---|
| `enrich_credit_balance` | 0 | Mandatory pre-flight |
| `enrich_company_lookup` | 2 — **charges on 200 even on null match** | Domain → company URL |
| `enrich_employee_count` | 1 with `use_cache="if-present"` (required — omitting it returns HTTP 400 on `if-recent` accounts) | Current headcount context |
| `enrich_employee_list` | 3/employee + `sort_by` (`+50`/call, `+10`/employee) + `enrich_profiles="enrich"` (`+1`/employee); `boolean_role_search` `+10`/call `+3`/employee; `country` `+3`/employee | Joiners and leavers; **one page per MCP call**, `page_size` ≤ 10 with `enrich_profiles="enrich"` |

Estimate: 2 + 1 + 190 joiners (`50 + 10×14`) + 190 leavers = **383 credits**; a department slice (two `boolean_role_search` lists, `10 + 50 + 10×17` each) adds 80 (`2 × (10 + 3×10)`, since Steps 4–5 already pull the same two `sort_by` lists), for ~463 total; `country` adds 30 per list. **`sort_by` surcharge:** `+50` per call `+10` per employee — even a single enriched employee with `page_size="1"` costs `3 + 50 + 10 + 1` = 64 credits. **Default low-cost mode** omits `sort_by`: 2 + 1 + 10 joiners × 4 + 10 leavers × 4 = **~83 credits**, filtering `starts_at` / `ends_at` locally (the page is then a directional sample, not the most recent movers). The ~383-credit figure above applies only when `recency_sorted=true`. Confirm (> 20 credits).

## Workflow

1. `enrich_credit_balance`; quote estimate; confirm.
2. `enrich_company_lookup(company_domain=..., company_name=...)`. If null, stop (credit spent) and ask for the company URL.
3. `enrich_employee_count(url=..., coy_name_match="exclude", use_cache="if-present", employment_status="current")` for context.
4. Joiners: `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="current", enrich_profiles="enrich", page_size="10", country=?, boolean_role_search=?)` — add `sort_by="recently-joined"` only when `recency_sorted=true`.
5. Leavers: `enrich_employee_list(url=..., coy_name_match="exclude", employment_status="past", enrich_profiles="enrich", page_size="10", country=?, boolean_role_search=?)` — add `sort_by="recently-left"` only when `recency_sorted=true`.
   **Strict post-filter (both lists):** keep only people whose `experiences[]` contain the target's normalized `company_linkedin_profile_url` (joiners: that entry has `ends_at == null`). Clamp a future year-only `ends_at` (`{day: 31, month: 12, year: YYYY}`) to today and label it `"approx (year-only)"` — such people are current, not leavers. In low-cost mode, sort locally by `starts_at` (joiners) / `ends_at` (leavers) descending.
6. **Feeders**: for each joiner, the experience immediately before their target-company `starts_at` → feeder company. **Destinations**: for each leaver, the experience starting on/after their target-company `ends_at` → destination (or `unknown`).
7. Aggregate counts per company; compute median days between previous end and new start; list titles moving.
8. Summarise: top 3 feeders, top 3 destinations, net flow per company (joined-from − left-to), and the window covered (min/max dates in sample).

Sample is ≤ 10 per direction — state it as directional, not statistical. Never fabricate signals or fields; stamp every claim with its API date.

## Output Format

Feeders:

| Feeder Company | Joiners | Example Titles | Latest Join Date |
|---|---|---|---|

Destinations:

| Destination Company | Leavers | Example Titles | Latest Leave Date |
|---|---|---|---|

JSON:
```json
{"company":{"url":"","domain":"","headcount":0},"window":{"from":"YYYY-MM","to":"YYYY-MM"},"feeders":[{"company":"","count":0,"titles":[]}],"destinations":[{"company":"","count":0,"titles":[]}],"net_flow":[{"company":"","net":0}],"sample_size":{"joiners":0,"leavers":0},"api_date":"YYYY-MM-DD"}
```

## Error Handling

- **401**: invalid key — stop.
- **403**: insufficient credits — show balance; skip department slice.
- **404**: company not found — ask for company profile URL.
- **429**: back off 2s/4s/8s.
- **503**: retry once after 10s; else partial report.
- **Null lookup / empty list**: say so plainly; do not infer flows from missing data.
