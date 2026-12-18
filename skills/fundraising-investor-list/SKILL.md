---
name: fundraising-investor-list
description: Builds a ranked investor target list by reverse-engineering who backed 3–15 comparable funded startups, then optionally maps current partners at the top firms. Use when asked to "find investors for my raise", "who invests in companies like ours", "build a VC target list", or "which funds backed our comparables".
---

# Fundraising Investor List

Find the investors most likely to fund you by reading the actual round-by-round `investor_list[]` of comparable startups — instead of relying on sparse VC portfolio or exit data — and rank them by how often, how recently, and at which stage they backed your comparables.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `comparables` | Yes | — | 3–15 comparable funded startups as company profile URLs or domains. |
| `target_stage` | No | — | `Pre-Seed`, `Seed`, `Series A`, or `Series B`; used for stage alignment. |
| `recency_years` | No | `3` | Only count rounds announced within this window. |
| `find_partners` | No | `false` | Opt-in partner discovery at the top-ranked firms. |
| `top_n_firms` | No | `5` | Firms to map partners for when `find_partners=true`. |
| `focus_investor` | No | — | Optional investor name (normalized with the same alias rules as Step 5) to spotlight its co-investors in the Co-Investor Pairing Matrix. |

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/v2/mcp`.

| Tool | Cost | Used for |
|---|---|---|
| `enrich_credit_balance` | 0 | Pre-flight (lags 5–30s behind charges). |
| `enrich_company_lookup` | 2 (charged on 200 even on null) | Resolve a domain or firm name to a profile URL. |
| `enrich_company_profile` | 3 with `funding_data` + `extra` + `use_cache="if-present"` | Funding rounds and investors per comparable. |
| `enrich_employee_list` | `10 + 7N` with `boolean_role_search` + `enrich_profiles="enrich"` (N = partners returned; 45 for 5) | Opt-in: current partners at a top firm. |
| `enrich_work_email` | 3 held up front, refunded if not found | Opt-in only; async (HTTP 202) → `pending (async)`. |

**Quote two numbers separately before spending:**
- **Startup scan:** comparables × 3 (+ 2 per domain that needs resolving). 10 comparables given as domains ≈ `10×2 + 10×3 = 50` credits.
- **Partner discovery (opt-in):** ≈ **45 credits per firm** (+2 if the firm URL must be resolved). Top 5 firms ≈ 225–235 credits.

## Workflow

1. **Pre-flight.** `enrich_credit_balance()`; quote the startup-scan cost and, separately, the optional partner-discovery cost. Wait for confirmation.
2. **Resolve comparables.** For domains: `enrich_company_lookup(company_domain=<domain>, enrich_profile="skip")` (2 cr, charged on null — dedupe first, never retry a null).
3. **Fetch funding.** `enrich_company_profile(url=<company url>, funding_data="include", extra="include", use_cache="if-present")` per comparable.
4. **Extract rounds.** For each `funding_data[]` round, keep `funding_type`, `announced_date` (`{day, month, year}`), `money_raised` (may be `null`), and `investor_list[]`. Drop rounds outside `recency_years`. Label rounds with an empty `investor_list[]` as `"investor list undisclosed"`. Company total raised = `extra.total_funding_amount` first; otherwise sum non-null `money_raised` and label `"partial (N undisclosed)"`. `extra.number_of_funding_rounds` can differ from `len(funding_data[])`; always count rounds strictly from the returned `funding_data[]` entries.
5. **Aggregate investors.** First clean every `investor_list[].name`: strip every Unicode format character (general category `Cf` — U+200E/U+200F bidi marks and U+FEFF have all been observed live), then map known aliases to one key (`Sequoia`/`Sequoia Capital`, `Accel`/`Accel Partners`, `GV`/`Google Ventures`, `CRV`/`Charles River Ventures`, `Tiger Global`/`Tiger Global Management`, `Bedrock`/`Bedrock Capital`, `Greenoaks`/`Greenoaks Capital Partners`, `GIC`/`GIC Private Limited`, `GGV Capital`/`Notable Capital`, `HPA`/`Hyde Park Angels`, `Rosecliff Ventures`/`Rosecliff Venture Partners`, `NatWest Bank`/`NatWest`). Drop a suffix (`Capital`, `Partners`, `Management`, `Ventures`, `Private Limited`, `LLC`, `LP`) **only** when the stripped base key collides with another name in the same round — never globally, so distinct firms such as `Bain Capital` and `Bain Capital Ventures` stay separate. Deduplicate investors within each single round, then **collapse duplicate rounds**: two rounds of the same company dated within 45 days of each other with an identical cleaned investor set are one round (keep the earlier record) — otherwise a double record inflates round and pair counts. Only then count. Then group by normalized investor name (and `linkedin_profile_url` when present). For each investor compute, strictly over the in-window rounds retained in Step 4 (dropped out-of-window rounds never count):
   - (a) number of distinct comparables backed in those retained rounds,
   - (b) count of those retained rounds,
   - (c) stage alignment: count of rounds matching `target_stage` (or adjacent stage).
   Rank by (a), then (b), then (c). Set Type strictly from `investor_list[].type`: `organization` → `firm`, `person` → `angel`, `null`/missing → `unknown`. Never guess VC vs. corporate vs. PE from the firm name.
   - **Co-Investor Pairing Matrix (0 extra credits).** Strictly from the cleaned, intra-round-deduped `funding_data[].investor_list[]` retained in Step 4, form every unordered pair of distinct normalized investors `(Investor A, Investor B)` that appear in the same round (when `focus_investor` is set, keep only pairs that include it). For each pair count (i) distinct comparables co-backed, (ii) co-invested rounds in-window, and (iii) the stages of those rounds. Sort by (i), then (ii). Rounds labelled `"investor list undisclosed"` contribute no pairs; never infer co-investment across different rounds. If `focus_investor` matches no retained investor, say so and show the unfiltered top pairs.
6. **Opt-in partner discovery** (only if `find_partners=true` and the user confirmed the per-firm cost). For the top `top_n_firms` `firm` rows (`type == "organization"`):
   - Resolve the firm URL if only a name is known: `enrich_company_lookup(company_name=<firm>, enrich_profile="skip")`.
   - `enrich_employee_list(url=<firm url>, coy_name_match="exclude", employment_status="current", boolean_role_search='Partner OR Principal OR "Managing Director" OR Investor', enrich_profiles="enrich", page_size="5")`.
   - Strictly post-filter: keep a person only if `experiences[]` has an entry whose normalized `company_linkedin_profile_url` equals the firm URL with `ends_at == null`. Clamp future year-only `ends_at` dates to today (`"approx (year-only)"`).
   - Ground any partner note in `headline`, `experiences[]`, and `activities[]` — never quote the person `summary`. Partner `activities[]` items have no date field (only `title`, `link`, `activity_status`): cite them as "undated" and never invent a date.
   - Optional per partner, on request: `enrich_work_email(profile_url=<partner url>)` → report `pending (async)`.
7. Never invent check sizes, theses, or portfolio companies that are not in the returned data.

## Output Format

```markdown
## Investor Target List — comparables: 10 — run 2026-12-16
Credits: quoted 50 (+225 partners), spent 48

