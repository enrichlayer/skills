#!/usr/bin/env node
// Zero-dependency validator for the Enrich Layer skills repository (Node >= 22.18).
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SELF = "scripts/validate.mjs";
const MCP_URL = "https://mcp.enrichlayer.com/mcp";
const EXPECTED_SKILL_COUNT = 59;
const VERSION = "1.1.0";

// Exact MCP parameter schema of the 10 v3 tools on https://mcp.enrichlayer.com/mcp (MCP server 0.8.0).
const SECTION = ["include", "exclude"];
const TOOL_PARAMS = {
  enrichlayer_people_profile_enrich: ["profile", "personId", "email", "twitter", "facebook", "github", "socialLink", "phoneNumber", "personalEmail", "workEmail", "careerInsight", "developerProfile", "activities", "maxAgeSeconds"],
  enrichlayer_company_enrich: ["url", "funding", "exits", "acquisitions", "extra", "activities", "maxAgeSeconds"],
  enrichlayer_people_search: ["filters", "exclude", "pageSize", "nextToken"],
  enrichlayer_credits_check: [],
  enrichlayer_company_posts: ["url", "page", "pageSize"],
  enrichlayer_company_search: ["q"],
  enrichlayer_company_logo_search: ["q"],
  enrichlayer_work_contact_find: ["full_name", "first_name", "last_name", "domain", "limit"],
  enrichlayer_contact_validate: ["email"],
  enrichlayer_results_more: ["cursor"],
};
// Fields that `filters` and `exclude` of enrichlayer_people_search accept (null: a value, not an object).
const SEARCH_FIELDS = {"filters": {"firstName": null, "lastName": null, "headline": null, "about": null, "industries": null, "interests": null, "languages": null, "groups": null, "skills": null, "profileUrl": null, "location": {"countryCode": null, "region": null, "city": null}, "followerCount": {"min": null, "max": null}, "education": {"fieldOfStudy": null, "degreeName": null, "school": {"name": null, "profileUrl": null}}, "currentRole": {"title": null, "description": null, "startDate": {"after": null, "before": null}, "company": {"name": null, "profileUrl": null, "domain": null, "description": null, "specialties": null, "industry": null, "primaryIndustry": null, "companyType": null, "location": {"countryCode": null, "region": null, "city": null}, "employeeCount": {"min": null, "max": null}, "followerCount": {"min": null, "max": null}, "foundedYear": {"min": null, "max": null}, "fundingRound": {"amount": {"min": null, "max": null}, "announcedDate": {"after": null, "before": null}}}}, "pastRole": {"title": null, "description": null, "company": {"name": null, "profileUrl": null}}}, "exclude": {"profileUrl": null, "personId": null, "location": {"countryCode": null, "region": null, "city": null}, "languages": null, "education": {"school": {"profileUrl": null}}, "currentRole": {"company": {"profileUrl": null, "domain": null, "companyType": null, "location": {"countryCode": null, "region": null, "city": null}}}, "pastRole": {"company": {"profileUrl": null}}}};
// Parameters that take "include" or "exclude".
const SECTION_PARAMS = new Set(["socialLink", "phoneNumber", "personalEmail", "workEmail", "careerInsight", "developerProfile", "activities", "funding", "exits", "acquisitions", "extra"]);
const TOOL_NAMES = Object.keys(TOOL_PARAMS);
const TOOL_CALL = new RegExp(`\\b(${TOOL_NAMES.join("|")})\\(`, "g");
const BANNED = ["crustdata", "proxycurl", "/home/elsg", "/v3/mcp", "gro-1482", "el-vps", "buzz", "slack", "loops"];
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
    // Claude rejects a plugin whose skill description contains an XML-like tag.
    if (desc && /<[^<>]*>/.test(desc[1])) fail(`${slug}: frontmatter description contains an XML-like tag (use [placeholder])`);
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
    for (const t of it.expected_tools ?? []) if (!Object.hasOwn(TOOL_PARAMS, t)) fail(`${slug}: eval #${i} expects unknown tool "${t}"`);
  });
}

