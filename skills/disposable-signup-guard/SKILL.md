---
name: disposable-signup-guard
description: Screen trial and signup emails for disposable and free-provider addresses with Enrich Layer (well-known domains classified locally for free, unknown domains checked with validate_email at 1 credit each, cached per domain), and gate paid enrichment to verified corporate domains only. Use when asked to "block disposable emails", "detect trial abuse", "filter fake signups", "triage consumer vs work emails", or "only enrich business emails".
---

# Disposable Signup Guard

Classify every signup email as disposable, free/consumer, corporate or invalid, and allow paid enrichment only for corporate addresses. Well-known domains are classified locally for 0 credits; each unknown domain costs 1 credit (`validate_email`) once, then the verdict is reused.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | One email or a list (CSV/column). |
| `policy` | No | `block_disposable` | `block_disposable`, `block_disposable_and_free`, or `flag_only`. |
| `check_each_address` | No | `false` | `false`: one `validate_email` per unknown domain. `true`: one per unknown-domain address, so every address gets its own deliverability verdict (`emailStatus`). |
| `paid_enrichment` | No | `none` | `none`, `company` (`get_company_profile`), or `person` (`get_person_profile(email=...)`). Paid; opt-in only. |
| `extra_blocklist` | No | `[]` | Extra domains the user always wants blocked. |
| `fail_mode` | No | `open` | `open` or `closed`: what to do when a check cannot run (429, 5xx, auth error). |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Local triage | none (built-in free/disposable domain lists, `extra_blocklist`, 24h domain cache) | 0 |
| Remote triage | `validate_email(email=...)` → `isDisposable`, `isConsumer`, `emailStatus`, `isDomainCatchall`, `company` | 1 per call |
| Domain → company URL | `search_company_logos(q=<domain>)` → keep the match whose `domain.resolved` equals the domain; `linkedinUrl` | 0 |
| Optional company | `get_company_profile(url=<linkedinUrl>)` | 1 per unique domain (stored copy); +9 worst case if fetched live |
| Optional person | `get_person_profile(email=<address>)` | 1 per match (stored copy), 0 on 404; +9 worst case if fetched live |

- **Local-only runs cost 0 credits.** Every unknown domain costs 1 credit once; repeat signups from a cached domain cost 0.
- Triage estimate = `unique unknown domains × 1` (or `unknown-domain addresses × 1` with `check_each_address=true`).
- `validate_email` already returns a `company` summary (`name`, `industry`, `size`, `hq`) for a known company domain. Use it in the output at no extra cost; call `get_company_profile` only when the user wants the full profile.
- Paid enrichment runs **only** on `class="corporate"` rows. Company estimate = `unique corporate domains × 1`; person estimate = `corporate emails × 1`. Worst case adds +9 per profile that must be fetched live. Do not ask for optional sections (`funding`, `extra`, contact sections) unless the user asks for those fields.
- There is no credit-balance tool. Quote the estimate (triage + enrichment, stored price and live worst case) and wait for confirmation before more than five paid calls or above 20 credits. Report the actual total from the summed `creditCost`.
- `find_work_emails` is not used; the signup email is already known.

## Workflow

1. **Normalize:** trim, lowercase; syntactic check. Invalid → `class="invalid"`, `decision="block"`.
2. **Local pre-checks (free, no API):** all domain lists match parent-domain suffixes (`sub.mailinator.com` matches `mailinator.com`). `extra_blocklist` domain → `class="blocked_custom"`. Plus-addressing (`name+tag@`) is recorded as `signal="plus_alias"` but not blocked on its own. Known free-webmail domain (gmail.com, outlook.com, yahoo.com, …) → `class="free"`; known disposable domain (mailinator.com, yopmail.com, …) → `class="disposable"`; domain verdict cached within 24h → reuse it. None of these call the API.
3. **Estimate and confirm** the remote triage: count unique unknown domains (or addresses with `check_each_address=true`), quote the credits, wait for confirmation above 20 credits or five calls.
4. **Triage** each remaining unknown domain with `validate_email(email=<first address seen for that domain>)` and cache the domain verdict:
   - `isDisposable=true` → `class="disposable"`.
   - else `isConsumer=true` → `class="free"`.
   - else → `class="corporate"`.
   - `emailStatus` `invalid` or `malformed` → `class="invalid"` for that address only; `catchall` or `isDomainCatchall=true` → `signal="catchall"`. A domain-level verdict reused for another address does not carry that address's deliverability; leave `email_status` empty for it.
   - `isDisposable`/`isConsumer` missing → `class="unchecked"`, `reason="no_verdict"`; never guess.