| Rank | Investor | Type | Comparables backed | Recent rounds (3y) | Stages | Example rounds |
|---|---|---|---|---|---|---|
| 1 | Example Ventures | firm | 4 | 5 | Seed, Series A | Acme Series A (2026-03-12), Globex Seed (2025-09-01) |

### Co-Investor Pairing Matrix
| Investor A | Investor B | Comparables co-backed | Co-invested rounds (in-window) | Stages |
|---|---|---|---|---|
| Example Ventures | Sample Capital | 3 | 3 | Seed, Series A |

### Rounds with undisclosed investors
| Company | Round | Date | Note |
|---|---|---|---|
| Initech | Seed | 2025-06-01 | investor list undisclosed |

### Partners (opt-in)
| Firm | Partner | Title | Profile | Recent activity | Work email |
|---|---|---|---|---|---|
| Example Ventures | Jordan Example | Partner | https://www.linkedin.com/in/example-partner | Posted on seed SaaS metrics (undated) | pending (async) |
```

## Error Handling

| Case | Action |
|---|---|
| 401 | API key missing or invalid — stop and ask the user to reconnect the MCP server. |
| 403 | Out of credits or plan restriction — stop and show partial results with credits spent. |
| 404 / null lookup | Mark the comparable "not found" (lookup credits may still be charged); do not retry. |
| 429 | Back off and retry the same call (max 3 tries). |
| 503 | Retry once after a pause, then mark "temporarily unavailable". |
| Empty `funding_data[]` | List the comparable as "no funding on file"; do not count it toward investor rankings. |
| Empty `investor_list[]` on a round | Label `"investor list undisclosed"`; never guess investors. |
| Partner fails the company-URL post-filter | Drop it (same-name or former employee noise); report "no current partners found". |
| `enrich_work_email` HTTP 202 | Report `pending (async)`, never as a miss. |
