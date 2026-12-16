# Signal-Led Outreach

Writes one short cold email anchored in a real, dated signal about your prospect — never an invented one.

## Example prompts
- "Write a cold email to https://www.linkedin.com/in/alex-buyer/ about our billing platform."
- "Find a recent hook for Sam Lee at ledgerly.io and draft an email; also find their work email."
- "Draft outreach to this VP Ops using only signals from the last 60 days."

## Credit estimate
5–7 credits per prospect; +3 if you request a work email (charged up front, refunded when not found; the lookup is async, so it shows as `pending (async)`). Each `activities[]` post is dated for 0 credits by decoding its LinkedIn activity ID (`id >> 22` = epoch ms; for reshares this is the original post date) and must fall inside `signal_window_days`. In-window posts rank first, then dated company `updates[]` and `enrich_job_search` postings; activities that cannot be dated rank last, labelled `undated` and never called recent; the profile `summary` is never quoted and empty `articles[]` are skipped.

## Output preview

> **Hook:** Company update posted 2026-12-02 on expanding to Germany
> **Subject:** Your Germany launch
> **Body:** Saw the 2 Dec update on the Germany expansion — …
> **Work email:** pending (async)
