import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

// The all-in-one server mounts Next's static export with express.static before
// its explicit page handlers. Express redirects extensionless URLs such as
// /components to /components/, so each top-level page also needs a directory
// index alongside the emitted <route>.html file.
const routes = ["docs", "components", "playground", "portal"];
const outDir = path.resolve(process.cwd(), "out");

for (const route of routes) {
  const source = path.join(outDir, `${route}.html`);
  if (!existsSync(source)) {
    throw new Error(`Missing static export: ${source}`);
  }

  const targetDir = path.join(outDir, route);
  mkdirSync(targetDir, { recursive: true });
  copyFileSync(source, path.join(targetDir, "index.html"));
}
