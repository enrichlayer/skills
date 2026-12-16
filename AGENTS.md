# AGENTS.md

Guidance for AI agents and contributors authoring skills in this repository.

## Identity & Scope

- Skills in this repository are built exclusively for **Enrich Layer** (https://enrichlayer.com).
- Never invent endpoints, tools, parameters, response fields, or credit costs. If something is not documented in the canonical references below, do not use it.

## Sole Default MCP Server

- **`https://mcp.enrichlayer.com/mcp`** — hosted streamable HTTP server, backed by `@enrichlayer/mcp-server` (`enrichlayer/mcp-server`), exposing **25 tools** over the `/api/v2/*` API.
- Of these 25 tools, **23 are skill-eligible**. `enrich_student_list` is deprecated, and `enrich_job_count` is excluded from authored skills after live tests returned `{count: 0}` on active companies and intermittent HTTP 503s — always use `enrich_job_search` (and count the returned jobs) instead. `scripts/validate.mjs` rejects both tokens anywhere in `skills/**` and `rules/**`.
- Every skill in this repository must be designed, documented, and verified strictly against these 23 skill-eligible tools and their actual MCP parameters unless explicitly instructed otherwise.

## Canonical Documentation & References

- Docs portal: https://enrichlayer.com/docs
- Agent quickstart: https://enrichlayer.com/agents.md
- LLM indexes: https://enrichlayer.com/llms.txt and https://enrichlayer.com/llms-full.txt
- OpenAPI v2 spec (canonical): https://enrichlayer.com/docs/api/v2/openapi.json (and `.yaml`)
- MCP setup guide: https://enrichlayer.com/mcp
- CLI docs: https://enrichlayer.com/docs/cli (`enrichlayer-cli` / `el`)

## Complete 25-Tool Inventory (`https://mcp.enrichlayer.com/mcp`)

### Company (7)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_company_profile` | `GET /api/v2/company` | 1 base (`+1` each for `categories`/`funding_data`/`exit_data`/`acquisitions`/`extra`; `use_cache=if-recent` adds 1) | `url`, `categories`, `funding_data`, `exit_data`, `acquisitions`, `extra`, `use_cache` |
| `enrich_company_lookup` | `GET /api/v2/company/resolve` | 2 (charges on 200 even on null match) | `company_name`, `company_domain`, `company_location`, `enrich_profile` |
| `enrich_company_id_lookup` | `GET /api/v2/company/resolve-id` | 0 | `id` |
| `enrich_company_picture` | `GET /api/v2/company/profile-picture` | 0 | `company_profile_url` |
| `enrich_employee_list` | `GET /api/v2/company/employees/` | 3 per employee returned (`boolean_role_search`: `+10`/call `+3`/employee; `sort_by` other than `none`: `+50`/call `+10`/employee; `country`: `+3`/employee; `enrich_profiles="enrich"`: `+1`/employee; `use_cache="if-recent"`: `+1` (Growth+) or `+2` (other plans)/employee; `resolve_numeric_id="true"`: `+2`/call) | `url`, `boolean_role_search`, `coy_name_match`, `country`, `employment_status` (`current`/`past`/`all`), `enrich_profiles` (`skip`/`enrich`), `page_size` (1–9999, or 1–10 if `enrich_profiles="enrich"`), `resolve_numeric_id`, `sort_by` (`recently-joined`/`recently-left`/`oldest`/`none`), `use_cache` |
| `enrich_employee_count` | `GET /api/v2/company/employees/count` | 1 base (`at_date`: `+1` Growth+ or `+5` other plans, i.e. `2` or `6` per historical snapshot; `use_cache="if-recent"` `+1`; `estimated_employee_count="include"` `+1`) | `url`, `at_date` (`YYYY-MM-DD`), `coy_name_match`, `employment_status`, `estimated_employee_count`, `use_cache` |
| `enrich_employee_search` | `GET /api/v2/company/employee/search/` | `10` per request `+ 6` per employee returned (URL-only by default; `country`: `+3`/employee; `enrich_profiles="enrich"`: `+1`/employee; `resolve_numeric_id="true"`: `+2`/call) | `company_profile_url`, `keyword_boolean`, `country`, `enrich_profiles`, `page_size`, `resolve_numeric_id` |

### Person (4)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_person_profile` | `GET /api/v2/profile` | 1 base (`use_cache=if-recent` adds 1; new accounts default to `if-recent`; `extra` `+1`; `personal_contact_number` `+1`/number; `personal_email` `+1`/email; `skills` 0 extra) | `profile_url`, `twitter_profile_url`, `facebook_profile_url`, `extra`, `personal_contact_number`, `personal_email`, `skills`, `use_cache` |
| `enrich_person_lookup` | `GET /api/v2/profile/resolve` | 2 (charges on null match unless `similarity_checks="skip"`) | `first_name`, `company_domain`, `last_name`, `title`, `location`, `similarity_checks`, `enrich_profile` |
| `enrich_person_picture` | `GET /api/v2/person/profile-picture` | 0 | `person_profile_url` |
| `enrich_role_lookup` | `GET /api/v2/find/company/role/` | 3 (charges on 200 even on null match) | `company_name`, `role`, `enrich_profile` |

### Contact (6)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_reverse_email` | `GET /api/v2/profile/resolve/email` | 3 (charges on null when `lookup_depth="deep"`; use `lookup_depth="superficial"` to avoid null charges) | `email`, `lookup_depth`, `enrich_profile` |
| `enrich_reverse_phone` | `GET /api/v2/resolve/phone` | 3 (0 when no profiles found) | `phone_number` (E.164) |
| `enrich_work_email` | `GET /api/v2/profile/email` | 3 (refunded if not found; may run asynchronously via `callback_url` when uncached) | `profile_url`, `callback_url` |
| `enrich_personal_contact` | `GET /api/v2/contact-api/personal-contact` | 1 per number returned | `profile_url`, `twitter_profile_url`, `facebook_profile_url`, `page_size` |
| `enrich_personal_email` | `GET /api/v2/contact-api/personal-email` | 1 per email returned (`email_validation="precise"` `+1`/email; `fast` `0` extra) | `profile_url`, `twitter_profile_url`, `facebook_profile_url`, `email_validation`, `page_size` |
| `enrich_disposable_email` | `GET /api/v2/disposable-email` | 0 (returns `is_disposable_email`, `is_free_email`) | `email` |

### Search (2)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_company_search` | `GET /api/v2/search/company` | 3 per URL returned (`+1`/result if `enrich_profiles="enrich"`; `+1` or `+2` if `use_cache="if-recent"`) | `country`, `region`, `city`, `type`, `follower_count_min`, `follower_count_max`, `name`, `industry`, `primary_industry`, `specialities`, `employee_count_category`, `employee_count_min`, `employee_count_max`, `description`, `founded_after_year`, `founded_before_year`, `funding_amount_min`, `funding_amount_max`, `funding_raised_after`, `funding_raised_before`, `page_size` (1–100, default 10), `next_token`, `enrich_profiles`, `use_cache` |
| `enrich_person_search` | `GET /api/v2/search/person` | 3 per URL returned (default `page_size="10"`) | `country`, `first_name`, `last_name`, `education_field_of_study`, `education_degree_name`, `education_school_name`, `education_school_profile_url`, `current_role_title`, `past_role_title`, `current_role_before`, `current_role_after`, `current_company_profile_url`, `past_company_profile_url`, `current_job_description`, `past_job_description`, `current_company_name`, `past_company_name`, `groups`, `languages`, `region`, `city`, `headline`, `summary`, `industries`, `interests`, `skills`, `page_size` (1–100, default 10), `next_token` |

### Jobs (3)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_job_profile` | `GET /api/v2/job` | 2 | `url` |
| `enrich_job_search` | `GET /api/v2/company/job` | 2 per request | `search_id`, `job_type`, `experience_level`, `when`, `flexibility`, `geo_id`, `keyword` |
| `enrich_job_count` | `GET /api/v2/company/job/count` | 2 per request | **EXCLUDED from skills** — returned `{count: 0}` on active companies and HTTP 503 live; use `enrich_job_search` |

### School (2)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_school_profile` | `GET /api/v2/school` | 1 base (`use_cache="if-recent"` `+1`; `live_fetch="force"` `+9`) | `url`, `use_cache`, `live_fetch` |
| `enrich_student_list` | `GET /api/v2/school/students/` | 3 per student | **DEPRECATED — do not build new skills on this tool** |

### Meta (1)

| Tool | Endpoint | Credits | MCP params |
|---|---|---|---|
| `enrich_credit_balance` | `GET /api/v2/credit-balance` | 0 | none |

## MCP Behavior & Authoring Guardrails

- **Free tools:** `enrich_credit_balance`, `enrich_disposable_email`, `enrich_company_picture`, `enrich_person_picture`, and `enrich_company_id_lookup` cost **0 credits**. Always check the balance and filter disposable/free emails before paid batches, and quote the estimated credit cost before running a batch.
- **Deprecated:** `enrich_student_list` (and deprecated customer/follower endpoints) must **not** be used in new skills.
- **`enrich_person_search` returns URLs only in MCP.** It **does** expose `current_company_profile_url`, `current_company_name`, `past_company_profile_url`, and `past_company_name`; what it omits in MCP are `enrich_profiles` and company-attribute filters (`current_company_industry`, `current_company_country`, `current_company_employee_count_*`, `current_company_funding_*`, `current_company_domain_name`, etc.). Cap results and selectively call `enrich_person_profile`, or use `enrich_employee_list` with `enrich_profiles="enrich"` inside a known company.
- **Enrichment surcharges:** `enrich_profile="enrich"` adds `+1` credit on `enrich_company_lookup`, `enrich_person_lookup`, `enrich_role_lookup`, and `enrich_reverse_email`. `enrich_profiles="enrich"` adds `+1` credit per employee returned on `enrich_employee_list` and `enrich_employee_search`.
- **Employee-list surcharges stack:** on `enrich_employee_list`, `boolean_role_search` adds `+10`/call `+3`/employee, `sort_by` (anything but `none`) adds `+50`/call `+10`/employee, `country` adds `+3`/employee, `enrich_profiles="enrich"` adds `+1`/employee, `use_cache="if-recent"` adds `+1` (Growth+) or `+2` (other plans)/employee, and `resolve_numeric_id="true"` adds `+2`/call. Example: 3 employees with `boolean_role_search` + `sort_by` + `country` = `10 + 50 + 3*(3 + 3 + 10 + 3) = 117` credits (`120` with `enrich_profiles="enrich"`). Only use `sort_by` when recency ordering is essential.
- **Historical headcount:** `enrich_employee_count(at_date=..., use_cache="if-present")` costs `2` credits (Growth+) or `6` credits (other plans) per snapshot.
- **`enrich_employee_count` defaults:** ALWAYS pass `use_cache="if-present"` (1 credit; 2 Growth+ / 6 other plans with `at_date`) or `estimated_employee_count="include"` (3 credits with `if-recent`). Omitting both returns HTTP 400 on `if-recent` accounts (all new accounts), and the MCP server injects no default. Never mix `if-present` and `if-recent` inside one growth calculation. Pass `coy_name_match="exclude"` when counting a specific company URL.
- **`enrich_employee_list` name collisions:** `coy_name_match` defaults to `"include"`, which pulls in same-name companies and subsidiaries. ALWAYS pass `coy_name_match="exclude"` and post-filter each employee's `experiences[]` by exact `company_linkedin_profile_url` (and `ends_at == null` for current roles).
- **`enrich_employee_search` cost:** `10` per request `+ 6` per employee returned (`+1`/employee with `enrich_profiles="enrich"`; URL-only by default). Cap `page_size` and quote the cost first.
- **`enrich_role_lookup` is an optional fallback only:** it charges 3 credits even on null (the `+1` enrich surcharge is skipped on null) and missed major CEOs live. Prefer `enrich_employee_list(url=..., coy_name_match="exclude", boolean_role_search=...)`.
- **Single page per call:** `enrich_employee_list` and `enrich_job_search` return one page per call in MCP (the `after` and `pagination` cursors are not exposed). `enrich_employee_list` caps `page_size` at 10 when `enrich_profiles="enrich"`.
- **No domain filter in company search:** `enrich_company_search` does not expose `domain_name` in MCP — use `enrich_company_lookup` to resolve a known domain.
- **Work email is 202 async:** uncached `enrich_work_email` returns HTTP 202 and deducts 3 credits up front even without `callback_url` (refunded if not found; the result is delivered via webhook or dashboard logs). Report it as `pending (async)`, never as a miss, and offer `enrich_personal_email` / `enrich_personal_contact` only when the user opts in.
- **`enrich_reverse_phone` corroboration:** fictional numbers can return false-positive matches. Reject test `555` numbers, and require `enrich_person_profile(profile_url=..., use_cache="if-present")` plus independent corroboration (name, company, or location) before assigning `HIGH` confidence.
- **`enrich_disposable_email` rate limit:** roughly 2 calls per 30 seconds. Maintain a local free/disposable domain list and a per-domain cache, call the tool only for unknown domains, and fail open (treat as unknown, not disposable) on HTTP 429.
- **Sparse / unreliable fields & funding math:** read `extra.total_funding_amount` first — individual `funding_data[].money_raised` is often null. `acquisitions.acquired` is often `[]` and `acquired_by` is a scalar or null. VC `exit_data`/`extra` and person `extra`/`articles`/`accomplishments` are often empty — report `"not on file"`, never `0`. **NEVER quote a person `summary` verbatim** (lorem-ipsum/junk pollution observed live); summarize from `headline`, `experiences[]`, and `activities[]`. `enrich_job_profile` `apply_url`/`job_functions` are often empty or null, while `total_applicants` and `job_description` are rich. Retry `enrich_job_search` once on HTTP 503.
- **Date formats & balance lag:** profile, funding, and `updates[].posted_on` dates use `{day, month, year}`; `job.list_date` is ISO `"YYYY-MM-DD"`; `last_updated` is an ISO datetime. Year-only `ends_at` values appear as future `{day: 31, month: 12}` dates — clamp them to today and label `"approx (year-only)"`. `enrich_credit_balance` lags 5–30 seconds behind charges. Live `enrich_company_profile` billing may occasionally bundle below the documented additive ceiling; quote the ceiling.
- **X/Twitter & richest feeds:** `enrich_person_profile(twitter_profile_url="https://x.com/<handle>", use_cache="if-present")` resolves X URLs to full profiles for 1 credit. Person `activities[]` (38+ items), company `updates[]` (~100 dated items), and person `people_also_viewed[]` (50+ peers) are the richest live feeds.
- **Charge-on-null awareness:** `enrich_company_lookup`, `enrich_role_lookup`, `enrich_person_lookup` (unless `similarity_checks="skip"`), and `enrich_reverse_email` (unless `lookup_depth="superficial"`) charge on a 200 response even when no match is found.
- **All MCP parameters are strings:** all 25 tools in `@enrichlayer/mcp-server` type every parameter as `string` (including `page_size`, `employee_count_min`/`employee_count_max`, `funding_amount_min`/`funding_amount_max`, `founded_after_year`, `follower_count_min`/`follower_count_max`) — always pass quoted strings (`"5"`, `"11"`), never raw JSON integers.
- **`enrich_job_profile` output:** `job_description` is raw HTML — strip tags before parsing; `total_applicants` caps at `200`, so render it as `"200+"`.
- **`funding_data[].investor_list[]` hygiene:** strip invisible Unicode bidi control characters (e.g. U+200E/U+200F) from names, deduplicate firm aliases within the same round (e.g. `GV` / `Google Ventures`), and map `type` strictly: `organization` → `firm`, `person` → `angel`, `null` → `unknown`.
- Keep every skill original, concise, grounded in dated/verified responses, and tailored to Enrich Layer.
