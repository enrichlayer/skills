#!/usr/bin/env node
// Zero-dependency validator for the Enrich Layer skills repository (Node >= 22.18).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = "scripts/validate.mjs";
const MCP_URL = "https://mcp.enrichlayer.com/v2/mcp";
const EXPECTED_SKILL_COUNT = 59;

// Exact MCP parameter schema for the 23 skill-eligible tools on https://mcp.enrichlayer.com/v2/mcp.
// The job-count tool is intentionally absent: it is excluded from skills (see rules/enrichlayer.mdc).
const TOOL_PARAMS = {
  enrich_company_profile: ["url", "categories", "funding_data", "exit_data", "acquisitions", "extra", "use_cache"],
  enrich_company_lookup: ["company_name", "company_domain", "company_location", "enrich_profile"],
  enrich_company_id_lookup: ["id"],
  enrich_company_picture: ["company_profile_url"],
  enrich_employee_list: ["url", "boolean_role_search", "coy_name_match", "country", "employment_status", "enrich_profiles", "page_size", "resolve_numeric_id", "sort_by", "use_cache"],
  enrich_employee_count: ["url", "at_date", "coy_name_match", "employment_status", "estimated_employee_count", "use_cache"],
  enrich_employee_search: ["company_profile_url", "keyword_boolean", "country", "enrich_profiles", "page_size", "resolve_numeric_id"],
  enrich_person_profile: ["profile_url", "twitter_profile_url", "facebook_profile_url", "extra", "personal_contact_number", "personal_email", "skills", "use_cache"],
  enrich_person_lookup: ["first_name", "company_domain", "last_name", "title", "location", "similarity_checks", "enrich_profile"],
  enrich_person_picture: ["person_profile_url"],
  enrich_role_lookup: ["company_name", "role", "enrich_profile"],
  enrich_reverse_email: ["email", "lookup_depth", "enrich_profile"],
  enrich_reverse_phone: ["phone_number"],
  enrich_work_email: ["profile_url", "callback_url"],
  enrich_personal_contact: ["profile_url", "twitter_profile_url", "facebook_profile_url", "page_size"],
  enrich_personal_email: ["profile_url", "twitter_profile_url", "facebook_profile_url", "email_validation", "page_size"],
  enrich_disposable_email: ["email"],
  enrich_company_search: ["country", "region", "city", "type", "follower_count_min", "follower_count_max", "name", "industry", "primary_industry", "specialities", "employee_count_category", "employee_count_min", "employee_count_max", "description", "founded_after_year", "founded_before_year", "funding_amount_min", "funding_amount_max", "funding_raised_after", "funding_raised_before", "page_size", "next_token", "enrich_profiles", "use_cache"],
  enrich_person_search: ["country", "first_name", "last_name", "education_field_of_study", "education_degree_name", "education_school_name", "education_school_profile_url", "current_role_title", "past_role_title", "current_role_before", "current_role_after", "current_company_profile_url", "past_company_profile_url", "current_job_description", "past_job_description", "current_company_name", "past_company_name", "groups", "languages", "region", "city", "headline", "summary", "industries", "interests", "skills", "page_size", "next_token"],
  enrich_job_profile: ["url"],
  enrich_job_search: ["search_id", "job_type", "experience_level", "when", "flexibility", "geo_id", "keyword"],
  enrich_school_profile: ["url", "use_cache", "live_fetch"],
  enrich_credit_balance: [],
};
const ALLOWED_TOKENS = new Set([...Object.keys(TOOL_PARAMS), "enrich_profile", "enrich_profiles"]);
const BANNED = ["crustdata", "proxycurl", "/home/elsg", "/v3/mcp", "webtraffic", "developerprofile", "careerinsight", "headcountgrowthmetrics", "isdecisionmaker", "gro-1482", "el-vps", "buzz", "slack", "loops"];
const REQUIRED_HEADINGS = ["## Inputs", "## Tools & Credit Budget", "## Workflow", "## Output Format", "## Error Handling"];
const BINARY_EXT = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico"]);

