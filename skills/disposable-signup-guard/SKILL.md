---
name: disposable-signup-guard
description: Screen trial and signup emails for disposable and free-provider addresses with Enrich Layer (well-known domains classified locally for free, unknown domains checked with enrichlayer_contact_validate at 1 credit each, cached per domain), and gate paid enrichment to verified corporate domains only. Use when asked to "block disposable emails", "detect trial abuse", "filter fake signups", "triage consumer vs work emails", or "only enrich business emails".
---

# Disposable Signup Guard

Classify every signup email as disposable, free/consumer, corporate or invalid, and allow paid enrichment only for corporate addresses. Well-known domains are classified locally for 0 credits; each unknown domain costs 1 credit (`enrichlayer_contact_validate`) once, then the verdict is reused.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | One email or a list (CSV/column). |
| `policy` | No | `block_disposable` | `block_disposable`, `block_disposable_and_free`, or `flag_only`. |
| `check_each_address` | No | `false` | `false`: one `enrichlayer_contact_validate` per unknown domain. `true`: one per unknown-domain address, so every address gets its own deliverability verdict (`emailStatus`). |
| `paid_enrichment` | No | `none` | `none`, `company` (`enrichlayer_company_enrich`), or `person` (`enrichlayer_people_profile_enrich(email=...)`). Paid; opt-in only. |
| `block_undeliverable` | No | `false` | `true`: also hard-block addresses with a fresh `emailStatus=invalid`. Off by default, because no policy name promises a deliverability block. |
| `extra_blocklist` | No | `[]` | Extra domains the user always wants blocked. |
| `fail_mode` | No | `open` | `open` or `closed`: what to do when a check cannot run (429, 5xx, auth error). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Local triage | none (the domain lists in Workflow step 2, `extra_blocklist`, 24h domain cache) | 0 |
| Remote triage | `enrichlayer_contact_validate(email=...)` → `isDisposable`, `isConsumer`, `emailStatus`, `isDomainCatchall`, `validatedAt`, maybe `company` | 1 per call |
| Domain → company URL | `enrichlayer_company_logo_search(q=<domain>)` → keep the match whose `domain.resolved` equals the domain; `linkedinUrl` | 0 |
| Optional company | `enrichlayer_company_enrich(url=<linkedinUrl>)` | 1 per unique domain (stored copy); +9 worst case if fetched live |
| Optional person | `enrichlayer_people_profile_enrich(email=<address>)` | 1 per match (stored copy), 0 on 404; +9 worst case if fetched live |

- **Local-only runs cost 0 credits.** Every unknown domain costs 1 credit once; repeat signups from a cached domain cost 0.
- Triage estimate = `unique unknown domains × 1` (or `unknown-domain addresses × 1` with `check_each_address=true`).
- `enrichlayer_contact_validate` may return a `company` summary (`name`, `industry`, `size`, `hq`); it is often absent, including for well-known domains and non-valid addresses. Use it when present at no extra cost. If absent, follow the Company convention in Output Format; do not call `enrichlayer_company_logo_search` or `enrichlayer_company_enrich` unless `paid_enrichment=company`.
- Paid enrichment runs **only** on `class="corporate"` rows without `signal="undeliverable"`. Company estimate = `unique corporate domains × 1`; person estimate = `corporate emails × 1`. Worst case adds +9 per profile that must be fetched live. Do not ask for optional sections (`funding`, `extra`, contact sections) unless the user asks for those fields.
- `enrichlayer_credits_check` reads the remaining balance for free. Quote the estimate (triage + enrichment, stored price and live worst case) and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.
- `enrichlayer_work_contact_find` is not used; the signup email is already known.

## Workflow

1. **Normalize:** trim, lowercase; syntactic check. Invalid → `class="invalid"`, `decision="block"`.
2. **Local pre-checks (free, no API):** all domain lists match parent-domain suffixes (`sub.mailinator.com` matches `mailinator.com`). `extra_blocklist` domain → `class="blocked_custom"`. Plus-addressing (`name+tag@`) is recorded as `signal="plus_alias"` but not blocked on its own. Domain verdict cached within 24h → reuse it. None of these call the API. Match only these lists (same as `snippets/signup-guard.ts`); any other domain, however familiar, goes to step 4:
   - Free → `class="free"`: gmail.com, googlemail.com, outlook.com, hotmail.com, live.com, msn.com, yahoo.com, icloud.com, me.com, aol.com, proton.me, protonmail.com, gmx.com, gmx.de, mail.com, yandex.com, zoho.com, fastmail.com.
   - Disposable → `class="disposable"`: mailinator.com, guerrillamail.com, 10minutemail.com, temp-mail.org, tempmail.com, yopmail.com, trashmail.com, sharklasers.com, getnada.com, dispostable.com, throwawaymail.com, maildrop.cc.
3. **Estimate and confirm** the remote triage: count unique unknown domains (or addresses with `check_each_address=true`), quote the credits, wait for confirmation above 20 credits or five calls.
4. **Triage** each remaining unknown domain with `enrichlayer_contact_validate(email=<first address seen for that domain>)` and cache the domain verdict:
   - `isDisposable=true` → `class="disposable"`.
   - else `isConsumer=true` → `class="free"`.
   - else → `class="corporate"`.
   - Record deliverability separately from the domain class: `email_status=<emailStatus>` for the checked address. `invalid` → keep the domain class, add `signal="undeliverable"` (e.g. `class="corporate"`, `email_status="invalid"`, `signal="undeliverable"`). `malformed` → `class="invalid"` (reserved for syntax failures and 400s). `catchall` or `isDomainCatchall=true` → `signal="catchall"`. A domain-level verdict reused for another address does not carry that address's deliverability; leave `email_status` empty for it.
   - `isDisposable`/`isConsumer` missing → `class="unchecked"`, `reason="no_verdict"`; never guess.
   - Freshness: `enrichlayer_contact_validate` has no freshness parameter and cannot be forced to re-check; never mention `maxAgeSeconds` or the +9 live fetch for it. If `validatedAt` is more than 30 days before today, add `signal="stale_verdict"` and show the date; say a fresher verdict is unavailable.
