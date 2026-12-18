---
name: disposable-signup-guard
description: Screen trial and signup emails for disposable and free-provider addresses at 0 credits with Enrich Layer, and gate paid enrichment to verified corporate domains only. Use when asked to "block disposable emails", "detect trial abuse", "filter fake signups", "triage consumer vs work emails", or "only enrich business emails".
---

# Disposable Signup Guard

Classify every signup email as disposable, free/consumer, or corporate for zero credits, and allow paid enrichment only for corporate addresses.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `emails` | Yes | — | One email or a list (CSV/column). |
| `policy` | No | `block_disposable` | `block_disposable`, `block_disposable_and_free`, or `flag_only`. |
| `paid_enrichment` | No | `none` | `none`, `company` (`enrich_company_lookup`), or `person` (`enrich_reverse_email`). Paid; opt-in only. |
| `extra_blocklist` | No | `[]` | Extra domains the user always wants blocked. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Step | Tool | Credits |
|---|---|---|
| Triage | `enrich_disposable_email` (`email`) → `is_disposable_email`, `is_free_email` | 0 |
| Balance (before paid gating) | `enrich_credit_balance` | 0 |
| Optional company | `enrich_company_lookup` (`company_domain`, `enrich_profile="enrich"`) | 3 per unique domain (2 + 1 for `enrich_profile="enrich"`), charged even on no match |
| Optional person | `enrich_reverse_email` (`email`, `lookup_depth="superficial"`, `enrich_profile="enrich"`) | 4 on match (3 + 1 for `enrich_profile="enrich"`); `superficial` avoids null charges |

- **Triage-only runs cost 0 credits**, regardless of list size.
- **Rate limit (live):** `enrich_disposable_email` allows only ~2 calls / 30s. Classify well-known free webmail (gmail.com, outlook.com, yahoo.com, …) and common disposable domains (mailinator.com, yopmail.com, …) locally first, cache each domain verdict for 24h, and only call the API for unknown domains.
- Paid enrichment runs **only** on `class="corporate"` rows; estimate = `unique_corporate_domains × 3` (enriched company lookup) or `corporate_emails × 4` (enriched reverse email). Call `enrich_credit_balance` first and confirm if > 20 credits.
- Never use `lookup_depth="deep"` here: unverified signups have a high null rate.
- `enrich_work_email` is not used; the signup email is already known.

## Workflow

1. **Normalize:** trim, lowercase; syntactic check. Invalid → `class="invalid"`, `decision="block"`.
2. **Local pre-checks (free, no API):** all domain lists match parent-domain suffixes (`sub.mailinator.com` matches `mailinator.com`, even while the API is rate limited). `extra_blocklist` domain → `class="blocked_custom"`. Plus-addressing (`name+tag@`) is recorded as `signal="plus_alias"` but not blocked on its own. Known free-webmail domain → `class="free"`; known disposable domain → `class="disposable"`; domain verdict cached within 24h → reuse it. None of these call the API.
3. **Triage** each remaining unknown domain with `enrich_disposable_email(email=...)` (cache the verdict per domain):
   - `is_disposable_email=true` → `class="disposable"`.
   - else `is_free_email=true` → `class="free"`.
   - else → `class="corporate"`.
4. **Decide** using `policy`:

   | Class | `block_disposable` | `block_disposable_and_free` | `flag_only` |
   |---|---|---|---|
   | disposable | block | block | flag |
   | free | allow | require_work_email | allow |
   | corporate | allow | allow | allow |
   | invalid / blocked_custom | block | block | flag |

5. **Abuse heuristics (free):** across the batch, count signups per corporate domain and per disposable domain in the last 24h; ≥ 5 disposable signups from the same domain → `signal="burst"`. Report these; do not infer anything not computed.
6. **Gate paid enrichment:** if `paid_enrichment≠none`, run `enrich_credit_balance`, estimate, confirm > 20 credits, then call the chosen tool on corporate rows only (dedupe domains for company lookups).
7. **Emit.** Never fabricate signals or fields; stamp every claim with its API date (triage date; `last_updated` for enrichment).

## Output Format

| Email | Class | Decision | Signals | Company (if enriched) | Checked |
|---|---|---|---|---|---|
| ted@mailinator.com | disposable | block | burst | — | 2026-12-15 |
| maria.l@yahoo.com | free | allow | — | — | 2026-12-15 |
| raj@copperlane.co | corporate | allow | — | Copperlane (11-50) | 2026-12-15 |

Summary: `{ "total": 120, "disposable": 14, "free": 41, "corporate": 63, "invalid": 2, "credits_spent": 0 }`

CSV columns: `email,domain,class,decision,signals,is_disposable_email,is_free_email,company_name,company_url,checked_at`

## Error Handling

| Condition | Action |
|---|---|
| Missing key | `ConfigurationError` thrown before any call — never fail-open. |
| 401 / 403 | Bad key or plan/credit issue — follow the fail-open setting (`class="unchecked"`) but always set `reason="auth_error"` (vs `"check_failed"` for 5xx) so monitoring alerts on a revoked key. On the paid company lookup, add `signal="enrichment_auth_error"` and skip enrichment. |
| 404 | Treat as no data; `class` stays from triage, enrichment fields null. |
| Repeat paid lookups | `/company/resolve` results (including charged misses) are cached per domain for 24h, so two signups from one domain cost 3 credits once. Every request aborts after 30 s. |
| 429 | `enrich_disposable_email` is limited to ~2 calls / 30s. Do not block the signup: **fail open** by default (`class="unchecked"`, `decision="allow"`, `reason="rate_limited_fail_open"`) so valid corporate leads never fail; re-check later. Fail closed only if the user chose it. For batch lists, pace calls (≤ 2 / 30s) after the local fast-path and domain cache. |
| 503 | Retry once; then `signal="unchecked"` and apply the fail-open/closed choice. |
| Empty/null match | For enrichment, leave company/person fields null; never guess from the domain name. |
| Pending `enrich_work_email` | Not used in this skill. |
