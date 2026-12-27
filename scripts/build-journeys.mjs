import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { books, heroPhotos, sortJourneys } from "../homepage/books.js";
import { books as editions } from "../japan/src/books.js";

const hashBytes = buffer => createHash("sha256").update(buffer).digest("hex").slice(0, 8);

function writeHashedArt(site, stem, buffer) {
  const file = `${stem}.${hashBytes(buffer)}.webp`;
  writeFileSync(join(site, "art", file), buffer);
  return "/art/" + file;
}

function publishWebp(site, source, relative) {
  const bytes = readFileSync(join(source.root, relative));
  const publicPath = source.base + "/" + relative;
  const file = join(site, publicPath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  return `${publicPath}?v=${hashBytes(bytes)}`;
}

export function fonts(root, site) {
  const target = join(site, "quiet/fonts");
  mkdirSync(join(target, "files"), { recursive: true });
  for (const [family, styles] of [
    ["instrument-serif", ["latin-400", "latin-400-italic"]],
    ["inter-tight", ["latin-500"]],
    ["noto-serif-sc", ["600"]],
  ]) {
    const source = join(root, "node_modules/@fontsource", family);
    let css = styles.map(style => readFileSync(join(source, style + ".css"), "utf8")).join("\n");
    const rewritten = new Map();
    for (const [, file] of css.matchAll(/url\(\.\/(files\/[^)]+)\)/g)) {
      if (rewritten.has(file)) continue;
      const bytes = readFileSync(join(source, file));
      const hashed = file.replace(/(\.[^.]+)$/, `.${hashBytes(bytes)}$1`);
      writeFileSync(join(target, hashed), bytes);
      rewritten.set(file, hashed);
    }
    for (const [orig, hashed] of rewritten) {
      css = css.replaceAll(`url(./${orig})`, `url(./${hashed})`);
    }
    writeFileSync(join(target, family + ".css"), css);
    copyFileSync(join(source, "LICENSE"), join(target, family + "-LICENSE.txt"));
  }
}

// Publish only the covers and spreads the current manifest actually uses.
async function pagesFor(book, source, site) {
  const { edition } = source;
  const coverPath = cover => edition.chapters ? cover : "assets/pages/" + cover.file;
  const pages = [{ title: "封面", src: publishWebp(site, source, coverPath(edition.frontCover)) }];
  if (edition.chapters) {
    for (const { id, artwork, title } of edition.chapters) {
      const rel = artwork || "assets/spreads/" + id + ".png";
      if (rel.endsWith(".png")) {
        const buffer = await sharp(join(source.root, rel))
          .webp({ quality: 90, effort: 6 })
          .toBuffer();
        pages.push({ id, title, src: writeHashedArt(site, "japan-" + id, buffer) });
      } else {
        pages.push({ id, title, src: publishWebp(site, source, rel) });
      }
    }
  } else {
    const input = file => join(source.root, "assets/pages", file);
    for (const { id, title, left, right } of edition.spreads) {
      const buffer = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#000" } })
        .composite([{ input: input(left.file), left: 0, top: 0 }, { input: input(right.file), left: 768, top: 0 }])
        .webp({ quality: 90, effort: 6 })
        .toBuffer();
      pages.push({ id, title, src: writeHashedArt(site, id, buffer) });
    }
  }

  pages.push({ title: "封底", src: publishWebp(site, source, coverPath(edition.backCover)) });
  await Promise.all(pages.map(async (page, i) => {
    const sourcePath = join(site, page.src.split("?")[0]);
    const [mobileBuffer, thumbBuffer] = await Promise.all([
      sharp(sourcePath).resize({ height: 640 }).webp({ quality: 88, effort: 6 }).toBuffer(),
      sharp(sourcePath).resize({ height: 360 }).webp({ quality: 83, effort: 4 }).toBuffer(),
    ]);
    page.mobile = writeHashedArt(site, `${book.slug}-${i}-m`, mobileBuffer);
    page.thumb = writeHashedArt(site, `${book.slug}-${i}-t`, thumbBuffer);
  }));
  return pages;
}