const errors = [];
const fail = (msg) => errors.push(msg);
const rel = (p) => relative(ROOT, p);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === ".git" || name === "node_modules") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    fail(`${rel(path)}: invalid JSON (${e.message})`);
    return null;
  }
}

// Returns top-level `name=` parameter names inside the call parentheses starting at `start`.
// The call ends only at the `)` that balances the opening parenthesis; quotes are respected and
// `<...>` placeholders (including nested ones) are skipped without ending the call, so a stray or
// nested `>` cannot hide later parameters.
function callParams(text, start) {
  const params = [];
  let depth = 0;
  let angle = 0;
  let quote = null;
  let token = "";
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { quote = c; token = ""; continue; }
    if (c === "<") { angle++; token = ""; continue; }
    if (c === ">") { if (angle > 0) angle--; token = ""; continue; }
    if ("([{".includes(c)) { depth++; token = ""; continue; }
    if (")]}".includes(c)) {
      if (depth === 0) { params.end = i; return params; }
      depth--; token = ""; continue;
    }
    if (c === "\n") angle = 0; // placeholders never span lines; a stray `<` cannot swallow the call
    if (angle > 0) { token = ""; continue; }
    if (c === "\n" && depth === 0 && text[i + 1] === "\n") { params.end = i; return params; }
    if (depth === 0 && /[A-Za-z0-9_]/.test(c)) { token += c; continue; }
    if (depth === 0 && c === "=" && token && text[i + 1] !== "=") params.push(token);
    token = "";
  }
  params.end = text.length;
  return params;
}

// 1. Skill structure.
const skillsDir = join(ROOT, "skills");
const slugs = readdirSync(skillsDir).filter((n) => statSync(join(skillsDir, n)).isDirectory()).sort();
if (slugs.length !== EXPECTED_SKILL_COUNT) fail(`expected ${EXPECTED_SKILL_COUNT} skills, found ${slugs.length}`);
for (const slug of slugs) {
  const base = join(skillsDir, slug);
  const skillPath = join(base, "SKILL.md");
  if (!existsSync(skillPath)) { fail(`${slug}: missing SKILL.md`); continue; }
  const md = readFileSync(skillPath, "utf8");
  const fm = md.match(/^---\n([\s\S]*?)\n---/);
  if (!fm) fail(`${slug}: SKILL.md missing YAML frontmatter`);
  else {
    const name = fm[1].match(/^name:\s*["']?([^"'\n]+?)["']?\s*$/m);
    if (!name || name[1] !== slug) fail(`${slug}: frontmatter name does not match directory`);
    const desc = fm[1].match(/^description:\s*(.*)$/m);
    if (!desc || !desc[1].trim() || desc[1].trim() === '""') fail(`${slug}: frontmatter description empty`);
  }
  for (const h of REQUIRED_HEADINGS) {
    if (!new RegExp(`^${h.replace(/[&]/g, "\\&")}\\s*$`, "m").test(md)) fail(`${slug}: SKILL.md missing heading "${h}"`);
  }
  if (!existsSync(join(base, "README.md"))) fail(`${slug}: missing README.md`);
  const evalsPath = join(base, "evals", "evals.json");
  if (!existsSync(evalsPath)) { fail(`${slug}: missing evals/evals.json`); continue; }
  const evals = readJson(evalsPath);
  const items = Array.isArray(evals) ? evals : evals?.evals;
  if (!Array.isArray(items) || items.length < 3) fail(`${slug}: evals.json needs >= 3 items`);
  else items.forEach((it, i) => {
    for (const k of ["id", "prompt", "expected_tools", "assertions"]) if (!(k in it)) fail(`${slug}: eval #${i} missing "${k}"`);
  });
}

// 2. Tool tokens and call parameters.
const scanFiles = [...walk(skillsDir), ...(existsSync(join(ROOT, "rules")) ? walk(join(ROOT, "rules")) : [])]
  .filter((p) => !BINARY_EXT.has(extname(p)));
