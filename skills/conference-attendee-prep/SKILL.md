---
name: conference-attendee-prep
description: Triages an event, webinar, or booth attendee list (5–100 rows) into a ranked Must-Meet / Worth-a-Chat / Skip brief with one-line openers grounded in verified career history and recent activity. Use when asked to "prep for a conference", "who should I meet at this event", "rank this attendee list", or "triage webinar registrants".
---

# Conference Attendee Prep

Turn a raw attendee list into a short, ranked meeting plan: who to seek out, who is worth a quick chat, and who to skip — each with a one-line opener backed by a dated, verifiable fact.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `attendees` | Yes | — | 5–100 rows. Each row needs at least one of: work/personal email, person profile URL, X/Twitter URL or handle, or full name + company/domain. |
| `icp` | Yes | — | Target titles/seniority and company profile (industry, size band, funding stage). Read from a GTM context file if one exists. |
| `event` | No | — | Event name and date, used in openers and the brief header. |
| `include_personal_emails` | No | `false` | When `false`, free/disposable-email rows without another identifier land in **Free-Email Skipped**. |
| `max_paid_lookups` | No | `100` | Hard cap on paid person lookups. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight; balance lags 5–30s behind charges, so quote costs up front instead of diffing balances. |
| `enrich_disposable_email` | 0 (~2 calls / 30s) | Only for email domains not on the local free/disposable list and not already cached; fail open on HTTP 429. |
| `enrich_person_profile` | 1 with `use_cache="if-present"` | Profile URL or X/Twitter handle → full profile incl. `activities[]`. Cheapest path. |
| `enrich_reverse_email` | 3 + 1 (`enrich_profile="enrich"`) = 4 per hit; 0 on null with `lookup_depth="superficial"` | Work email only rows. |
| `enrich_person_lookup` | 2 + 1 (`enrich_profile="enrich"`) = 3 per hit; charged on null | Name + company/domain rows. |
| `enrich_company_profile` | 3 with `funding_data` + `extra` + `use_cache="if-present"` | Once per unique employer. |
| `enrich_company_lookup` | 2 (charged on null) | Optional: employer has a name but no company URL. |

**Typical budget:** attendees × (1–4) + unique employers × 3. Example: 40 attendees (25 profile/X URLs, 10 work emails, 5 name+company) with 30 unique employers = `25×1 + 10×4 + 5×3 + 30×3 = 170` credits. Always quote the estimate and get explicit confirmation before any paid call.

## Workflow

1. **Pre-flight.** Call `enrich_credit_balance()`. Classify every row by its cheapest identifier, compute the estimate, and pause for confirmation.
2. **Email triage (0 credits).** For rows whose only identifier is an email:
   - Check the domain against a local free/disposable list (`gmail.com`, `outlook.com`, `yahoo.com`, `icloud.com`, `proton.me`, `mailinator.com`, `yopmail.com`, …) and a per-domain cache first.
   - Only for unknown domains call `enrich_disposable_email(email=<email>)`. On HTTP 429, fail open (treat as unknown corporate) and note "check skipped".
   - Free/disposable rows go to **Free-Email Skipped** unless `include_personal_emails=true` or the row also has a profile URL, X handle, or company.
3. **Resolve each person with the cheapest exact lookup:**
   - Profile URL → `enrich_person_profile(profile_url=<url>, use_cache="if-present")` (1 cr).
   - X/Twitter handle or URL → `enrich_person_profile(twitter_profile_url="https://x.com/<handle>", use_cache="if-present")` (1 cr).
   - Work email → `enrich_reverse_email(email=<email>, lookup_depth="superficial", enrich_profile="enrich")` (4 cr per hit).
   - Name + company name only (no domain) → first resolve the domain with `enrich_company_lookup(company_name=<company>, enrich_profile="enrich")` (3 cr) and take the host of the returned `website`; `enrich_person_lookup` requires `company_domain`. No domain → **Unresolved**.
   - Name + company/domain → `enrich_person_lookup(first_name=<first>, last_name=<last>, company_domain=<domain>, enrich_profile="enrich")` (3 cr per hit; charged on null).
   - No match → **Unresolved** (never guess a person).
4. **Current employer.** Take the `experiences[]` entry with `ends_at == null`. Clamp future year-only `ends_at` dates (`{day: 31, month: 12, year: YYYY}`) to today and label them `"approx (year-only)"`.
5. **Deduplicate employers.** Collect unique `company_linkedin_profile_url` values (`unique_companies <= attendee_count`). For each: `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")`. If an experience has only a company name, optionally `enrich_company_lookup(company_name=<name>, enrich_profile="skip")` (2 cr) first.
   - Total funding: read `extra.total_funding_amount` first; otherwise sum non-null `funding_data[].money_raised` and label `"partial (N undisclosed)"`; if neither exists write `"not on file"`.
   - Keep employee scale (`company_size_on_linkedin` / `company_size`) and the 3 most recent `updates[]` with `posted_on` dates.
6. **Score each resolved attendee (0–100):**
   - Role fit: title/seniority matches ICP buyer (40), adjacent/influencer (20), other (0).
   - Company fit: size band + industry match (20), funding stage or recent round in last 12 months (10).
   - Recency: score strictly on dated facts — company `updates[].posted_on` or an `experiences[]` role change (`starts_at`) within 30 days (20), within 90 days (10). Person `activities[]` carry no date (only `title`, `link`, `activity_status`), so they never earn recency points.
   - Must-Meet ≥ 70, Worth-a-Chat 40–69, Skip < 40.
7. **Openers.** One line per Must-Meet and Worth-a-Chat attendee, citing exactly one fact: a dated fact from `headline`, `experiences[]`, or company `updates[]` with its date, or a recent activity from `activities[]` labeled `"undated (recent activity)"` — never invent a date for an `activities[]` item. **Never quote the person `summary`** (junk text has been observed live). If no dated fact exists, write a role-based opener and mark it "generic".

## Output Format

```markdown
## Conference Attendee Prep — <event> — run 2026-12-16
Credits: quoted 170, spent 158 · Resolved 36/40 · Unique employers 28

### Must-Meet (6)
| # | Attendee | Title @ Company | Score | Why | Opener (source, date) |
|---|---|---|---|---|---|
| 1 | Sarah Example | VP Revenue @ Acme | 85 | ICP buyer; Acme raised Series B | "Congrats on Acme's Series B — how is RevOps scaling with it?" (company updates[], 2026-11-20) |

### Worth-a-Chat (12)
| … same columns … |

### Skip (18)
| Attendee | Title @ Company | Score | Reason |

### Unresolved (4)
| Row | Identifier given | Reason (no match / lookup error) |

### Free-Email Skipped (3)
| Row | Email domain | Note |
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop, show partial results and credits spent. |
| 404 / null match | Put the row in **Unresolved**; never substitute a similar-looking person. |
| 429 on `enrich_disposable_email` | Fail open: treat the domain as unknown corporate and mark "check skipped". |
| 429 on paid tools | Back off and retry the same call (max 3 tries). |
| 503 | Retry once after a pause, then mark the row "temporarily unavailable". |
| Missing `activities[]` / `updates[]` | Score recency as 0 and use a role-based opener marked "generic". |
| Funding fields empty | Write `"not on file"`, never `0`. |