// Compute hashes bottom-up from leaf modules to entry HTML so nested edits invalidate every ancestor.
export function versionQuietBundle(site, routes) {
  const quietDir = join(site, "quiet");
  const jsFiles = new Set(readdirSync(quietDir).filter(name => name.endsWith(".js")));
  const cssHashes = new Map();
  for (const name of readdirSync(quietDir)) {
    if (name.endsWith(".css")) {
      cssHashes.set(name, hashBytes(readFileSync(join(quietDir, name))));
    }
  }

  const jsHashes = new Map();
  const visiting = new Set();
  const importPattern = /from\s+"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"/g;

  function finalizeJs(name) {
    if (jsHashes.has(name)) return jsHashes.get(name);
    if (visiting.has(name)) throw new Error("Circular module dependency in quiet/: " + name);
    visiting.add(name);
    const file = join(quietDir, name);
    const source = readFileSync(file, "utf8");
    for (const [, dep] of source.matchAll(importPattern)) {
      if (jsFiles.has(dep)) finalizeJs(dep);
    }
    const updated = source.replace(importPattern, (match, dep) =>
      jsHashes.has(dep) ? `from "./${dep}?v=${jsHashes.get(dep)}"` : match);
    if (updated !== source) writeFileSync(file, updated);
    const finalHash = hashBytes(Buffer.from(updated, "utf8"));
    visiting.delete(name);
    jsHashes.set(name, finalHash);
    return finalHash;
  }

  for (const name of jsFiles) finalizeJs(name);

  const fontHashes = new Map();
  for (const name of readdirSync(join(quietDir, "fonts"))) {
    if (name.endsWith(".css")) {
      fontHashes.set(name, hashBytes(readFileSync(join(quietDir, "fonts", name))));
    }
  }

  const html = readFileSync(join(site, "index.html"), "utf8")
    .replace(/\/quiet\/([a-z-]+\.(?:css|js))(?:\?v=[0-9a-f]+)?/g, (match, name) => {
      const h = jsHashes.get(name) || cssHashes.get(name);
      return h ? `/quiet/${name}?v=${h}` : match;
    })
    .replace(/\/quiet\/fonts\/([a-z-]+\.css)(?:\?v=[0-9a-f]+)?/g, (match, name) =>
      fontHashes.has(name) ? `/quiet/fonts/${name}?v=${fontHashes.get(name)}` : match);

  writeFileSync(join(site, "index.html"), html);
  for (const route of routes) {
    mkdirSync(join(site, route), { recursive: true });
    writeFileSync(join(site, route, "index.html"), html);
  }
}

export async function buildJourneys(root, site) {
  fonts(root, site);
  mkdirSync(join(site, "art"));
  const context = { window: {} };
  runInNewContext(readFileSync(join(root, "singapore/book-data.js"), "utf8"), context);
  const sources = {
    japan: { root: join(root, "japan/public"), base: "/japan-book-art-edition/dist", edition: editions[0] },
    singapore: { root: join(root, "singapore"), base: "/albums/singapore", edition: context.window.PHOTOBOOK },
  };
  const albums = [];
  const routes = ["about", "journeys"];
  for (const book of sortJourneys(books)) {
    const source = sources[book.slug];
    const pages = await pagesFor(book, source, site);
    const feature = pages.findIndex(page => page.id === book.feature);
    if (feature < 1) throw new Error("Missing feature spread for " + book.slug);
    const path = "/journeys/" + book.slug + "/";
    albums.push({ ...book, feature, pages, path, subtitle: source.edition.title, count: pages.length - 2 });
    routes.push(path, path + "view");
    // Old bookmarks lead straight to the shared viewer.
    writeFileSync(join(site, source.base, "index.html"),
      `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${book.reader}"><a href="${book.reader}">打开相册</a>\n`);
  }
  const destinations = albums.map(({ id, reader }) => [id, reader]);
  writeFileSync(join(site, "book.html"), `<!doctype html><meta charset="utf-8">
<a href="/#journeys">返回旅程</a>
<script>
  const albums = new Map(${JSON.stringify(destinations)});
  const id = new URLSearchParams(location.search).get("book");
  location.replace(albums.get(id) || "/#journeys");
</script>\n`);
  const heroSlides = await Promise.all(heroPhotos.map(async ({ id, album }) => {
    const bytes = readFileSync(join(root, "homepage/hero", id + ".webp"));
    const mobileBuffer = await sharp(bytes).resize({ height: 640 }).webp({ quality: 88, effort: 6 }).toBuffer();
    return {
      id,
      album,
      src: writeHashedArt(site, "hero-" + id, bytes),
      mobile: writeHashedArt(site, `hero-${id}-m`, mobileBuffer),
    };
  }));
  writeFileSync(
    join(site, "quiet/catalog.js"),
    `export const albums = ${JSON.stringify(albums)};\nexport const heroSlides = ${JSON.stringify(heroSlides)};\n`,
  );
  versionQuietBundle(site, routes);
}