5. **Decide** using `policy`:

   | Class | `block_disposable` | `block_disposable_and_free` | `flag_only` |
   |---|---|---|---|
   | disposable | block | block | flag |
   | free | allow | require_work_email | allow |
   | corporate | allow | allow | allow |
   | invalid / blocked_custom | block | block | flag |
   | unchecked | `fail_mode` (open → allow, closed → block) | same | flag |

6. **Abuse heuristics (free):** across the batch, count signups per corporate domain and per disposable domain in the last 24h; ≥ 5 disposable signups from the same domain → `signal="burst"`. Report these; do not infer anything not computed.
7. **Gate paid enrichment:** if `paid_enrichment≠none`, estimate (stored price, plus the +9 live worst case), confirm, then on corporate rows only:
   - `company`: dedupe domains; `search_company_logos(q=<domain>)` (free), keep the match whose `domain.resolved` equals the domain (if none or several, leave company fields empty and say so); then `get_company_profile(url=<linkedinUrl>)`.
   - `person`: `get_person_profile(email=<address>)`; a 404 is free and means no profile on file.
8. **Emit.** Never fabricate signals or fields; stamp every claim with its date (`validatedAt` for triage, `meta.updatedAt` for profiles). Report credits spent as the summed `creditCost` next to the estimate.

## Output Format

| Email | Class | Decision | Signals | Company | Checked |
|---|---|---|---|---|---|
| ted@mailinator.com | disposable | block | burst | — | local list |
| maria.l@yahoo.com | free | allow | — | — | local list |
| raj@acme.example | corporate | allow | — | Acme (11-50) | 2026-12-15 |

Summary: `{ "total": 120, "disposable": 14, "free": 41, "corporate": 63, "invalid": 2, "unchecked": 0, "validate_calls": 38, "credits_estimated": 38, "credits_spent": 38 }`

CSV columns: `email,domain,class,decision,signals,source,email_status,is_disposable,is_consumer,company_name,company_size,company_url,checked_at`

- `source`: `local_list`, `cache`, or `validate_email`.
- `company_name` / `company_size`: from `validate_email` `company.name` / `company.size`, or from `get_company_profile` `name` / `companySize.range` when enriched. Empty means not on file.

## Error Handling

| Condition | Action |
|---|---|
| 400 | Bad parameter (e.g. malformed address). Mark the row `class="invalid"`, `reason="bad_request"`; do not retry. Not charged. |
| 401 | Not connected or bad credentials. Apply `fail_mode` (`class="unchecked"`) but always set `reason="auth_error"` (vs `"check_failed"` for 5xx) so monitoring alerts on a revoked connection. |
| 403 | Out of credits or no access. Stop paid calls, report what finished and the credits spent; remaining unknown domains → `class="unchecked"`, `reason="no_credits"`, then apply `fail_mode`. |
| 404 | Free. On `get_person_profile` / company lookups: no profile on file; `class` stays from triage, enrichment fields empty. |
| 409 | Stored profile older than `maxAgeSeconds` and a fresh copy could not be fetched. Retry later, or repeat with `maxAgeSeconds` at least `cachedProfileAgeSeconds` and label the data with its age. Not charged. |
| 429 | Do not block the signup: **fail open** by default (`class="unchecked"`, `decision="allow"`, `reason="rate_limited_fail_open"`) so valid corporate leads never fail; re-check later. Fail closed only if the user chose it. For batch lists, back off and pace calls after the local fast-path and domain cache. |
| 5xx | Retry once; then `class="unchecked"`, `reason="check_failed"`, and apply `fail_mode`. Not charged. |
| Repeat lookups | Domain verdicts and company profiles are cached per domain for 24h, so two signups from one domain cost 1 credit once. |
| Empty/null match | Missing fields mean "not on file". Leave company/person fields empty; never guess a company from the domain name. |
