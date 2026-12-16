# Call Prep Brief

A one-screen, dated brief before any conversation. Three modes:

- **Triage** — is this inbound lead worth a call? (0–5 credits)
- **Pre-call** — who they are, what changed recently, three talking points.
- **Discovery** — signal-backed questions and likely pains for the meeting.

## Example prompts

- "Triage this inbound: jane@acme.com"
- "Prep me for my call tomorrow with <profile URL>. We sell fleet analytics."
- "Discovery plan for Thursday's meeting with the VP Ops and Head of Logistics at Globex."

## Credit estimate

Triage 0–5 · Pre-call ≈ 5 per attendee company (≈ 7 when the `if-recent` cache default adds 1 to each profile call; no paid `extra` person fields, which were all-null live) · Discovery ≈ 5–13. Larger meetings over 20 credits require confirmation. Talking points lead with the attendee's `activities[]` (dated for free from the LinkedIn activity ID, otherwise shown as `undated`), `headline`, career history, and dated company `updates[]`; the profile `summary` is never quoted (junk text has been seen on real profiles), and empty `articles[]` are reported as "none on file".

## Output preview

| Fact | Detail | Date |
|---|---|---|
| Role | VP Operations, 74 days in role | 2026-10-03 |
| Funding | Series C | 2026-09-12 |
| Hiring | 6 ops roles open | past month |
