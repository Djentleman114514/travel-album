import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const homepage = join(root, "homepage");
const site = join(root, "site");

if (["sharp", "subset-font"].some(name => !existsSync(join(root, "node_modules", name)))) {
  execFileSync("npm", ["ci"], { cwd: root, stdio: "inherit" });
}
const { buildJourneys } = await import("./scripts/build-journeys.mjs");

rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
copyFileSync(join(homepage, "index.html"), join(site, "index.html"));
cpSync(join(homepage, "quiet"), join(site, "quiet"), { recursive: true });
await buildJourneys(root, site);
console.log(`Website built to ${site}`);
