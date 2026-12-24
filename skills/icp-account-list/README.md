# ICP Account List

Takes your list of candidate companies (or a few seed customers whose similar companies become candidates), checks each against your ICP — HQ country, size, industry, keywords, founding year — and ranks the matches by 6-month headcount growth and open postings, with funding verified from each company profile. Every number is dated. Optionally verifies one buyer per account from the profile URLs or names you supply, finds their work email, and writes a dated outreach draft.

## Example prompts
- "Here are 15 US fintech companies from my CRM export — keep the 50–500 employee ones and rank them by growth."
- "Use acme.example and two other customers as seeds, find similar German logistics software firms founded after 2015, and rank them."
- "Rank these accounts with my GTM context and show open postings for each."
- "ICP to outreach: rank these 5 payroll companies, verify the VP Finance profiles I pasted, and draft emails."

## Credit estimate
Up to 4 credits per account for a stored profile: 1 base + 1 for funding rounds + 1 for extra data (the funding total), each charged only when it returns data, plus 1 when the headcount-over-time series is too long for the first answer and has to be read separately. Open postings come from the same profile at no extra cost; resolving names and domains is free. Seeds cost 1 each. 10 accounts ≈ 40 credits at most; worst case ≈ 130 if every profile has to be fetched live (+9 each).

Opt-in stages: `include_buyers=true` adds 1 credit per buyer profile (2 when you give only a name and it is resolved via work email); `draft_outreach=true` writes drafts from data already fetched (0 credits); `find_email=true` adds 1 per buyer (free when nobody is found). 10 accounts with 5 buyers and emails ≈ 50 credits, up to 185 if everything is fetched live. You confirm before every paid stage, and the run ends with the actual credits charged.

Zero postings show as "0 postings on company profile (may recruit elsewhere)", not "not hiring". Growth scoring uses the same bands as `account-prioritizer`.

**On v3:** profile checks, headcount growth, funding, open-postings counts, buyer verification and work emails work. Filtered company search and job titles are not available on v3 yet, so you supply the candidate companies (list, CSV or seeds). Buyers come from profile URLs or names you supply, or from people search by role.

## Output preview

| Rank | Company | 6m growth | Trend | Open postings | Score | As of |
|---|---|---|---|---|---|---|
| 1 | Example Ledger | +32% (2026-06-01 → 2026-12-01) | growing | 14 | 100 | 2026-12-15 |
| 2 | Sample Freight | +11% (2026-06-01 → 2026-12-01) | stable | 0 postings on company profile (may recruit elsewhere) | 40 | 2026-12-15 |

Dropped 2 rows: HQ outside US.
