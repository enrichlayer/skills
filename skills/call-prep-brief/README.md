# Call Prep Brief

A one-screen, dated brief before any conversation. Three modes:

- **Triage** — is this inbound lead worth a call? (1–2 credits)
- **Pre-call** — who they are, what changed recently, three talking points.
- **Discovery** — signal-backed questions and likely pains for the meeting.

## Example prompts

- "Triage this inbound: jane@acme.example"
- "Prep me for my call tomorrow with https://www.linkedin.com/in/example-cfo. We sell fleet analytics."
- "Discovery plan for Thursday's meeting with these three people at Acme: <profile URL>, <profile URL>, <email>."

## Credit estimate

Triage 1–2 (person profile 1; `enrichlayer_contact_validate` +1 only when the email domain can't be classified locally; company size lookup is free) · Pre-call ≈ 3 per attendee and company (person 1 + company 1 + funding 1), +1 per extra attendee at the same company · Discovery ≈ 3–12. Posts on both profiles are free. Worst case adds 9 per profile that has to be fetched live (a pre-call brief can reach 21). Runs over 20 credits or five paid calls are quoted first and wait for confirmation; the actual total is reported at the end.

Talking points lead with the attendee's posts (dated from `publishedDate` or the activity ID, otherwise shown as `undated`), `headline`, career history, and dated company posts. The profile `about` text is never quoted.

## On v3

Works: person by profile URL or email, company profile with funding, posts, headcount trend and open-posting count. Attendees can be profile URLs, emails, or a name plus company (found with people search). Not available yet: open-role titles and posting dates (no job search), so hiring is a count only.

## Output preview

| Fact | Detail | Date |
|---|---|---|
| Role | VP Operations, ~75 days in role (approx) | 2026-10 |
| Funding | Series C | 2026-09-12 |
| Hiring | 6 open postings on the company profile | as of 2026-12-14 |
