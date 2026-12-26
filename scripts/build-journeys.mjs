import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { books } from "../homepage/books.js";
import { books as editions } from "../japan/src/books.js";

function fonts(root, site) {
  const target = join(site, "quiet/fonts");
  mkdirSync(join(target, "files"), { recursive: true });
  for (const [family, styles] of [
    ["instrument-serif", ["latin-400", "latin-400-italic"]],
    ["inter-tight", ["latin-500"]],
    ["noto-serif-sc", ["600"]],
  ]) {
    const source = join(root, "node_modules/@fontsource", family);
    const css = styles.map(style => readFileSync(join(source, style + ".css"), "utf8")).join("\n");
    for (const [, file] of css.matchAll(/url\(\.\/(files\/[^)]+)\)/g)) {
      copyFileSync(join(source, file), join(target, file));
    }
    writeFileSync(join(target, family + ".css"), css);
    copyFileSync(join(source, "LICENSE"), join(target, family + "-LICENSE.txt"));
  }
}

// Use the reader manifests exclusively. Unreferenced drafts may share a filename stem.
async function pagesFor(book, edition, site) {
  const base = "/" + dirname(book.reader);
  const pages = [{ title: "封面", src: "/" + book.cover }];
  if (book.slug === "japan") {
    for (const { id, artwork, title } of edition.chapters) {
      pages.push({ id, title, src: base + "/" + (artwork || "assets/spreads/" + id + ".png") });
    }
    pages.push({ title: "封底", src: base + "/" + edition.pages.at(-1) });
  } else {
    for (const { id, title, left, right } of edition.spreads) {
      const src = "/art/" + id + ".webp";
      const input = file => join(site, base, "assets/pages", file);
      await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#000" } })
        .composite([{ input: input(left.file), left: 0, top: 0 }, { input: input(right.file), left: 768, top: 0 }])
        .webp({ lossless: true, effort: 2 }).toFile(join(site, src));
      pages.push({ id, title, src });
    }
    pages.push({ title: "封底", src: base + "/assets/pages/" + edition.backCover.file });
  }
  for (const [i, page] of pages.entries()) {
    page.thumb = "/art/" + book.slug + "-" + i + ".webp";
    await sharp(join(site, page.src)).resize({ height: 360 }).webp({ quality: 83 }).toFile(join(site, page.thumb));
  }
  return pages;
}

export async function buildJourneys(root, site) {
  fonts(root, site);
  mkdirSync(join(site, "art"));
  const context = { window: {} };
  runInNewContext(readFileSync(join(root, "singapore/book-data.js"), "utf8"), context);
  const data = { japan: editions[0], singapore: context.window.PHOTOBOOK };
  const albums = [];
  const routes = ["about", "journeys"];
  for (const book of books.filter(book => book.slug)) {
    const edition = data[book.slug];
    const pages = await pagesFor(book, edition, site);
    const feature = pages.findIndex(page => page.id === book.feature);
    if (feature < 1) throw new Error("Missing feature spread for " + book.slug);
    const path = "/journeys/" + book.slug + "/";
    albums.push({ ...book, feature, pages, path, subtitle: edition.title, count: pages.length - 2 });
    routes.push(path, path + "view");
  }
  writeFileSync(join(site, "quiet/catalog.js"), "export const albums = " + JSON.stringify(albums) + ";\n");
  for (const route of routes) {
    mkdirSync(join(site, route), { recursive: true });
    copyFileSync(join(site, "index.html"), join(site, route, "index.html"));
  }
}
