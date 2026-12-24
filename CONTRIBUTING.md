# Contributing

Thanks for improving Enrich Layer Skills. Check the [OpenAPI v3 spec](https://enrichlayer.com/docs/api/v3/openapi.json), [Enrich Layer docs](https://enrichlayer.com/docs), and [rules/enrichlayer.mdc](./rules/enrichlayer.mdc) first — they are the source of truth for the v3 tools, parameters, response fields, and credit costs.

## Ground rules

- **One MCP server:** every skill targets `https://mcp.enrichlayer.com/mcp`, which serves the Enrich Layer v3 tools. Never invent tools, parameters, response fields, or credit costs.
- **The 10 v3 tools only:** `enrichlayer_people_search`, `enrichlayer_people_profile_enrich`, `enrichlayer_company_enrich`, `enrichlayer_company_posts`, `enrichlayer_company_search`, `enrichlayer_company_logo_search`, `enrichlayer_work_contact_find`, `enrichlayer_contact_validate`, `enrichlayer_credits_check`, and `enrichlayer_results_more`. v2 tool names are refused by the server and rejected by the validator. Pass parameters with their v3 types (numbers as numbers, sections as `"include"`).
- **Missing capabilities:** v3 has no job search, school profiles, reverse phone lookup, or filtered company search. A skill that needs one says so plainly and works from inputs the user supplies (company lists, exports, seed companies); never fill the gap with guessed inputs or extra paid calls. See "What v3 does not have yet" in [rules/enrichlayer.mdc](./rules/enrichlayer.mdc).
- **Credit guard — quote the estimate:** `enrichlayer_credits_check` reads the balance for free, but still quote the estimated cost (stored-copy price plus the +9 live-fetch worst case) and wait for confirmation before any paid batch; never state a balance you have not read with `enrichlayer_credits_check`. Sum `creditCost` from each answer and report the actual total. Classify free and disposable email domains locally before `enrichlayer_contact_validate`, and ask only for the sections the output uses.
- **Public-safe content:** synthetic placeholders only (`acme.example`, `@example_founder`); no real personal data or API keys.

## Skill structure

Each skill lives in `skills/<slug>/` and needs three files:

| File | Contents |
|---|---|
| `SKILL.md` | YAML frontmatter (`name` equal to `<slug>`, non-empty `description`) and exactly these sections: `## Inputs`, `## Tools & Credit Budget`, `## Workflow`, `## Output Format`, `## Error Handling`. |
| `README.md` | Plain-English overview, example prompts, a realistic credit estimate, and what works on v3. |
| `evals/evals.json` | At least 3 scenarios, each with `id`, `prompt`, `expected_tools`, and `assertions`. |

Optional `snippets/*.ts` must load under Node type stripping (no `enum`, `namespace`, or constructor parameter properties) and should get tests in `scripts/test-snippets.mjs`.

When adding a skill, also update the skill count in `README.md`, `package.json`, and every plugin manifest, add the README catalog link and its row in the v3 status table, and add the skill to `.muse-plugin/plugin.json`.

## Prerequisites

- Node.js **22.18+**
- Python **3**

## Validate before opening a PR

```bash
node scripts/validate.mjs          # structure, v3 tool names and parameters, manifests, snippets + snippet tests, safety scan, bundled tests
node --test scripts/test-snippets.mjs
claude plugin validate .
```

Run `node scripts/validate.mjs` locally before opening a pull request.
