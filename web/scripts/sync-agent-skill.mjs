import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// The web docs and playground copy the canonical skill from docs/skill.md.
// This script keeps the checked-in generated module and the raw download in
// sync without adding a dependency or a server endpoint.
const webDir = path.resolve(import.meta.dirname, "..");
const skillPath = path.resolve(webDir, "..", "docs", "skill.md");
const generatedDir = path.join(webDir, "src", "lib");
const generatedPath = path.join(generatedDir, "generated-agent-skill.ts");
const publicDir = path.join(webDir, "public");
const rawPath = path.join(publicDir, "agent-skill.md");

const EXAMPLE_CONFIG = [
  { id: "js-ts", label: "JavaScript / TypeScript", heading: "4.1 JavaScript / TypeScript — typed fetch with timeout" },
  { id: "react-next", label: "React / Next.js", heading: "4.4 React / Next.js client component" },
  { id: "react-native-expo", label: "React Native / Expo", heading: "4.5 React Native / Expo" },
  { id: "nestjs-node", label: "NestJS / Node", heading: "4.6 NestJS / Node backend" },
  { id: "react-native-maps", label: "React Native · react-native-maps", heading: "React Native — `react-native-maps`" },
  { id: "react-native-maplibre", label: "React Native · MapLibre", heading: "React Native — MapLibre" },
  { id: "flutter", label: "Flutter", heading: "Flutter" },
  { id: "nextjs-maplibre", label: "Next.js · MapLibre GL", heading: "Next.js / React with MapLibre GL" },
  { id: "vue-maplibre", label: "Vue 3 · MapLibre GL", heading: "Vue 3 with MapLibre GL" },
];

if (!existsSync(skillPath)) {
  throw new Error(`Missing canonical skill: ${skillPath}`);
}

const markdown = readFileSync(skillPath, "utf8");

if (/(?:sk|pk)_live_[A-Za-z0-9]{16,}/.test(markdown)) {
  throw new Error("docs/skill.md contains a literal live API key; the copyable skill must use placeholders only.");
}

const wanted = new Map(EXAMPLE_CONFIG.map((item) => [item.heading, item]));
const examples = [];
let heading = "";
let inFence = false;
let fenceLanguage = "";
let fenceLines = [];

function captureFence() {
  const config = wanted.get(heading);
  if (!config || examples.some((example) => example.id === config.id)) return;
  const code = fenceLines.join("\n").trimEnd();
  if (!code) throw new Error(`Empty code block for skill example: ${config.heading}`);
  examples.push({
    id: config.id,
    label: config.label,
    language: fenceLanguage || "text",
    code,
  });
}

for (const line of markdown.split(/\r?\n/)) {
  if (inFence) {
    if (/^```\s*$/.test(line)) {
      captureFence();
      inFence = false;
      fenceLanguage = "";
      fenceLines = [];
    } else {
      fenceLines.push(line);
    }
    continue;
  }

  const headingMatch = /^###\s+(.+?)\s*$/.exec(line);
  if (headingMatch) {
    heading = headingMatch[1];
    continue;
  }

  const fenceMatch = /^```([A-Za-z0-9_-]*)\s*$/.exec(line);
  if (fenceMatch) {
    inFence = true;
    fenceLanguage = fenceMatch[1];
    fenceLines = [];
  }
}

const missing = EXAMPLE_CONFIG.filter((item) => !examples.some((example) => example.id === item.id));
if (missing.length) {
  throw new Error(`Missing code blocks in docs/skill.md for: ${missing.map((item) => item.heading).join(", ")}`);
}

const orderedExamples = EXAMPLE_CONFIG.map((config) => examples.find((example) => example.id === config.id));
const output = `// Generated from docs/skill.md by web/scripts/sync-agent-skill.mjs. Do not edit.\n\nexport const AGENT_SKILL_MARKDOWN = ${JSON.stringify(markdown)};\n\nexport interface AgentSkillExample {\n  id: string;\n  label: string;\n  language: string;\n  code: string;\n}\n\nexport const AGENT_SKILL_EXAMPLES: readonly AgentSkillExample[] = ${JSON.stringify(orderedExamples, null, 2)};\n`;

const checkOnly = process.argv.includes("--check");
if (checkOnly) {
  if (!existsSync(generatedPath) || readFileSync(generatedPath, "utf8") !== output) {
    throw new Error("Generated agent skill files are stale. Run: npm run sync:agent-skill");
  }
  if (!existsSync(rawPath) || readFileSync(rawPath, "utf8") !== markdown) {
    throw new Error("Raw agent skill download is stale. Run: npm run sync:agent-skill");
  }
  console.log("Agent skill generated files are current.");
} else {
  mkdirSync(generatedDir, { recursive: true });
  mkdirSync(publicDir, { recursive: true });
  writeFileSync(generatedPath, output);
  writeFileSync(rawPath, markdown);
  console.log(`Synced docs/skill.md into ${path.relative(webDir, generatedPath)} and ${path.relative(webDir, rawPath)}.`);
}
