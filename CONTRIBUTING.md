# Contributing

Thanks for improving Enrich Layer Skills. Check the [OpenAPI v2 spec](https://enrichlayer.com/docs/api/v2/openapi.json), [Enrich Layer docs](https://enrichlayer.com/docs), and [rules/enrichlayer.mdc](./rules/enrichlayer.mdc) first — they are the source of truth for tools, parameters, and credit costs.

## Ground rules

- **One MCP server:** every skill targets `https://mcp.enrichlayer.com/v2/mcp`. Never invent endpoints, parameters, response fields, or credit costs.
- **23 skill-eligible tools only.** The deprecated student-list tool and the excluded job-count tool must not appear anywhere in `skills/` or `rules/` (count jobs returned by `enrich_job_search` instead).
- **Credit guards:** call `enrich_credit_balance` first, filter free/disposable emails locally before `enrich_disposable_email`, and quote the estimated cost before any paid batch.
- **Live-verified defaults:** `enrich_employee_count` needs `use_cache="if-present"` or `estimated_employee_count="include"`; `enrich_employee_list(url=...)` needs `coy_name_match="exclude"` plus a strict `experiences[]` post-filter. See [rules/enrichlayer.mdc](./rules/enrichlayer.mdc) for the full list.
- **Public-safe content:** synthetic placeholders only (`acme.example`, `@example_founder`); no real personal data or API keys.

## Skill structure

Each skill lives in `skills/<slug>/` and needs three files:

| File | Contents |
|---|---|
| `SKILL.md` | YAML frontmatter (`name` equal to `<slug>`, non-empty `description`) and exactly these sections: `## Inputs`, `## Tools & Credit Budget`, `## Workflow`, `## Output Format`, `## Error Handling`. |
| `README.md` | Plain-English overview, example prompts, and a realistic credit estimate. |
| `evals/evals.json` | At least 3 scenarios, each with `id`, `prompt`, `expected_tools`, and `assertions`. |

Optional `snippets/*.ts` must load under Node type stripping (no `enum`, `namespace`, or constructor parameter properties) and should get tests in `scripts/test-snippets.mjs`.

When adding a skill, also update the skill count in `README.md`, `package.json`, and every plugin manifest, add the README catalog link, and add the skill to `.muse-plugin/plugin.json`.

## Prerequisites

- Node.js **22.18+**
- Python **3**

## Validate before opening a PR

```bash
node scripts/validate.mjs          # structure, tool params, manifests, snippets + snippet tests, safety scan, bundled tests
node --test scripts/test-snippets.mjs
claude plugin validate .
```

Run `node scripts/validate.mjs` locally before opening a pull request.