5. **Decide** using `policy`:

   | Class | `block_disposable` | `block_disposable_and_free` | `flag_only` |
   |---|---|---|---|
   | disposable | block | block | flag |
   | free | allow | require_work_email | allow |
   | corporate | allow | allow | allow |
   | corporate + undeliverable | allow (review); block only if `block_undeliverable=true` | same | flag |
   | invalid / blocked_custom | block | block | flag |
   | unchecked | `fail_mode` (open → allow, closed → block) | same | flag |

   Other classes with `undeliverable` follow their class row. With `block_undeliverable=true`, an undeliverable row with `stale_verdict` follows `fail_mode` (open → allow (review)) instead of a hard block; say so in its Reason. Every undeliverable block's Reason must read "mailbox undeliverable (deliverability, not disposability); override with block_undeliverable=false".

6. **Abuse heuristics (free):** across the batch, count signups per corporate domain and per disposable domain in the last 24h; ≥ 5 disposable signups from the same domain → `signal="burst"`. Report these; do not infer anything not computed.
7. **Gate paid enrichment:** if `paid_enrichment≠none`, estimate (stored price, plus the +9 live worst case), confirm, then on corporate rows only (skip undeliverable rows):
   - `company`: dedupe domains; `enrichlayer_company_logo_search(q=<domain>)` (free), keep the match whose `domain.resolved` equals the domain (if none or several, leave company fields empty and say so); then `enrichlayer_company_enrich(url=<linkedinUrl>)`.
   - `person`: `enrichlayer_people_profile_enrich(email=<address>)`; a 404 is free and means no profile on file.
8. **Emit.** Never fabricate signals or fields; stamp every claim with its date (`validatedAt` for triage, `meta.updatedAt` for profiles). Report credits spent as the summed `creditCost` next to the estimate.

## Output Format

Start with a one-line headline of decisions, e.g. `1 blocked, 2 allowed, 1 allowed pending review`.

| Email | Class | Email status | Decision | Reason | Signals | Company | Checked |
|---|---|---|---|---|---|---|---|
| ted@mailinator.com | disposable | — | block | disposable domain | burst | — | local list |
| maria.l@yahoo.com | free | — | allow | — | — | — | local list |
| raj@acme.example | corporate | valid | allow | — | — | Acme (11-50) | 2026-12-15 |
| sam@beta.example | corporate | invalid | allow (review) | mailbox undeliverable; deliverability not blocked by this policy | undeliverable, stale_verdict | — | 2026-08-09 (130d old) |

- Reason: why any row is not a plain `allow` (block, review, require_work_email, flag). Put it only here, not in the Decision cell.
- Company: `—` when absent. Add one note under the table: "`enrichlayer_contact_validate` returned no company summary for N rows."
- Checked: `validatedAt` as a date, with the age appended when older than 30 days (e.g. `2026-08-09 (130d old)`), or `local list` / `cache`. If any `local list` rows exist, add a note under the table: "Local-list rows were classified by domain only; their deliverability was not checked."

Summary: `{ "total": 120, "blocked": 16, "allowed": 101, "review": 3, "disposable": 14, "free": 41, "corporate": 63, "undeliverable": 3, "invalid": 2, "unchecked": 0, "validate_calls": 38, "credits_estimated": 38, "credits_spent": 38 }` (`blocked`/`allowed`/`review` count decisions; `require_work_email` and `flag` count as `review`. `undeliverable` counts rows by signal; they are also counted in their class.)

CSV columns: `email,domain,class,decision,reason,signals,source,email_status,is_disposable,is_consumer,company_name,company_size,company_url,checked_at`

- `source`: `local_list`, `cache`, or `enrichlayer_contact_validate`.
- `company_name` / `company_size`: from `enrichlayer_contact_validate` `company.name` / `company.size`, or from `enrichlayer_company_enrich` `name` / `companySize.range` when enriched. Empty means not on file.

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed address). Mark the row `class="invalid"`, `reason="bad_request"`; do not retry. Not charged. |
| 401 | Not connected or bad credentials. Apply `fail_mode` (`class="unchecked"`) but always set `reason="auth_error"` (vs `"check_failed"` for 5xx) so monitoring alerts on a revoked connection. |
| 403 | Out of credits or no access. Stop paid calls, report what finished and the credits spent; remaining unknown domains → `class="unchecked"`, `reason="no_credits"`, then apply `fail_mode`. |
| 404 | Free. On `enrichlayer_people_profile_enrich` / company lookups: no profile on file; `class` stays from triage, enrichment fields empty. |
| 409 | Stored profile older than `maxAgeSeconds` and a fresh copy could not be fetched. Retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Do not block the signup: **fail open** by default (`class="unchecked"`, `decision="allow"`, `reason="rate_limited_fail_open"`) so valid corporate leads never fail; re-check later. Fail closed only if the user chose it. For batch lists, back off and pace calls after the local fast-path and domain cache. |
| 5xx | Retry once; then `class="unchecked"`, `reason="check_failed"`, and apply `fail_mode`. Not charged. |
| Repeat lookups | Domain verdicts and company profiles are cached per domain for 24h, so two signups from one domain cost 1 credit once. |
| Empty/null match | Missing fields mean "not on file". Leave company/person fields empty; never guess a company from the domain name. |
