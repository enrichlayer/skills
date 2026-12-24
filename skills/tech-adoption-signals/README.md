# Tech Adoption Signals

Evidence-based "who uses what" checks for a list of accounts. For each company it looks at the web technologies detected on its website, the software products listed on its profile, its recent posts, and, if you supply employee profile URLs, the skills those people list. Every match is tagged `Product Listing`, `Web Technology`, `Company Post` or `Employee Skill` with a confidence level, and the report always says it is proxy evidence, not a verified install base.

## Example prompts

- "Do acme.example and globex.example use Snowflake? Show me the evidence."
- "Which of my 10 target accounts show signs of running HubSpot or Segment?"
- "Here are 3 profile URLs of data engineers at globex.example — do they list dbt as a skill?"

## Credit estimate

1 credit per account for any number of tools (one company profile; resolving domains and reading posts is free). Each employee profile you supply adds 2 (profile + career insight with skills).

- 10 accounts × 1–3 tools: **10 credits** from stored copies, up to 100 if every profile has to be fetched live.
- Same 10 accounts plus 3 employee profiles each: **70 credits**, up to 430 worst case.

`enrichlayer_credits_check` reads the remaining balance for free; the skill quotes the estimate and waits for your confirmation above 20 credits or five paid calls, then reports the actual total. There is no open-market discovery mode; build the account list first with `icp-account-list` or `lookalike-accounts`.

## On v3

Website technologies, product listings, post scanning and skills on supplied profiles work. Job-posting text is not available on v3 yet. The skill check counts employees who list the tool with people search, or reads employee profile URLs you supply (e.g. from your CRM). `technologies` covers the public website listed on the profile (the report names it), so back-office tools like warehouses rarely show up there. Technology and product lists are short samples and post titles are truncated excerpts, so "no evidence found" never means "not used"; the report shows what was checked and its coverage.

## Output preview

| Account | Evidence tier | Confidence | Source date |
|---|---|---|---|
| acme.example | Product Listing + Company Post | High | updated 2026-12-01; posted 2026-11-20 |
| globex.example | Employee Skill — 1 supplied profile | Low | updated 2026-11-28 |
