<img src="./assets/logo.png" alt="Enrich Layer" width="48" />

# Enrich Layer Skills

![Skills: 59](https://img.shields.io/badge/skills-59-19F9D8) ![MCP: mcp.enrichlayer.com](https://img.shields.io/badge/MCP-mcp.enrichlayer.com-19F9D8)

**59 skills** for sales, recruiting, venture diligence, RevOps, and inbound engineering. Every skill runs on the Enrich Layer v3 tools served by the hosted MCP server at `https://mcp.enrichlayer.com/mcp`, with credit-aware, dated, verifiable output. The skills were rewritten against the v3 tool schema (tool names, parameters, response fields, and per-section credit prices), and all 59 pass automated validation.

[Documentation](https://enrichlayer.com/docs) · [OpenAPI Spec](https://enrichlayer.com/docs/api/v3/openapi.json) · [MCP Setup](https://enrichlayer.com/mcp) · [Get Free Credits](https://enrichlayer.com/auth/register)

## Versions

| Version | Branch | MCP server | Tools | Skill status |
|---|---|---|---|---|
| **v3 (current)** | `main` (this branch) | `https://mcp.enrichlayer.com/mcp` | 10: people search (beta), person and company profiles, company posts, company and logo search, work-email finder, email validation, credit balance, `enrichlayer_results_more` paging | 59 skills; some ask you for inputs v3 cannot look up yet (see [v3 Status](#v3-status)) |
| **v2 (legacy)** | [`v2`](https://github.com/enrichlayer/skills/tree/v2) | `https://mcp.enrichlayer.com/v2/mcp` | 25, including person, employee, job and filtered company search, school profiles and credit balance | 59 skills |

**main is v3.** It is the default and what new installs should use. v3 has people search by role, company, location, skills and more at no credit cost (beta), per-section credit prices, free post archives and company name search, headcount history included with the company profile, and a free credit balance. It does not have job search, school profiles, phone lookup, or company search by location, size or industry, so skills that relied on those ask you for that input instead.

**Need the v2 tools?** Use the [`v2` branch](https://github.com/enrichlayer/skills/tree/v2), which points every skill at `https://mcp.enrichlayer.com/v2/mcp`. Install it from that branch, for example `git clone -b v2 https://github.com/enrichlayer/skills.git`.

---

## Start Here — Free & Flagship Workflows

| Skill | Why start here | Credits |
|---|---|---|
| [Disposable Signup Guard](./skills/disposable-signup-guard/) | Screen signup emails for disposable and free providers. | **0** for well-known domains, 1 per unknown domain |
| [Credit Budget Planner](./skills/credit-budget-planner/) | Price any workflow before you run it. | **0 credits** |
| [Deal War Room](./skills/deal-war-room/) | A self-contained multi-tab HTML workspace for one deal. | ~11 per account |
| [Social-to-B2B Enrichment](./skills/social-to-b2b-enrichment/) | Turn X/Twitter handles into B2B profiles and employer funding. | ~1 per handle + up to 3 per employer |
| [Executive Activity Monitor](./skills/executive-activity-monitor/) | Net-new posts from buyers and accounts, with link-verified hooks. | 1 per person, 0 per account |
| [Lookalike Buyers](./skills/lookalike-buyers/) | Clone your best buyer via the related-profiles graph. | ~1 per seed + 1 per finalist |
| [Onboarding Autofill](./skills/onboarding-autofill/) | Pre-fill signup forms from a single work email. | 2 per corporate signup, 0 for free/disposable |

Estimates assume stored copies; any profile that has to be fetched live adds 9 credits.

---

## v3 Status

The v3 server has 10 tools: `enrichlayer_people_search` (people by role, company, location, skills and other filters), `enrichlayer_people_profile_enrich` (by profile URL, `personId` from a people search, email, X, Facebook or GitHub, with opt-in contact, career and activity sections), `enrichlayer_company_enrich` (with funding, exits, acquisitions, extra and activities sections, the employee-count history, `jobs.count`, technologies and similar companies), `enrichlayer_company_posts`, `enrichlayer_company_search`, `enrichlayer_company_logo_search`, `enrichlayer_work_contact_find`, `enrichlayer_contact_validate`, `enrichlayer_credits_check` for the credits you have left, and `enrichlayer_results_more` for long lists. It does not have job search or job profiles, school profiles, reverse phone lookup, or filtered company search (by location, industry, size, founding year or funding). Skills that relied on those now work from inputs you supply (company lists, CSV/CRM exports, seed companies, pasted job descriptions) and say plainly which step v3 cannot do yet.

People search returns teasers, not profiles: a `personId`, first name, masked last name, location and current roles. It costs no credits, but each person returned uses one of your plan's free results, and the rate limit is low. It is in beta and may change. The full profile comes from `enrichlayer_people_profile_enrich` with the `personId`, charged as a normal profile lookup.

| Skill | What you provide, or what v3 does not have yet |
|---|---|
| [Account Dossier](./skills/account-dossier/) | Leader profile URLs; no open-role titles |
| [Account Prioritizer](./skills/account-prioritizer/) | No per-function or past-month job filters |
| [Account Pulse](./skills/account-pulse/) | Buyer profile URLs; no job listings |
| [Backchannel References](./skills/backchannel-references/) | Colleague profile URLs (no employee lists) |
| [Best Customer Segments](./skills/best-customer-segments/) | Market preview uses similar companies; no filtered company search |
| [Boomerang Hire Finder](./skills/boomerang-hire-finder/) | Alumni list from HRIS/ATS/CSV |
| [Breakout Startups](./skills/breakout-startups/) | Startup list or seed companies |
| [Buying Org Chart](./skills/buying-org-chart/) | People profile URLs or CSV export |
| [Call Prep Brief](./skills/call-prep-brief/) | Attendee profile URLs or emails; no role titles |
| [Champion Moves](./skills/champion-moves/) | List of the customer's people |
| [Company Domain Resolver](./skills/company-domain-resolver/) | Country filter applied locally |
| [Competitive Displacement Targets](./skills/competitive-displacement-targets/) | Contact profile URLs; no job postings |
| [Competitor Benchmark](./skills/competitor-benchmark/) | Senior-hire check needs profile URLs |
| [Competitor Messaging Radar](./skills/competitor-messaging-radar/) | Pasted job descriptions for hiring bets |
| [Conference Attendee Prep](./skills/conference-attendee-prep/) | Name-only rows need a profile URL or valid work email |
| [Contact Job Changes](./skills/contact-job-changes/) | Name-only contacts need a URL, email or domain |
| [Contact Resolver](./skills/contact-resolver/) | No reverse phone lookup |
| [Credit Budget Planner](./skills/credit-budget-planner/) | Your balance (no balance tool) |
| [CRM Hygiene Enrichment](./skills/crm-hygiene-enrichment/) | Name-only contacts need a URL or the work-email route |
| [Customer Base Profile](./skills/customer-base-profile/) | Nothing extra |
| [Deal War Room](./skills/deal-war-room/) | Stakeholder profile URLs or emails |
| [Disposable Signup Guard](./skills/disposable-signup-guard/) | Nothing extra |
| [Exec Slate](./skills/exec-slate/) | Candidate list |
| [Executive Activity Monitor](./skills/executive-activity-monitor/) | Profile URLs for people |
| [Funding Rounds Feed](./skills/funding-rounds-feed/) | Company list or seed companies |
| [Fundraising Investor List](./skills/fundraising-investor-list/) | Partner profile URLs (no partner discovery) |
| [Geo Expansion Radar](./skills/geo-expansion-radar/) | Company list; postings export or local-staff URLs |
| [Ghost Job Detector](./skills/ghost-job-detector/) | Pasted posting details; no job data |
| [GTM Context Setup](./skills/gtm-context-setup/) | ICP written as screening criteria, not a search |
| [Hiring Demand Map](./skills/hiring-demand-map/) | Company cohort; no keyword or region job counts |
| [Hiring Intent](./skills/hiring-intent/) | Account list; hiring-manager profile URLs |
| [Historical Headcount Audit](./skills/historical-headcount-audit/) | Recorded history points only; departure URLs |
| [IC Memo Builder](./skills/ic-memo-builder/) | Founder/leader profile URLs |
| [ICP Account List](./skills/icp-account-list/) | Company list or seed companies; buyer URLs |
| [Inbound Lead Router](./skills/inbound-lead-router/) | Nothing extra |
| [Job Posting Benchmark](./skills/job-posting-benchmark/) | Pasted peer JDs; no applicant counts |
| [KYB Company Verification](./skills/kyb-company-verification/) | Name fallback needs a valid work email or URL |
| [Lookalike Accounts](./skills/lookalike-accounts/) | Candidate list when the similar-companies graph is thin |
| [Lookalike Buyers](./skills/lookalike-buyers/) | More seeds when the graph is thin |
| [Next Round Radar](./skills/next-round-radar/) | Startup list or seed companies |
| [Onboarding Autofill](./skills/onboarding-autofill/) | Nothing extra |
| [Org Health Check](./skills/org-health-check/) | Leader profile URLs for departures |
| [Partner Ecosystem Finder](./skills/partner-ecosystem-finder/) | Seed partners or company list; contact URLs |
| [PE Add-On Sourcing](./skills/pe-addon-sourcing/) | Candidate list or platform company; owner URLs |
| [Portfolio Pulse](./skills/portfolio-pulse/) | Leader profile URLs; no leadership arrivals |
| [Prospect Search](./skills/prospect-search/) | Profile URLs (no person search) |
| [Renewal Churn Radar](./skills/renewal-churn-radar/) | New buyer/exec profile URLs |
| [Role Holder Finder](./skills/role-holder-finder/) | Candidate URLs, names or CRM export |
| [Sector Landscape](./skills/sector-landscape/) | Seed companies per sub-category |
| [Signal Led Outreach](./skills/signal-led-outreach/) | No job-listing hooks |
| [Social-to-B2B Enrichment](./skills/social-to-b2b-enrichment/) | Nothing extra |
| [Stealth Founder Radar](./skills/stealth-founder-radar/) | Alumni profile URLs |
| [Talent Flow Report](./skills/talent-flow-report/) | Joiner and leaver profile URLs |
| [Talent Pool Map](./skills/talent-pool-map/) | Candidate profiles; no market-wide pool size |
| [Talent Shortlist](./skills/talent-shortlist/) | Candidate profile URLs or ATS export |
| [Tech Adoption Signals](./skills/tech-adoption-signals/) | Employee profile URLs; no job-posting text |
| [Tenure Sourcing](./skills/tenure-sourcing/) | Profile URLs at the target company |
| [Warm Intro Paths](./skills/warm-intro-paths/) | Leader, teammate and customer-contact URLs |
| [Work Email Webhook Handler](./skills/work-email-webhook-handler/) | Synchronous only (no async callback) |

---

## Copy-Paste Starter Prompts

New to Enrich Layer? [Register](https://enrichlayer.com/auth/register) for free starter credits (100, or 200 with a verified work email) and connect `https://mcp.enrichlayer.com/mcp`.
Then paste any prompt below directly into Claude, Codex, Cursor, or Pi — each skill quotes its credit estimate before spending.

**Prospect Search** (≈ 40 credits for 10 people with 10 unique employers from stored copies; fewer when employers repeat):

```text
Use prospect-search on these 10 profile URLs from my CRM export: [profile URL 1], [profile URL 2], ... — replace the bracketed placeholders with your own list. Verify each person is still a Head of Finance at a B2B software company in the San Francisco Bay Area, score their employer against my ICP, and rank them. Quote the credit estimate first, skip work emails, and stop at 40 credits.
```

**Role Holder Finder** (1 credit per candidate with a profile URL, 2 per name-only candidate):

```text
Use role-holder-finder: which of these candidates is currently the VP of Engineering at linear.app? [profile URL 1], [profile URL 2] — replace the placeholders with your candidates' profile URLs (names from a CRM export also work). Quote the credit estimate before running and don't look up emails.
```

**Contact Job Changes** (1 credit per contact with a profile URL or email, 2 per name + domain row, plus 1–2 per new employer):

```text
Use contact-job-changes on these contacts: [Contact Name] ([Title], [company domain], [profile URL]) — replace the bracketed placeholders with your own CRM rows. Tell me who is still in role, promoted, or moved, and quote credits first.
```

**Social-to-B2B Enrichment** (~1 credit per handle + up to 3 per unique employer; 10 handles across 7 employers ≈ 31):

```text
Use social-to-b2b-enrichment on these X handles: @patrickc, @eladgil, @paulg. Resolve each to a B2B profile, show current role and employer funding, and quote the credit cost first.
```

---

## Skills Catalog (59)

Credit numbers are estimates from stored copies; each profile that has to be fetched live adds 9 credits. Every skill reports the actual total at the end.

### 1. Sales, Prospecting & Outbound (15)

| Skill | What it does |
|---|---|
| [GTM Context Setup](./skills/gtm-context-setup/) | Builds a reusable go-to-market context file (persona, voice, positioning, peers, buyer ICP screening criteria) from one person or company URL. ~5 credits for a company seed with 3 customers. |
| [ICP Account List](./skills/icp-account-list/) | Ranks a supplied or seed-expanded company list against ICP criteria by headcount growth, open postings and funding, with opt-in buyer checks and drafts. ~3 credits per account. |
| [Prospect Search](./skills/prospect-search/) | Qualifies profile URLs you supply: verifies current role and location, scores employers against your ICP, opt-in work emails for top scorers. ~40 credits for 10 people. |
| [Lookalike Accounts](./skills/lookalike-accounts/) | Ranks lookalikes of 3–5 seed customer domains by similar-company overlap and verifies finalists. ~20 credits for 5 seeds + 15 lookalikes. |
| [Lookalike Buyers](./skills/lookalike-buyers/) | Expands 1–3 seed buyers into verified lookalike decision-makers via the related-profiles graph. ~8 credits for 3 seeds + 5 finalists. |
| [Account Prioritizer](./skills/account-prioritizer/) | Tiers a territory or CSV of domains into A / B / C from funding, 6-month headcount change and open postings. ~2 credits per account. |
| [Account Pulse](./skills/account-pulse/) | Checks up to 25 accounts for dated 30-day funding and post triggers, plus role changes of buyers you supply. 1–2 credits per account + 1 per buyer. |
| [Executive Activity Monitor](./skills/executive-activity-monitor/) | Watches up to 15 people and accounts for net-new dated posts and writes link-verified hooks. 1 credit per person, 0 per account. |
| [Signal Led Outreach](./skills/signal-led-outreach/) | Drafts a short cold email grounded in one verifiable, dated signal. 2–3 credits per prospect. |
| [Hiring Intent](./skills/hiring-intent/) | Scores supplied accounts from open postings, buyer-team hiring posts and headcount growth, and checks hiring-manager profiles you supply. ~1 credit per account. |
| [Tech Adoption Signals](./skills/tech-adoption-signals/) | Tags tool-adoption evidence from detected website technologies, products, posts and supplied employee skills. 1 credit per account. |
| [Competitive Displacement Targets](./skills/competitive-displacement-targets/) | Spots vendor-switch windows from new leaders and competitor alumni among supplied contacts, migration language in posts, and the incumbent check. ~6 credits per account with 5 contacts. |
| [Partner Ecosystem Finder](./skills/partner-ecosystem-finder/) | Ranks agencies, integrators and tech partners by ecosystem evidence in profiles, technologies and posts. ~12 credits for 2 seeds + 10 candidates. |
| [Geo Expansion Radar](./skills/geo-expansion-radar/) | Checks supplied companies for no office yet in a target country and posts that mention it. 1 credit per company. |
| [Conference Attendee Prep](./skills/conference-attendee-prep/) | Triages an event or webinar attendee list into Must-Meet / Worth-a-Chat / Skip with dated openers. ~135 credits for 40 attendees and 30 employers. |

### 2. Account Intelligence, Post-Sale & Warm Paths (8)

| Skill | What it does |
|---|---|
| [Account Dossier](./skills/account-dossier/) | Dated single-account brief: firmographics, funding, M&A, headcount trend, posts and open-posting count, with opt-in leadership from URLs you supply. Up to 4 credits (10 with 5 leaders and an email). |
| [Call Prep Brief](./skills/call-prep-brief/) | One-screen brief for an upcoming sales, recruiting, or investor conversation from attendee URLs or emails. Triage 1–2, pre-call ~3 per attendee and company. |
| [Buying Org Chart](./skills/buying-org-chart/) | Inferred C / VP / Director org chart for one department from people you supply, each verified in role. ~13 credits for 12 profiles. |
| [Warm Intro Paths](./skills/warm-intro-paths/) | Ranks warm intro routes into a target account from supplied leader, teammate and customer-contact profiles, with a free power-map appendix. 10–15 credits. |
| [Deal War Room](./skills/deal-war-room/) | Builds a self-contained multi-tab HTML deal workspace from company data and stakeholder profiles you supply. ~11 credits per account. |
| [Renewal Churn Radar](./skills/renewal-churn-radar/) | Scores customer accounts RED / YELLOW / GREEN with expansion flags from headcount curve, ownership, funding, open postings and champion profiles. Up to 5 credits per account. |
| [Customer Base Profile](./skills/customer-base-profile/) | Turns your customer emails into a one-file report on who your customers are: company industry, size, country and growth, plus location, seniority and job function. 1–3 credits per company, 1–2 per person matched (~85 max for 25 + 25). |
| [Best Customer Segments](./skills/best-customer-segments/) | Joins a customer export with revenue or churn to company data and reports which segments pay the most and stay, with an ideal customer profile. 1 credit per account (2 with growth). |

### 3. Competitive, Venture & PE Diligence (10)

| Skill | What it does |
|---|---|
| [Competitor Benchmark](./skills/competitor-benchmark/) | Benchmarks you against 3–5 competitors on funding, M&A, 6m/12m headcount growth and open postings. ≤3 credits per company. |
| [Portfolio Pulse](./skills/portfolio-pulse/) | Dated portfolio snapshots (headcount trend, open postings, posts, new rounds) diffed against the last run. Up to 3 credits per company. |
| [Breakout Startups](./skills/breakout-startups/) | Ranks a supplied or seed-expanded startup list by dated 6-month headcount growth. ~30 credits for 15 companies. |
| [Sector Landscape](./skills/sector-landscape/) | Maps a sector into sub-categories from seed companies plus their similar companies, with logos, funding and an HTML grid. ~60 credits for 5 × 6 companies. |
| [Fundraising Investor List](./skills/fundraising-investor-list/) | Ranks investors by who backed 3–15 comparable startups, with a free co-investor pairing matrix. ~2 credits per comparable. |
| [Funding Rounds Feed](./skills/funding-rounds-feed/) | Dated round-by-round feed for supplied or seed-expanded companies, with free window, stage, size and investor filters and a most-active-investors rollup. 2 credits per company. |
| [Next Round Radar](./skills/next-round-radar/) | Finds supplied startups 12–24 months past their last round with no newer raise and scores runway urgency. ~3 credits per company. |
| [IC Memo Builder](./skills/ic-memo-builder/) | Single-company IC brief: cleaned rounds and syndicate, headcount curve, supplied founder profiles, and a 3-peer benchmark. ~18 credits (13 without leader URLs). |
| [PE Add-On Sourcing](./skills/pe-addon-sourcing/) | Screens a candidate list or a platform's similar companies for mature, private, low-funding add-on targets. ≤43 credits for 10 candidates + 3 owner profiles. |
| [Competitor Messaging Radar](./skills/competitor-messaging-radar/) | Compares 2–6 competitors' dated posts with open postings, headcount trend and any JDs you paste. ~1 credit per competitor. |

### 4. Recruiting & Talent Intelligence (12)

| Skill | What it does |
|---|---|
| [Talent Shortlist](./skills/talent-shortlist/) | Ranks supplied candidate profiles against a role brief, with school checks and an Advisory / Fractional preset. ~20 credits for 10 candidates. |
| [Exec Slate](./skills/exec-slate/) | Ranks supplied exec candidates by verified prior operating scale during each tenure. ~40 credits for 8 candidates. |
| [Backchannel References](./skills/backchannel-references/) | Verifies tenure overlap for colleagues from recommenders, related profiles and URLs you supply. ~13 credits for 2 employers + 10 colleagues. |
| [Talent Flow Report](./skills/talent-flow-report/) | Classifies supplied profiles into hires, promotions and leavers and maps feeder and destination companies. ~51 credits for 25 joiners + 25 leavers. |
| [Talent Pool Map](./skills/talent-pool-map/) | Maps seniority, employer and city concentration, tenure, schools and skills for supplied candidates. ~25 credits for 10 profiles + 5 employers. |
| [Tenure Sourcing](./skills/tenure-sourcing/) | Scores supplied people at a target company on vest timing, stagnation and move cadence. ~11 credits for 10 candidates. |
| [Org Health Check](./skills/org-health-check/) | Health scorecard from the headcount curve, open postings and funding recency, with opt-in leader checks. 2 credits + 1 per leader. |
| [Stealth Founder Radar](./skills/stealth-founder-radar/) | Screens supplied alumni profiles for recent stealth or founder roles and pairs likely co-founders. 1 credit per profile. |
| [Hiring Demand Map](./skills/hiring-demand-map/) | Ranks a company cohort by open postings, headcount growth and free hiring mentions in posts. ~1 credit per company. |
| [Job Posting Benchmark](./skills/job-posting-benchmark/) | Builds a requirements matrix from pasted peer JDs plus each company's open postings and headcount trend. 1 credit per company. |
| [Boomerang Hire Finder](./skills/boomerang-hire-finder/) | Checks a supplied alumni list for people who left 6–36 months ago, grew, and sit at flat or shrinking employers. ~15 credits for 10 alumni + 5 employers. |
| [Ghost Job Detector](./skills/ghost-job-detector/) | Compares open postings with dated headcount change and hiring posts to flag likely ghost or evergreen hiring. 1 credit per company. |

### 5. RevOps, CRM Hygiene & Historical Forensics (5)

| Skill | What it does |
|---|---|
| [Contact Resolver](./skills/contact-resolver/) | Resolves an email to a person, or a person to work and opt-in personal contacts. 1 per reverse email, 2 per forward contact. |
| [CRM Hygiene Enrichment](./skills/crm-hygiene-enrichment/) | Dedupes accounts for free and backfills firmographics, funding and profiles. ~79 credits for 40 rows. |
| [Contact Job Changes](./skills/contact-job-changes/) | Checks whether contacts are still in role, promoted, or moved, and profiles movers' new employers. ~48 credits for 40 contacts. |
| [Champion Moves](./skills/champion-moves/) | Checks a supplied list of a customer's people for who left, scores their new employers, and drafts warm angles. ~34 credits for 20 people. |
| [Historical Headcount Audit](./skills/historical-headcount-audit/) | Matches milestones to the nearest recorded headcount points from one company call, with opt-in departure checks. ~3 credits. |

### 6. Developer Integrations, Social Resolution & Zero-Credit Utilities (9)

| Skill | What it does |
|---|---|
| [Onboarding Autofill](./skills/onboarding-autofill/) | Pre-fills signup and onboarding forms from a single work email. 2 credits per verified corporate signup, 0 for free/disposable. |
| [Inbound Lead Router](./skills/inbound-lead-router/) | Triages signups locally, then routes the rest to Enterprise, Mid-Market, or Self-Serve and assigns an owner. ~1 credit per unique company. |
| [Company Domain Resolver](./skills/company-domain-resolver/) | Resolves a company name or domain to name, canonical domain, profile URL and logo. **0 credits** (1 per optional verify). |
| [Social-to-B2B Enrichment](./skills/social-to-b2b-enrichment/) | Turns X/Twitter handles or Facebook URLs into B2B profiles plus employer firmographics and funding. ~31 credits for 10 handles across 7 employers. |
| [Work Email Webhook Handler](./skills/work-email-webhook-handler/) | Backend integration for synchronous work-email lookups with canonical-URL dedup and per-person credit logging. ~2 credits per person. |
| [Role Holder Finder](./skills/role-holder-finder/) | Verifies which supplied candidate holds a named role at 1–20 companies. 1 credit per URL candidate, 2 per name. |
| [Disposable Signup Guard](./skills/disposable-signup-guard/) | Screens signup emails for disposable and free providers. **0 credits** for well-known domains, 1 per unknown domain. |
| [KYB Company Verification](./skills/kyb-company-verification/) | Corroborates a business applicant's company and employment from a signup email (~3 credits; complements, never replaces, regulated KYB). |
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

In Claude, lists of results ("find me 10 companies like…", "enrich this CSV") open as a Claude Sheet in the side panel, so you can sort, filter and share them.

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

Codex stops a tool call after 60 seconds by default, and a live lookup can take up to 5 minutes. Add `tool_timeout_sec = 310` to the Enrich Layer server's `[mcp_servers.<name>]` section in `~/.codex/config.toml`.

### Pi

```bash
pi install git:github.com/enrichlayer/skills
```

`package.json` exposes `"pi": { "skills": ["./skills"] }`, so all 59 skills register as `/skill:<name>` automatically. Pi reads MCP server configuration from `~/.pi/agent/mcp.json` (global) or `.pi/mcp.json` (project) — not `.mcp.json`. Add:

```json
{
  "mcpServers": {
    "enrichlayer": { "url": "https://mcp.enrichlayer.com/mcp" }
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
openclaw mcp set enrichlayer '{"url":"https://mcp.enrichlayer.com/mcp","transport":"streamable-http","auth":"oauth"}'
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
hermes mcp add enrichlayer --url https://mcp.enrichlayer.com/mcp --auth oauth
```

This saves the following under `mcp_servers` in `~/.hermes/config.yaml`:

```yaml
mcp_servers:
  enrichlayer:
    url: https://mcp.enrichlayer.com/mcp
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
claude mcp add --transport http enrich-layer https://mcp.enrichlayer.com/mcp
```

The hosted `https://mcp.enrichlayer.com/mcp` server serves the v3 tools and authenticates via OAuth: sign in with your Enrich Layer account in the browser prompt — do not send a raw API key in an `Authorization: Bearer` header to it.

To run the v3 server locally with an explicit API key (stdio), use the `@enrichlayer/mcp-server-v3` package:

```json
{
  "mcpServers": {
    "enrichlayer": {
      "command": "npx",
      "args": ["-y", "@enrichlayer/mcp-server-v3"],
      "env": {
        "ENRICHLAYER_API_KEY": "YOUR_ENRICHLAYER_API_KEY"
      }
    }
  }
}
```

Or with the Claude Code CLI:

```bash
claude mcp add --env ENRICHLAYER_API_KEY=<your API key> --transport stdio enrichlayer -- npx -y @enrichlayer/mcp-server-v3
```

**Tool timeout:** a live lookup (a profile not fetched in the last 30 days, or a small `maxAgeSeconds`) can take up to 5 minutes, and the server waits about 300 seconds for it. Set the client's tool timeout to at least 310 seconds where the client allows it: `tool_timeout_sec = 310` in Codex, `"timeoutSeconds": 310` in Antigravity. Claude Code needs no setting (the server sends progress notifications while it waits). Cursor, Claude Desktop, VS Code and Windsurf have no documented setting, so a long live lookup can be cut off there; call again without `maxAgeSeconds` to pick up the copy saved in the meantime.

---

## Credit Transparency & Free Calls

New accounts get free starter credits at [enrichlayer.com/auth/register](https://enrichlayer.com/auth/register) — `100` free credits, or `200` with a verified work email.

These cost **0 credits** on v3:

- `enrichlayer_people_search` — people by role, company, location, skills and more, as teasers with masked last names; uses your plan's free results (beta)
- `enrichlayer_credits_check` — the credits your account has left; it can lag a few minutes behind the latest calls
- `enrichlayer_company_search` — company name search (up to 10 matches)
- `enrichlayer_company_logo_search` — company match by name or domain, with logo, domain and profile URL
- `enrichlayer_company_posts` — a company's post archive, page by page
- `activities` sections on `enrichlayer_people_profile_enrich` and `enrichlayer_company_enrich` — recent posts and articles at no extra charge

Errors are never charged, and a 404 on a lookup is free, so a miss costs nothing.

Every skill follows the same credit guards:

- **Quote the estimate first.** Skills quote an estimate (stored-copy price, plus the live-fetch worst case) and wait for confirmation before any paid batch. `enrichlayer_credits_check` reads your remaining balance for free; skills never state a balance they have not read with it.
- **Report the actual total.** Every answer carries `creditCost`; skills add these up and report the actual total next to the estimate.
- **Live fetch adds 9 credits.** Profiles are served from a stored copy (default up to 30 days old) at the base price; a profile that has to be fetched live costs 9 more and takes longer.
- **Ask only for sections the output uses.** Paid sections (`funding`, `exits`, `acquisitions`, `extra`, contact and career sections) are charged only when requested, and company sections only when they return data.
- **Filter emails locally first.** Well-known free and disposable domains are classified locally before `enrichlayer_contact_validate` (1 credit).

---

## Repository Structure

```text
skills/<slug>/          SKILL.md, README.md, evals/evals.json (59 skills)
rules/enrichlayer.mdc   v3 tool reference and Cursor rule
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

Checks skill structure, v3 tool names and their parameters (no v2 tool names), manifests, `package.json`, TypeScript snippets (Node type stripping), README links, public safety, and bundled tests (including `scripts/test-snippets.mjs`). Requires Node 22.18+ and Python 3. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

[MIT](./LICENSE) © 2026 Enrich Layer

---

[Enrich Layer](https://enrichlayer.com) · [Docs](https://enrichlayer.com/docs) · [Privacy Policy](https://enrichlayer.com/privacy-policy) · [Terms of Use](https://enrichlayer.com/terms-of-use)
