import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { books, heroPhotos, sortJourneys } from "../homepage/books.js";
import { books as editions } from "../japan/src/books.js";

const hashBytes = buffer => createHash("sha256").update(buffer).digest("hex").slice(0, 8);
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

function resolveInside(rootDir, relPath, label) {
  if (typeof relPath !== "string" || !relPath.trim()) {
    throw new Error(`Missing file path for ${label}`);
  }
  const base = resolve(rootDir);
  const full = resolve(base, relPath);
  if (full !== base && !full.startsWith(base + sep)) {
    throw new Error(`Path escapes album root for ${label}: ${relPath}`);
  }
  return full;
}

async function publishStandardAsset(site, rootDir, relPath, stem, expectedSize, label) {
  const fullPath = resolveInside(rootDir, relPath, label);
  const bytes = readFileSync(fullPath);
  const meta = await sharp(bytes).metadata();
  const [expectedW, expectedH] = expectedSize;
  if (meta.width !== expectedW || meta.height !== expectedH) {
    throw new Error(`${label} must be ${expectedW}x${expectedH}, got ${meta.width}x${meta.height}`);
  }
  const cleanWebp = relPath.toLowerCase().endsWith(".webp") && !meta.exif && !meta.xmp && !meta.iptc;
  const output = cleanWebp
    ? bytes
    : await sharp(bytes).webp({ quality: 90, effort: 6 }).toBuffer();
  return writeHashedArt(site, stem, output);
}

async function publishHeroAsset(site, rootDir, relPath, id, album, label) {
  const fullPath = resolveInside(rootDir, relPath, label);
  const bytes = readFileSync(fullPath);
  const meta = await sharp(bytes).metadata();
  if (!meta.width || !meta.height || meta.width <= meta.height) {
    throw new Error(`${label} must be landscape, got ${meta.width}x${meta.height}`);
  }
  const cleanWebp = relPath.toLowerCase().endsWith(".webp") && !meta.exif && !meta.xmp && !meta.iptc;
  const desktop = cleanWebp
    ? bytes
    : await sharp(bytes).webp({ quality: 90, effort: 6 }).toBuffer();
  const mobile = await sharp(desktop).resize({ height: 640 }).webp({ quality: 88, effort: 6 }).toBuffer();
  return {
    id,
    album,
    src: writeHashedArt(site, "hero-" + id, desktop),
    mobile: writeHashedArt(site, `hero-${id}-m`, mobile),
  };
}

