<img src="./assets/logo.png" alt="Enrich Layer" width="48" />

# Enrich Layer Skills

![Skills: 59](https://img.shields.io/badge/skills-59-19F9D8) ![MCP: mcp.enrichlayer.com](https://img.shields.io/badge/MCP-mcp.enrichlayer.com-19F9D8)

**59 skills** for sales, recruiting, venture diligence, RevOps, and inbound engineering. All 24 API endpoints, the 6 TypeScript snippets, and end-to-end MCP workflows were live-tested against `@enrichlayer/mcp-server` and the live API, and all 59 skills pass automated validation and evals. Every skill runs on Enrich Layer's hosted MCP server (`https://mcp.enrichlayer.com/v2/mcp`) with credit-aware, dated, verifiable output.

[Documentation](https://enrichlayer.com/docs) · [OpenAPI Spec](https://enrichlayer.com/docs/api/v2/openapi.json) · [MCP Setup](https://enrichlayer.com/mcp) · [Get Free Credits](https://enrichlayer.com/auth/register)

> **This is the `v2` branch.** These skills use the v2 MCP tools at `https://mcp.enrichlayer.com/v2/mcp`. The current skills are on [`main`](https://github.com/enrichlayer/skills), which uses the v3 server at `https://mcp.enrichlayer.com/mcp`. Use this branch only if you need v2 tools that v3 does not have yet: person, employee, job or filtered company search, school profiles, reverse phone or credit balance.

---

## Start Here — Free & Flagship Workflows

| Skill | Why start here | Credits |
|---|---|---|
| [Disposable Signup Guard](./skills/disposable-signup-guard/) | Screen signup emails for disposable and free providers. | **0 credits** |
| [Credit Budget Planner](./skills/credit-budget-planner/) | Price any workflow before you run it. | **0 credits** |
| [Deal War Room](./skills/deal-war-room/) | A self-contained multi-tab HTML workspace for one deal. | Quoted first |
| [Social-to-B2B Enrichment](./skills/social-to-b2b-enrichment/) | Turn X/Twitter handles into B2B profiles and employer funding. | ~1 per handle + 3 per employer |
| [Executive Activity Monitor](./skills/executive-activity-monitor/) | Net-new posts from buyers and accounts, with link-verified hooks. | 2 per target |
| [Lookalike Buyers](./skills/lookalike-buyers/) | Clone your best buyer via the people-also-viewed graph. | ~1 per seed + 1 per finalist |
| [Onboarding Autofill](./skills/onboarding-autofill/) | Pre-fill signup forms from a single work email. | Quoted first |

---

## Copy-Paste Starter Prompts

New to Enrich Layer? [Register](https://enrichlayer.com/auth/register) for free starter credits (100, or 200 with a verified work email) and connect `https://mcp.enrichlayer.com/v2/mcp`.
Then paste any prompt below directly into Claude, Codex, Cursor, or Pi — each skill quotes its credit cost before spending.

**Prospect Search** (≈ 70 credits for 10 people with 10 unique employers; fewer when employers repeat):

```text
Use prospect-search to find 10 Heads of Finance in city "San Francisco" (quote the multi-word city; relax to region California if it returns 0) at B2B software companies. After the search, verify each person's current role and score their employer against my ICP, then rank them. Quote the credit cost first, skip work emails, and stop at 70 credits.
```

**Role Holder Finder** (~20–30 credits typical, 59 worst case for one company):

```text
Use role-holder-finder: who is the VP of Engineering at linear.app? Quote the credit cost before running (typical 20–30, worst case 59) and don't look up emails.
```

**Contact Job Changes** (~1–2 credits per contact with a profile URL, 3 per name-only lookup, plus 1–2 per new employer):

```text
Use contact-job-changes on these contacts: [Contact Name] ([Title], [company domain], [LinkedIn profile URL]) — replace the bracketed placeholders with your own CRM rows. Tell me who is still in role, promoted, or moved, and quote credits first.
```

**Social-to-B2B Enrichment** (~1 credit per handle + up to 3 per unique employer; 10 handles across 7 employers ≈ 31):

```text
Use social-to-b2b-enrichment on these X handles: @patrickc, @eladgil, @paulg. Resolve each to a B2B profile, show current role and employer funding, and quote the credit cost first.
```

---

## Skills Catalog (59)

### 1. Sales, Prospecting & Outbound (15)

| Skill | What it does |
|---|---|
| [GTM Context Setup](./skills/gtm-context-setup/) | Builds a reusable go-to-market context file (persona, voice, positioning, competitors, ICP filters) for every other skill. |
| [ICP Account List](./skills/icp-account-list/) | Turns structured ICP criteria into a ranked target account list, with an opt-in contacts-and-drafts step. ~11 credits per account (Growth+) / 15 (other plans). |
| [Prospect Search](./skills/prospect-search/) | Finds B2B prospects person-first by title, location, and keywords, relaxing empty filters transparently. |
| [Lookalike Accounts](./skills/lookalike-accounts/) | Finds and ranks lookalikes of 3–5 seed customer domains. |
| [Lookalike Buyers](./skills/lookalike-buyers/) | Expands 1–3 seed buyers into verified lookalike decision-makers via the people-also-viewed graph. |
| [Account Prioritizer](./skills/account-prioritizer/) | Tiers an existing territory or CSV of domains into A / B / C. |
| [Account Pulse](./skills/account-pulse/) | Checks up to 25 accounts for dated 30-day buying triggers; buyer lookup runs only on triggered accounts. ~4–6 credits per account. |
| [Executive Activity Monitor](./skills/executive-activity-monitor/) | Watches buyers, champions, and accounts for net-new posts and writes link-verified hooks. |
| [Signal Led Outreach](./skills/signal-led-outreach/) | Drafts a short cold email grounded in one verifiable, dated signal. |
| [Hiring Intent](./skills/hiring-intent/) | Finds accounts building the team that buys your product, then names the hiring leader. |
| [Tech Adoption Signals](./skills/tech-adoption-signals/) | Collects evidence-tiered proxies that a company uses a given technology. |
| [Competitive Displacement Targets](./skills/competitive-displacement-targets/) | Spots vendor-switch windows from new leaders, hiring, and funding signals. |
| [Partner Ecosystem Finder](./skills/partner-ecosystem-finder/) | Finds agencies, consultancies, integrators, and tech partners actively hiring around an ecosystem keyword. |
| [Geo Expansion Radar](./skills/geo-expansion-radar/) | Spots companies expanding into a new country or metro from local job postings and hires. |
| [Conference Attendee Prep](./skills/conference-attendee-prep/) | Triages an event or webinar attendee list into Must-Meet / Worth-a-Chat / Skip with grounded openers. |

### 2. Account Intelligence, Post-Sale & Warm Paths (8)

| Skill | What it does |
|---|---|
| [Account Dossier](./skills/account-dossier/) | Dated single-account brief: firmographics, funding, headcount, and opt-in leadership. ~11 credits (Growth+) / 15 (other plans) by default. |
| [Call Prep Brief](./skills/call-prep-brief/) | One-screen brief for an upcoming sales, recruiting, or investor conversation. |
| [Buying Org Chart](./skills/buying-org-chart/) | Inferred buying-committee org chart for one department at a target company. |
| [Warm Intro Paths](./skills/warm-intro-paths/) | Ranks warm introduction routes from your team to leaders at a target account, plus leadership shared-history and feeder-company influence mapping. ~82 credits base. |
| [Deal War Room](./skills/deal-war-room/) | Builds a self-contained multi-tab HTML deal workspace. |
| [Renewal Churn Radar](./skills/renewal-churn-radar/) | Audits customer accounts before renewal for churn risk and expansion triggers: champion and sponsor status, headcount shifts, and new-department signals. ~11 credits per account (Growth+) / 15 (other plans). |
| [Customer Base Profile](./skills/customer-base-profile/) | Turns your customer emails into a one-file report on who your customers are: company industry, size, country and growth, plus location, seniority and job function. ~3 credits per company, 4 per person matched. |
| [Best Customer Segments](./skills/best-customer-segments/) | Joins a customer export with revenue or churn to company data and reports which segments pay the most and stay, with an ideal customer profile. ~3 credits per account. |

### 3. Competitive, Venture & PE Diligence (10)

| Skill | What it does |
|---|---|
| [Competitor Benchmark](./skills/competitor-benchmark/) | Benchmarks you against 3–5 competitors on funding, headcount, and hiring; senior-hire lists are opt-in. ~12 credits per company (Growth+) / 20 (other plans) by default. |
| [Portfolio Pulse](./skills/portfolio-pulse/) | Monitors portfolio companies for headcount and hiring changes, with opt-in leadership moves. ~8 credits per company per run (Growth+) / 12 (other plans). |
| [Breakout Startups](./skills/breakout-startups/) | Ranks young startups in a sector or city by verified headcount growth. ~105 credits (Growth+) / ~165 (other plans) for a 15-company cohort. |
| [Sector Landscape](./skills/sector-landscape/) | Maps a sector into sub-categories populated with real companies and logos. |
| [Fundraising Investor List](./skills/fundraising-investor-list/) | Ranks investors by who backed your comparable startups, with a 0-credit Co-Investor Pairing Matrix and optional partner mapping. |
| [Funding Rounds Feed](./skills/funding-rounds-feed/) | Dated round-by-round feed for a market or watchlist, with stage, round-size and investor filters and a most-active-investors rollup. ~5 credits per company (market) / 2 (watchlist). |
| [Next Round Radar](./skills/next-round-radar/) | Surfaces startups 12–24 months past their last round, verifies round history, and scores runway pressure. |
| [IC Memo Builder](./skills/ic-memo-builder/) | Builds a structured single-company Investment Committee brief from verified rounds, syndicate, headcount, and founder/team diligence labeled `verified` or `not on file`. ~70 credits (Growth+) / 78 (other plans). |
| [PE Add-On Sourcing](./skills/pe-addon-sourcing/) | Sources mature, privately held, bootstrapped or low-funding companies as add-on or buyout targets. Up to ~188 credits (Growth+) / 208 (other plans) for 10 companies. |
| [Competitor Messaging Radar](./skills/competitor-messaging-radar/) | Compares what 2–6 competitors say publicly with what they are hiring for. |

### 4. Recruiting & Talent Intelligence (12)

| Skill | What it does |
|---|---|
| [Talent Shortlist](./skills/talent-shortlist/) | Turns a job brief into a ranked, proof-of-work candidate shortlist, with exact school-alumni filters and an Advisory / Fractional preset. ~40 credits for 10 candidates. |
| [Exec Slate](./skills/exec-slate/) | Ranked executive slate with verified prior operating scale. |
| [Backchannel References](./skills/backchannel-references/) | Finds former colleagues who overlapped with a candidate. |
| [Talent Flow Report](./skills/talent-flow-report/) | Shows where a company's recent hires came from and where leavers went. |
| [Talent Pool Map](./skills/talent-pool-map/) | Maps employer concentration, seniority, and tenure for a role in a region. |
| [Tenure Sourcing](./skills/tenure-sourcing/) | Sources likely-to-move candidates from a target company's function. |
| [Org Health Check](./skills/org-health-check/) | Organizational health scorecard: headcount curve, hiring, and opt-in leadership churn. ~13 credits (Growth+) / 25 (other plans) by default. |
| [Stealth Founder Radar](./skills/stealth-founder-radar/) | Detects people from feeder companies who recently went stealth or founder. |
| [Hiring Demand Map](./skills/hiring-demand-map/) | Maps live hiring demand for a role keyword across a region or cohort. |
| [Job Posting Benchmark](./skills/job-posting-benchmark/) | Benchmarks a role's open postings, applicant counts, and JD requirements across 3–6 peers. |
| [Boomerang Hire Finder](./skills/boomerang-hire-finder/) | Finds alumni who left 6–36 months ago, grew into bigger roles, and may be ready to return. |
| [Ghost Job Detector](./skills/ghost-job-detector/) | Audits whether a company's open postings reflect real team growth or stale, evergreen listings. |

### 5. RevOps, CRM Hygiene & Historical Forensics (5)

| Skill | What it does |
|---|---|
| [Contact Resolver](./skills/contact-resolver/) | Resolves email or phone to a person, or a person to contact details. |
| [CRM Hygiene Enrichment](./skills/crm-hygiene-enrichment/) | Fills CRM or CSV gaps with company and person data and collapses duplicate accounts into canonical companies. ~5 credits per unique domain. |
| [Contact Job Changes](./skills/contact-job-changes/) | Checks whether contacts are still in role, promoted, or moved. |
| [Champion Moves](./skills/champion-moves/) | Finds former customer champions who moved to new companies. |
| [Historical Headcount Audit](./skills/historical-headcount-audit/) | Reconstructs past headcount at chosen dated milestones (2 credits each on Growth+, 6 on other plans), with opt-in departure audits. |

### 6. Developer Integrations, Social Resolution & Zero-Credit Utilities (9)

| Skill | What it does |
|---|---|
| [Onboarding Autofill](./skills/onboarding-autofill/) | Pre-fills signup and onboarding forms from a single work email. |
| [Inbound Lead Router](./skills/inbound-lead-router/) | Filters free and disposable signups (0 credits), then routes the rest to Enterprise, Mid-Market, or Self-Serve and assigns an owner. ~3 credits per unique corporate domain. |
| [Company Domain Resolver](./skills/company-domain-resolver/) | Resolves a company name or domain to a verified profile, logo, and canonical URL. |
| [Social-to-B2B Enrichment](./skills/social-to-b2b-enrichment/) | Turns X/Twitter handles or Facebook URLs into full B2B profiles plus employer firmographics and funding. |
| [Work Email Webhook Handler](./skills/work-email-webhook-handler/) | TypeScript reference handler for async work-email lookups: deduped requests, signed callbacks, idempotent webhooks. |
| [Role Holder Finder](./skills/role-holder-finder/) | Answers "Who is the &lt;role&gt; at &lt;company&gt;?" for 1–20 accounts. |
| [Disposable Signup Guard](./skills/disposable-signup-guard/) | Screens signup emails for disposable and free providers. **0 credits** |
| [KYB Company Verification](./skills/kyb-company-verification/) | Corroborates a business applicant's company and employment from a signup email (~8 credits; complements, never replaces, regulated KYB). |
| [Credit Budget Planner](./skills/credit-budget-planner/) | Estimates the credit cost of any planned workflow before running it. **0 credits** |

---

## Getting Started

### Quick Install (Any Agent Client)

```bash
npx skills add enrichlayer/skills
```

Works with Claude Code, Cursor, Codex, Windsurf, Cline, Roo Code, Copilot, Goose, OpenCode, and Gemini CLI. Then connect the MCP server (see [below](#connect-the-mcp-server-only-without-installing-skills)). Client-specific plugin installs follow.

### Claude.ai / Claude Desktop / Cowork

Open **Customize > Plugins**, add the `enrichlayer/skills` marketplace, and install **Enrich Layer**.

### Claude Code

```bash
claude plugin marketplace add enrichlayer/skills
claude plugin install enrichlayer@enrichlayer-skills
```

### OpenAI Codex

```bash
codex plugin marketplace add enrichlayer/skills
codex plugin add enrichlayer@enrichlayer-skills
```

### Pi

```bash
pi install git:github.com/enrichlayer/skills
```

`package.json` exposes `"pi": { "skills": ["./skills"] }`, so all 59 skills register as `/skill:<name>` automatically. Pi reads MCP server configuration from `~/.pi/agent/mcp.json` (global) or `.pi/mcp.json` (project) — not `.mcp.json`. Add:

```json
{
  "mcpServers": {
    "enrichlayer": { "url": "https://mcp.enrichlayer.com/v2/mcp" }
  }
}
```

### Grok Build

```bash
grok plugin install enrichlayer/skills --trust
```

This installs the plugin described by `.grok-plugin/plugin.json`: all 59 skills plus the hosted MCP server from `.mcp.json`. `--trust` is required because Grok only loads skills and MCP servers from trusted plugins. Start a new session, then open `/mcps` and press `i` on `enrichlayer` to sign in with OAuth. Skills appear in the slash menu, for example `/account-dossier` (or `/enrichlayer:account-dossier` if another plugin uses the same name). Check the install with `grok plugin details enrichlayer`. See the [Grok Build plugin docs](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-pager/docs/user-guide/09-plugins.md).

### OpenClaw

Install the plugin from this repository's marketplace. OpenClaw loads it as a bundle from `.codex-plugin/plugin.json`, `skills/`, and `.mcp.json`:

```bash
openclaw plugins install enrichlayer --marketplace enrichlayer/skills --force --accept-capabilities
```

`--force` confirms a source that is not on ClawHub, and `--accept-capabilities` accepts the bundle's skills and MCP server. Run `openclaw plugins marketplace list enrichlayer/skills` first if you want to review the source.

Then register the hosted MCP server with OAuth and sign in while the Gateway is running:

```bash
openclaw mcp set enrichlayer '{"url":"https://mcp.enrichlayer.com/v2/mcp","transport":"streamable-http","auth":"oauth"}'
openclaw mcp login enrichlayer
```

`openclaw skills list` shows all 59 skills, and `openclaw mcp doctor enrichlayer --probe` checks the connection. See the OpenClaw docs for [bundles](https://github.com/openclaw/openclaw/blob/main/docs/plugins/bundles.md) and [MCP OAuth](https://github.com/openclaw/openclaw/blob/main/docs/cli/mcp/transports.md).

### Hermes Agent

Add this repository as a skill tap, then install the skills you want:

```bash
hermes skills tap add enrichlayer/skills
hermes skills install enrichlayer/skills/skills/account-dossier
```

To load all 59 skills at once, clone the repository and add its `skills/` directory to `~/.hermes/config.yaml`. Hermes treats external directories as read-only:

```yaml
skills:
  external_dirs:
    - ~/enrichlayer-skills/skills   # git clone https://github.com/enrichlayer/skills ~/enrichlayer-skills
```

Connect the hosted MCP server with OAuth:

```bash
hermes mcp add enrichlayer --url https://mcp.enrichlayer.com/v2/mcp --auth oauth
```

This saves the following under `mcp_servers` in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  enrichlayer:
    url: https://mcp.enrichlayer.com/v2/mcp
    auth: oauth
```

If sign-in did not finish, run `hermes mcp login enrichlayer`. Check everything with `hermes skills list` and `hermes mcp test enrichlayer`. See the [Hermes Agent repository](https://github.com/NousResearch/hermes-agent).

### Cursor & Muse Code

**Cursor (Grok Build):** `.cursor-plugin/plugin.json` loads all 59 skills, `rules/enrichlayer.mdc`, and the hosted MCP server from `.cursor-mcp.json`. To install it as a local plugin, clone it straight into the local plugins folder (Cursor ignores symlinks that point outside that folder):

```bash
git clone https://github.com/enrichlayer/skills ~/.cursor/plugins/local/enrichlayer
```

Restart Cursor and approve the `plugin-enrichlayer-enrichlayer` MCP server. It signs in with OAuth on first use.

**Muse Code:** clone this repository and install it as a local plugin from `.muse-plugin/plugin.json`. Connect the MCP server using `.mcp.json`.

### Connect the MCP Server Only (without installing skills)

Hosted streamable HTTP:

```bash
claude mcp add --transport http enrich-layer https://mcp.enrichlayer.com/v2/mcp
```

The hosted `https://mcp.enrichlayer.com/v2/mcp` server authenticates via OAuth: enter your API key once in the browser prompt — do not send a raw API key in an `Authorization: Bearer` header to it.

To run the server locally with an explicit API key (stdio):

```json
{
  "mcpServers": {
    "enrichlayer": {
      "command": "npx",
      "args": ["-y", "@enrichlayer/mcp-server"],
      "env": {
        "ENRICH_LAYER_API_KEY": "YOUR_ENRICH_LAYER_API_KEY"
      }
    }
  }
}
```

---

## Credit Transparency & Zero-Credit Tools

New accounts get free starter credits at [enrichlayer.com/auth/register](https://enrichlayer.com/auth/register) — `100` free credits, or `200` with a verified work email.

Five tools cost **0 credits**:

- `enrich_credit_balance` — check remaining credits
- `enrich_disposable_email` — flag disposable and free email providers
- `enrich_company_picture` — company logo
- `enrich_person_picture` — person avatar
- `enrich_company_id_lookup` — resolve a numeric company ID

Every skill follows built-in credit guards: check the balance, filter free and disposable emails, and quote an estimated cost before running any paid batch.

- `enrich_disposable_email` allows roughly 2 calls per 30 seconds — skills pre-filter with a local free/disposable domain list and cache, and fail open on rate limits.
- `enrich_credit_balance` lags 5–30 seconds behind charges, so skills quote costs up front rather than diffing balances.

---

## Repository Structure

```text
skills/<slug>/          SKILL.md, README.md, evals/evals.json (59 skills)
rules/enrichlayer.mdc   Cursor rule
assets/                 Enrich Layer logo
.mcp.json               MCP server config (.cursor-mcp.json for Cursor)
.claude-plugin/         Claude marketplace and plugin manifests
.codex-plugin/          OpenAI Codex plugin manifest
.agents/plugins/        Codex marketplace
.cursor-plugin/  .grok-plugin/  .muse-plugin/
package.json            Pi package manifest (pi.skills -> ./skills)
scripts/validate.mjs    Repository validator
scripts/test-snippets.mjs  Unit tests for TypeScript snippets (node --test)
CONTRIBUTING.md         Contributor guide
```

## Validation

```bash
node scripts/validate.mjs
```

Checks skill structure, tool names and MCP parameters, `enrich_employee_count` cache guards, manifests, `package.json`, TypeScript snippets (Node type stripping), README links, public safety, and bundled tests (including `scripts/test-snippets.mjs`). Requires Node 22.18+ and Python 3. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) © 2026 Enrich Layer

---

[Enrich Layer](https://enrichlayer.com) · [Docs](https://enrichlayer.com/docs) · [Privacy Policy](https://enrichlayer.com/privacy-policy) · [Terms of Use](https://enrichlayer.com/terms-of-use)