for (const file of scanFiles) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/enrich_[a-z0-9_]+/g)) {
    if (!ALLOWED_TOKENS.has(m[0])) fail(`${rel(file)}: unknown, deprecated, or excluded tool token "${m[0]}"`);
  }
  if (!file.endsWith("SKILL.md")) continue;
  // Valid job_type values are hyphenated (`full-time`, `part-time`).
  for (const bad of ["full_time", "part_time"]) if (text.includes(bad)) fail(`${rel(file)}: invalid job_type value "${bad}" (use "${bad.replace("_", "-")}")`);
  for (const m of text.matchAll(/(enrich_[a-z0-9_]+)\(/g)) {
    const schema = TOOL_PARAMS[m[1]];
    if (!schema) continue;
    const params = callParams(text, m.index + m[0].length);
    for (const p of params) {
      if (!schema.includes(p)) fail(`${rel(file)}: ${m[1]}() uses unknown parameter "${p}"`);
    }
    // Without use_cache or estimated_employee_count the endpoint returns HTTP 400 on if-recent accounts.
    // Only use_cache="if-present" or estimated_employee_count="include" avoids it; use_cache="if-recent" alone does not.
    const raw = text.slice(m.index, params.end);
    if (m[1] === "enrich_employee_count" && !(
      (params.includes("use_cache") && /use_cache\s*=\s*["'`]?if-present/.test(raw)) ||
      (params.includes("estimated_employee_count") && /estimated_employee_count\s*=\s*["'`]?include/.test(raw))
    )) {
      fail(`${rel(file)}: enrich_employee_count() must set use_cache="if-present" or estimated_employee_count="include" to avoid HTTP 400`);
    }
    // Name-matched employee lists pull in unrelated same-name companies.
    if (m[1] === "enrich_employee_list" && params.includes("url") && !params.includes("coy_name_match")) {
      fail(`${rel(file)}: enrich_employee_list(url=...) must set coy_name_match`);
    }
  }
}

// 2b. TypeScript snippets must load under Node's built-in type stripping.
for (const file of scanFiles.filter((p) => /[/\\]snippets[/\\][^/\\]+\.ts$/.test(p))) {
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", "await import(process.argv[1])", pathToFileURL(file).href], { cwd: ROOT, encoding: "utf8" });
  if (res.status !== 0) fail(`${rel(file)}: failed to load with Node type stripping (exit ${res.status}):\n${res.stderr || res.stdout}`);
}

// 2c. Pi package manifest.
const pkgPath = join(ROOT, "package.json");
if (!existsSync(pkgPath)) fail("missing package.json");
else {
  const pkg = readJson(pkgPath);
  if (pkg) {
    if (pkg.name !== "@enrichlayer/skills") fail('package.json: name must be "@enrichlayer/skills"');
    if (pkg.version !== "1.0.0") fail('package.json: version must be "1.0.0"');
    if (!(Array.isArray(pkg.keywords) && pkg.keywords.includes("pi-package"))) fail('package.json: keywords must include "pi-package"');
    if (!(Array.isArray(pkg.pi?.skills) && pkg.pi.skills.includes("./skills"))) fail('package.json: pi.skills must include "./skills"');
  }
}

// 3. Manifests.
const manifestFiles = [".mcp.json", ".cursor-mcp.json"].map((f) => join(ROOT, f));
for (const d of [".claude-plugin", ".codex-plugin", ".cursor-plugin", ".grok-plugin", ".muse-plugin", ".agents/plugins"]) {
  const dir = join(ROOT, d);
  if (!existsSync(dir)) { fail(`missing ${d}/`); continue; }
  for (const f of readdirSync(dir)) if (f.endsWith(".json")) manifestFiles.push(join(dir, f));
}
for (const f of readdirSync(ROOT)) if (f.endsWith(".json") && !manifestFiles.includes(join(ROOT, f))) manifestFiles.push(join(ROOT, f));
for (const file of manifestFiles) {
  if (!existsSync(file)) { fail(`missing ${rel(file)}`); continue; }
  const json = readJson(file);
  if (!json) continue;
  const r = rel(file);
  if (r.endsWith("plugin.json") && json.version !== "1.0.0") fail(`${r}: version must be "1.0.0"`);
  const raw = JSON.stringify(json);
  for (const u of raw.matchAll(/"url":"([^"]+)"/g)) {
    if (/mcp/i.test(u[1]) && u[1] !== MCP_URL) fail(`${r}: MCP url must be ${MCP_URL}`);
  }
  if (json.mcpServers && typeof json.mcpServers === "object") {
    for (const [k, v] of Object.entries(json.mcpServers)) if (v.url !== MCP_URL) fail(`${r}: mcpServers.${k}.url must be ${MCP_URL}`);
  }
}
const muse = existsSync(join(ROOT, ".muse-plugin/plugin.json")) ? readJson(join(ROOT, ".muse-plugin/plugin.json")) : null;
const museIds = (muse?.capabilities?.skills ?? []).map((s) => s.id);
if (JSON.stringify([...museIds].sort()) !== JSON.stringify(slugs) || museIds.length !== slugs.length) {
  fail(".muse-plugin/plugin.json capabilities.skills does not match skill directories 1-to-1");
}
for (const s of muse?.capabilities?.skills ?? []) {
  if (s.path !== `skills/${s.id}/SKILL.md`) fail(`.muse-plugin/plugin.json: bad path for ${s.id}`);
}

// 4. Brand assets.
for (const a of ["assets/logo.png"]) {
  const p = join(ROOT, a);
  if (!existsSync(p) || statSync(p).size === 0) fail(`missing or empty ${a}`);
}

// 5. README links.
const readmePath = join(ROOT, "README.md");
const readme = existsSync(readmePath) ? readFileSync(readmePath, "utf8") : "";
for (const slug of slugs) if (!readme.includes(`(./skills/${slug}/)`)) fail(`README.md: missing link to ./skills/${slug}/`);
for (const m of readme.matchAll(/\]\(\.\/skills\/([^)]*)\)/g)) {
  if (!existsSync(join(skillsDir, m[1]))) fail(`README.md: broken link ./skills/${m[1]}`);
}

// 6. Public-safety scan.
const allFiles = walk(ROOT);
for (const file of allFiles) {
  const r = rel(file);
  if (r === SELF || BINARY_EXT.has(extname(file))) continue;
  const text = readFileSync(file, "utf8").toLowerCase();
  for (const word of BANNED) if (text.includes(word)) fail(`${r}: contains banned term "${word}"`);
  const ticket = text.match(/\b(?:gro|dev)-\d{3,}\b/i);
  if (ticket) fail(`${r}: contains internal ticket id "${ticket[0]}"`);
}

// 7. Bytecode and bundled tests.
for (const file of allFiles) if (file.endsWith(".pyc") || file.includes("__pycache__")) fail(`${rel(file)}: bytecode must not be committed`);
const test = spawnSync("python3", ["-m", "unittest", "skills/deal-war-room/scripts/test_war_room.py"], {
  cwd: ROOT,
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  encoding: "utf8",
});
if (test.status !== 0) fail(`deal-war-room unittest failed (exit ${test.status}):\n${test.stderr || test.stdout}`);

// 8. Snippet unit tests (mocked fetch, no credits).
const snippetTests = spawnSync(process.execPath, ["--test", "scripts/test-snippets.mjs"], { cwd: ROOT, encoding: "utf8" });
if (snippetTests.status !== 0) fail(`snippet tests failed (exit ${snippetTests.status}):\n${snippetTests.stdout}${snippetTests.stderr}`);

if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK: ${slugs.length} skills, ${manifestFiles.length} manifests, package.json, snippet strip-types, snippet unit tests, README links, public-safety scan, and deal-war-room tests passed.`);