function loadStandardAlbum(albumsDir, folder) {
  const albumRoot = join(albumsDir, folder);
  const manifestPath = join(albumRoot, "album.json");
  if (!existsSync(manifestPath)) return null;
  const raw = JSON.parse(readFileSync(manifestPath, "utf8"));
  const slug = raw.slug || folder;
  const id = raw.id || slug;
  if (!SLUG_RE.test(slug)) throw new Error(`Invalid album slug "${slug}" in ${manifestPath}`);
  if (!SLUG_RE.test(id)) throw new Error(`Invalid album id "${id}" in ${manifestPath}`);
  for (const field of ["title", "zh", "subtitle", "accent", "frontCover"]) {
    if (typeof raw[field] !== "string" || !raw[field].trim()) {
      throw new Error(`Missing "${field}" in ${manifestPath}`);
    }
  }
  if (raw.backCover !== undefined && (typeof raw.backCover !== "string" || !raw.backCover.trim())) {
    throw new Error(`Invalid "backCover" in ${manifestPath}`);
  }
  if (raw.intro !== undefined && typeof raw.intro !== "string") {
    throw new Error(`Invalid "intro" in ${manifestPath}`);
  }
  if (!Array.isArray(raw.spreads) || raw.spreads.length === 0) {
    throw new Error(`Album "${slug}" must define at least one spread in ${manifestPath}`);
  }
  const seenIds = new Set();
  const spreads = raw.spreads.map((spread, index) => {
    if (!spread || typeof spread.id !== "string" || !spread.id.trim()) {
      throw new Error(`Spread #${index + 1} in ${manifestPath} is missing "id"`);
    }
    if (seenIds.has(spread.id)) {
      throw new Error(`Duplicate spread id "${spread.id}" in ${manifestPath}`);
    }
    seenIds.add(spread.id);
    if (typeof spread.title !== "string" || !spread.title.trim()) {
      throw new Error(`Spread "${spread.id}" in ${manifestPath} is missing "title"`);
    }
    const file = spread.file || spread.artwork;
    if (typeof file !== "string" || !file.trim()) {
      throw new Error(`Spread "${spread.id}" in ${manifestPath} is missing "file"`);
    }
    return { id: spread.id, title: spread.title, file };
  });
  const feature = raw.feature || spreads[0].id;
  if (!seenIds.has(feature)) {
    throw new Error(`Feature spread "${feature}" not found in ${manifestPath}`);
  }
  const heroPhotos = [];
  if (raw.heroPhotos !== undefined) {
    if (!Array.isArray(raw.heroPhotos)) {
      throw new Error(`"heroPhotos" in ${manifestPath} must be an array`);
    }
    const seenHeroIds = new Set();
    for (const [index, item] of raw.heroPhotos.entries()) {
      const file = typeof item === "string" ? item : item?.file;
      if (typeof file !== "string" || !file.trim()) {
        throw new Error(`Hero photo #${index + 1} in ${manifestPath} is missing "file"`);
      }
      const stem = file.split("/").at(-1).replace(/\.[^.]+$/, "");
      const heroId = typeof item === "object" && typeof item?.id === "string" && item.id.trim()
        ? item.id.trim()
        : `${slug}-${stem}`;
      if (!SLUG_RE.test(heroId)) {
        throw new Error(`Invalid hero photo id "${heroId}" in ${manifestPath}`);
      }
      if (seenHeroIds.has(heroId)) {
        throw new Error(`Duplicate hero photo id "${heroId}" in ${manifestPath}`);
      }
      seenHeroIds.add(heroId);
      heroPhotos.push({ id: heroId, file });
    }
  }
  const book = {
    id,
    order: raw.order,
    title: raw.title,
    slug,
    zh: raw.zh,
    year: raw.year ?? 2026,
    accent: raw.accent,
    feature,
    intro: typeof raw.intro === "string" ? raw.intro.trim() : "",
    reader: `/journeys/${slug}/view/`,
    pageCount: spreads.length * 2 + 1 + (raw.backCover ? 1 : 0),
  };
  if (typeof raw.introPhoto === "string" && raw.introPhoto.trim()) {
    book.introPhoto = raw.introPhoto.trim();
  }
  if (typeof raw.featurePosition === "string" && raw.featurePosition.trim()) {
    book.featurePosition = raw.featurePosition.trim();
  }
  if (typeof raw.surface === "string" && raw.surface.trim()) {
    book.surface = raw.surface.trim();
  }
  return {
    book,
    source: {
      kind: "standard",
      root: albumRoot,
      edition: {
        title: raw.subtitle,
        frontCover: raw.frontCover,
        backCover: raw.backCover || null,
        spreads,
        heroPhotos,
      },
    },
  };
}

