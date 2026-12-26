import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = dirname(fileURLToPath(import.meta.url));
const homepage = join(root, "homepage");
const japan = join(root, "japan");
const singapore = join(root, "singapore");
const site = join(root, "site");

if (!existsSync(join(root, "node_modules/sharp"))) {
  execFileSync("npm", ["ci"], { cwd: root, stdio: "inherit" });
}
const { buildJourneys } = await import("./scripts/build-journeys.mjs");

rmSync(site, { recursive: true, force: true });
if (!existsSync(join(japan, "node_modules", "vite"))) {
  execFileSync("npm", ["ci"], { cwd: japan, stdio: "inherit" });
}
execFileSync("npm", ["run", "build"], { cwd: japan, stdio: "inherit" });

mkdirSync(site, { recursive: true });
for (const file of [
  "index.html",
  "shelf-order.js",
  "books.js",
  "book.html",
  "book.js",
  "book.css",
]) {
  copyFileSync(join(homepage, file), join(site, file));
}

const albumOutput = join(site, "japan-book-art-edition", "dist");
mkdirSync(dirname(albumOutput), { recursive: true });
const readerOptions = {
  recursive: true,
  filter: path => !["originals", "photo-gallery.css", "photo-gallery.js"].includes(basename(path)),
};
cpSync(join(japan, "dist"), albumOutput, readerOptions);
cpSync(singapore, join(site, "albums", "singapore"), readerOptions);
cpSync(join(homepage, "quiet"), join(site, "quiet"), { recursive: true });
await buildJourneys(root, site);
console.log(`Website built to ${site}`);
