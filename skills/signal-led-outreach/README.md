# Signal-Led Outreach

Writes one short cold email anchored in a real, dated signal about your prospect — never an invented one.

## Example prompts
- "Write a cold email to https://www.linkedin.com/in/alex-buyer/ about our billing platform."
- "Find a recent hook for Sam Lee at ledgerly.example and draft an email; also find their work email."
- "Draft outreach to this VP Ops using only signals from the last 60 days."

## Credit estimate
2–3 credits per prospect from stored copies (person profile 1, company profile 1, +1 when the company has funding rounds; posts and activity are free). +1 for a work email (one returned on the profile, or one `enrichlayer_work_contact_find` call; 0 when nobody is found). +1 when you give a name and domain instead of a profile URL. Worst case +9 per profile fetched live, so up to about 21–23 credits for one prospect. The actual total is reported from the summed `creditCost`.

Hooks are posts dated by `publishedDate` (or a free activity-ID decode when it is missing) that fall inside `signal_window_days`. Person posts rank first, then company posts, a new role, a funding round, and articles; undated posts rank last and are never called recent. The profile `about` text is never quoted.

**On v3:** person posts, company posts, role changes, funding and work emails all work. Job-listing hooks are not available yet (only an open-posting count, shown as context); a prospect given by name needs a company domain and is resolved only through a valid work email, otherwise supply the profile URL.

## Output preview

> **Hook:** Company post published 2026-12-02 on expanding to Germany
> **Subject:** Your Germany launch
> **Body:** Saw the 2 Dec post on the Germany expansion — …
> **Work email:** found (valid)
> **Credits:** estimate 3 / actual 3