export function discoverAlbums(root) {
  const context = { window: {} };
  runInNewContext(readFileSync(join(root, "singapore/book-data.js"), "utf8"), context);
  const legacySources = {
    japan: {
      kind: "legacy-japan",
      root: join(root, "japan/public"),
      base: "/japan-book-art-edition/dist",
      edition: editions[0],
    },
    singapore: {
      kind: "legacy-singapore",
      root: join(root, "singapore"),
      base: "/albums/singapore",
      edition: context.window.PHOTOBOOK,
    },
  };

  const entries = [];
  for (const book of sortJourneys(books)) {
    const source = legacySources[book.slug];
    if (!source) throw new Error(`Missing album source mapping for "${book.slug}"`);
    entries.push({ book: { ...book, year: book.year ?? 2026 }, source });
  }

  const albumsDir = join(root, "albums");
  if (existsSync(albumsDir)) {
    const dirs = readdirSync(albumsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
    for (const folder of dirs) {
      const loaded = loadStandardAlbum(albumsDir, folder);
      if (loaded) entries.push(loaded);
    }
  }

  const bySlug = new Map();
  const byId = new Set();
  for (const entry of entries) {
    if (bySlug.has(entry.book.slug)) {
      throw new Error(`Duplicate album slug "${entry.book.slug}"`);
    }
    if (byId.has(entry.book.id)) {
      throw new Error(`Duplicate album id "${entry.book.id}"`);
    }
    bySlug.set(entry.book.slug, entry);
    byId.add(entry.book.id);
  }

  return sortJourneys(entries.map(entry => entry.book)).map(book => bySlug.get(book.slug));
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
  const pages = [];

  if (source.kind === "standard") {
    const frontSrc = await publishStandardAsset(
      site, source.root, edition.frontCover, `${book.slug}-cover`, [768, 1024], `${book.slug} frontCover`,
    );
    pages.push({ title: "封面", src: frontSrc });
    for (const { id, title, file } of edition.spreads) {
      const src = await publishStandardAsset(
        site, source.root, file, `${book.slug}-${id}`, [1536, 1024], `${book.slug} spread ${id}`,
      );
      pages.push({ id, title, src });
    }
    if (edition.backCover) {
      const backSrc = await publishStandardAsset(
        site, source.root, edition.backCover, `${book.slug}-back`, [768, 1024], `${book.slug} backCover`,
      );
      pages.push({ title: "封底", src: backSrc });
    }
  } else {
    const coverPath = cover => edition.chapters ? cover : "assets/pages/" + cover.file;
    pages.push({ title: "封面", src: publishWebp(site, source, coverPath(edition.frontCover)) });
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
  }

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
  mkdirSync(join(site, "art"), { recursive: true });
  const entries = discoverAlbums(root);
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
  const albums = [];
  const routes = ["about", "journeys"];
  for (const { book, source } of entries) {
    const pages = await pagesFor(book, source, site);
    const feature = pages.findIndex(page => page.id === book.feature);
    if (feature < 1) throw new Error("Missing feature spread for " + book.slug);
    const path = "/journeys/" + book.slug + "/";
    const cover = book.cover || pages[0].src.split("?")[0].replace(/^\//, "");
    const count = pages.filter(page => Boolean(page.id)).length;
    const hasBackCover = pages.length > count + 1;
    const pageCount = count * 2 + 1 + (hasBackCover ? 1 : 0);
    const albumHeroSlides = source.kind === "standard" && source.edition.heroPhotos?.length
      ? await Promise.all(source.edition.heroPhotos.map(({ id, file }) =>
        publishHeroAsset(site, source.root, file, id, book.slug, `${book.slug} heroPhoto ${id}`)))
      : [];
    const seenHeroIds = new Set(albumHeroSlides.map(slide => slide.id));
    for (const slide of heroSlides) {
      if (slide.album === book.slug && !seenHeroIds.has(slide.id)) {
        albumHeroSlides.push(slide);
        seenHeroIds.add(slide.id);
      }
    }
    albums.push({
      ...book,
      cover,
      pageCount,
      feature,
      pages,
      heroSlides: albumHeroSlides,
      path,
      subtitle: source.edition.title,
      count,
    });
    routes.push(path, path + "view");
    // Old bookmarks lead straight to the shared viewer.
    if (source.base) {
      writeFileSync(join(site, source.base, "index.html"),
        `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${book.reader}"><a href="${book.reader}">打开相册</a>\n`);
    }
  }
  const destinations = albums.map(({ id, reader }) => [id, reader]);
  writeFileSync(join(site, "book.html"), `<!doctype html><meta charset="utf-8">
<a href="/#journeys">返回旅程</a>
<script>
  const albums = new Map(${JSON.stringify(destinations)});
  const id = new URLSearchParams(location.search).get("book");
  location.replace(albums.get(id) || "/#journeys");
</script>\n`);
  writeFileSync(
    join(site, "quiet/catalog.js"),
    `export const albums = ${JSON.stringify(albums)};\nexport const heroSlides = ${JSON.stringify(heroSlides)};\n`,
  );
  versionQuietBundle(site, routes);
}
