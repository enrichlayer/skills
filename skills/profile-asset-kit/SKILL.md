---
name: profile-asset-kit
description: Collect company logos, executive avatars, and vanity profile URLs from numeric company IDs at 0 credits with Enrich Layer. Use when asked to "get logos for these companies", "add headshots to the org chart", "convert company IDs to profile URLs", or "build a market map with logos".
---

# Profile Asset Kit

Gather brand logos, person avatars, and resolved company vanity URLs for CRM cards, org charts, and market maps — entirely with 0-credit tools.

## Inputs

| Input | Required | Default | Notes |
|---|---|---|---|
| `company_urls` | No | — | Company profile URLs for logos. |
| `person_urls` | No | — | Person profile URLs for avatars. |
| `company_ids` | No | — | Numeric company IDs to resolve to vanity URLs (and then logos). |
| `output` | No | `table` | `table`, `json`, or `csv`. |

At least one list is required.

## Tools & Credit Budget

All calls go to `https://mcp.enrichlayer.com/mcp`.

| Purpose | Tool | Params | Credits |
|---|---|---|---|
| Company logo | `enrich_company_picture` | `company_profile_url` | 0 |
| Person avatar | `enrich_person_picture` | `person_profile_url` | 0 |
| ID → vanity URL | `enrich_company_id_lookup` | `id` | 0 |

- **Total cost: 0 credits.** No balance pre-flight or confirmation is needed while the run stays on these three tools.
- If the user asks for anything beyond assets (names, titles, sizes), that requires paid tools (e.g. `enrich_company_profile` 1, `enrich_person_profile` 1): call `enrich_credit_balance` first, quote the cost, and confirm above 20 credits before switching.
- Names → URLs is **not** free: `enrich_company_lookup` costs 2 and charges on null. Offer it only on request.
- No work email, search, or employee-list tools are used.

## Workflow

1. **Validate inputs:** company/person URLs must be profile URLs; IDs must be digits only. Invalid → `status="invalid_input"`.
2. **Resolve IDs:** for each `company_ids` entry, `enrich_company_id_lookup(id=<id>)` → `vanity_id`. Build `https://www.linkedin.com/company/<vanity_id>` and add it to the logo list.
3. **Logos:** for each unique company URL, `enrich_company_picture(company_profile_url=<url>)` → `tmp_profile_pic_url`.
4. **Avatars:** for each unique person URL, `enrich_person_picture(person_profile_url=<url>)` → `tmp_profile_pic_url`.
5. **Persist guidance:** every returned image URL is temporary. Instruct the integrator to download and re-host images within the same session, keyed by profile URL, and to store `fetched_at`.
6. **Fallbacks:** missing image → `status="no_image"`; render initials (company/person name if the user supplied it) or a neutral placeholder. Never substitute an image from another source.
7. **Throttle:** free tools are still rate limited; process sequentially with small pauses for lists over 50.
8. Never fabricate signals or fields; stamp every asset with its fetch date.

## Output Format

| Type | Input | Resolved URL | Image | Status | Fetched |
|---|---|---|---|---|---|
| company_id | 2948331 | https://www.linkedin.com/company/tidewater-energy | ✓ | ok | 2026-12-15 |
| company | https://www.linkedin.com/company/quillstack | — | ✓ | ok | 2026-12-15 |
| person | https://www.linkedin.com/in/... | — | — | no_image | 2026-12-15 |

```json
[
  {
    "type": "company_id",
    "input": "2948331",
    "vanity_id": "tidewater-energy",
    "profile_url": "https://www.linkedin.com/company/tidewater-energy",
    "image_url": "https://...",
    "image_is_temporary": true,
    "status": "ok",
    "fetched_at": "2026-12-15"
  }
]
```

CSV columns: `type,input,vanity_id,profile_url,image_url,status,fetched_at`. Summary always reports `credits_spent: 0`.

## Error Handling

| Condition | Action |
|---|---|
| 401 | Invalid key — stop and ask the user to verify the Enrich Layer key. |
| 403 | Access issue — report; these tools are free so credits are not the cause unless the account is restricted. |
| 404 | Unknown ID or profile — `status="not_found"`; continue. |
| 429 | Back off 1s/2s/4s, then continue the list. |
| 503 | Retry once after 5s; else `status="error"`. |
| Empty/null match | `no_image` or `not_found`; never guess a vanity URL from a company name. |
| Pending `enrich_work_email` | Not used in this skill. |