// Returns the JSON object that starts at `start`, or null when it does not parse.
function jsonAt(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) {
      try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

function checkSearchFields(value, fields, path, where) {
  for (const [key, inner] of Object.entries(value)) {
    if (!Object.hasOwn(fields, key)) fail(`${where}: enrichlayer_people_search has no field "${path}.${key}"`);
    else if (fields[key] && (typeof inner !== "object" || Array.isArray(inner))) fail(`${where}: enrichlayer_people_search field "${path}.${key}" takes an object`);
    else if (fields[key]) checkSearchFields(inner, fields[key], `${path}.${key}`, where);
  }
}

// 2. Tool tokens and call parameters.
const scanFiles = [...walk(skillsDir), ...(existsSync(join(ROOT, "rules")) ? walk(join(ROOT, "rules")) : [])]
  .filter((p) => !BINARY_EXT.has(extname(p)));
for (const file of scanFiles) {
  const text = readFileSync(file, "utf8");
  // v2 tools are refused by the v3 server: no enrich_* tool name may remain.
  for (const m of text.matchAll(/\benrich_[a-z0-9_]+/g)) fail(`${rel(file)}: v2 tool token "${m[0]}" (use the v3 tools)`);
  if (!file.endsWith("SKILL.md") && !file.endsWith(".mdc")) continue;
  for (const m of text.matchAll(/\b(filters|exclude)=(?=\{)/g)) {
    const value = jsonAt(text, m.index + m[0].length);
    if (!value) fail(`${rel(file)}: ${m[1]}= is not valid JSON`);
    else checkSearchFields(value, SEARCH_FIELDS[m[1]], m[1], rel(file));
  }
  for (const m of text.matchAll(/\bpageSize=(\d+)/g)) {
    const isSearch = text.lastIndexOf("enrichlayer_people_search(", m.index) > text.lastIndexOf("enrichlayer_company_posts(", m.index);
    if (isSearch && text.slice(0, m.index).endsWith("}, ") && Number(m[1]) > 25) fail(`${rel(file)}: enrichlayer_people_search() pageSize must be 0-25`);
  }
  for (const m of text.matchAll(TOOL_CALL)) {
    const schema = TOOL_PARAMS[m[1]];
    const params = callParams(text, m.index + m[0].length);
    const raw = text.slice(m.index, params.end);
    for (const p of params) {
      if (!schema.includes(p)) fail(`${rel(file)}: ${m[1]}() uses unknown parameter "${p}"`);
      if (SECTION_PARAMS.has(p)) {
        const v = raw.match(new RegExp(`\\b${p}\\s*=\\s*["'\`]?([A-Za-z<]+)`));
        if (v && !v[1].startsWith("<") && !SECTION.includes(v[1])) fail(`${rel(file)}: ${m[1]}(${p}=...) must be "include" or "exclude"`);
      }
    }
    const identifiers = ["profile", "personId", "email", "twitter", "facebook", "github"].filter((p) => params.includes(p));
    if (m[1] === "enrichlayer_people_profile_enrich" && identifiers.length > 1) fail(`${rel(file)}: enrichlayer_people_profile_enrich() takes exactly one identifier, got ${identifiers.join(", ")}`);
    if (m[1] === "enrichlayer_company_posts" && /pageSize\s*=\s*(\d+)/.test(raw) && Number(raw.match(/pageSize\s*=\s*(\d+)/)[1]) > 100) fail(`${rel(file)}: enrichlayer_company_posts() pageSize must be 1-100`);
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
    if (pkg.version !== VERSION) fail(`package.json: version must be "${VERSION}"`);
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
  if (r.endsWith("plugin.json") && json.version !== VERSION) fail(`${r}: version must be "${VERSION}"`);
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
