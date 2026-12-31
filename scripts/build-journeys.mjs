import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import subsetFont from "subset-font";
import { books, heroPhotos, homeHeroAlbums, sortJourneys } from "../homepage/books.js";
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
  const [midBuffer, mobileBuffer] = await Promise.all([
    sharp(desktop).resize({ width: 1440, withoutEnlargement: true }).webp({ quality: 82, effort: 6 }).toBuffer(),
    sharp(desktop).resize({ height: 640 }).webp({ quality: 88, effort: 6 }).toBuffer(),
  ]);
  const mid = midBuffer.length < desktop.length * 0.88
    ? writeHashedArt(site, `hero-${id}-w`, midBuffer)
    : undefined;
  return {
    id,
    album,
    src: writeHashedArt(site, "hero-" + id, desktop),
    ...(mid ? { mid } : {}),
    mobile: writeHashedArt(site, `hero-${id}-m`, mobileBuffer),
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
  const assetIndexes = new Set();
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
    // Keep published mobile and thumbnail URLs stable when a spread moves.
    const assetIndex = spread.assetIndex ?? index + 1;
    if (!Number.isInteger(assetIndex) || assetIndex < 1 || assetIndex > raw.spreads.length || assetIndexes.has(assetIndex)) {
      throw new Error(`Invalid or duplicate assetIndex for spread "${spread.id}" in ${manifestPath}`);
    }
    assetIndexes.add(assetIndex);
    return { id: spread.id, title: spread.title, file, assetIndex };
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

function parseUnicodeRanges(rangeText) {
  const ranges = [];
  for (const token of rangeText.split(",")) {
    const cleaned = token.trim().replace(/^U\+/i, "");
    if (!cleaned) continue;
    if (cleaned.includes("-")) {
      const [start, end] = cleaned.split("-").map(hex => Number.parseInt(hex, 16));
      if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
    } else {
      const code = Number.parseInt(cleaned, 16);
      if (Number.isFinite(code)) ranges.push([code, code]);
    }
  }
  return ranges;
}

function formatUnicodeRanges(codes) {
  const sorted = [...codes].sort((a, b) => a - b);
  const parts = [];
  for (let i = 0; i < sorted.length;) {
    const start = sorted[i];
    let end = start;
    while (i + 1 < sorted.length && sorted[i + 1] === end + 1) {
      end = sorted[++i];
    }
    parts.push(start === end
      ? `U+${start.toString(16).toUpperCase()}`
      : `U+${start.toString(16).toUpperCase()}-${end.toString(16).toUpperCase()}`);
    i++;
  }
  return parts.join(", ");
}

function collectUsedNonAscii(root, site) {
  const chunks = [];
  const addFile = file => {
    if (existsSync(file)) chunks.push(readFileSync(file, "utf8"));
  };
  addFile(join(site, "index.html"));
  addFile(join(root, "homepage/index.html"));
  addFile(join(root, "homepage/books.js"));
  const quietDir = join(site, "quiet");
  if (existsSync(quietDir)) {
    for (const name of readdirSync(quietDir)) {
      if (name.endsWith(".js") || name.endsWith(".css")) addFile(join(quietDir, name));
    }
  }
  const codes = new Set();
  for (const ch of chunks.join("\n")) {
    const cp = ch.codePointAt(0);
    if (cp > 0x7f) codes.add(cp);
  }
  return codes;
}

function pruneNotoSerifCss(css, usedNonAscii, subsets) {
  if (!usedNonAscii.size) return css;
  const blocks = css.match(/@font-face\s*\{[^}]+\}/g);
  if (!blocks?.length) return css;

  const parsed = blocks.map(block => {
    const fileMatch = block.match(/url\(\.\/(files\/[^)]+)\)/);
    const rangeMatch = block.match(/unicode-range:\s*([^;]+);/);
    const file = fileMatch?.[1] || "";
    const skip = file.includes("-cyrillic-") || file.includes("-latin-ext-") || file.includes("-vietnamese-");
    const isLatin = file.includes("-latin-600-");
    return {
      block,
      file,
      skip,
      isLatin,
      ranges: !skip && !isLatin && rangeMatch ? parseUnicodeRanges(rangeMatch[1]) : [],
      claimed: [],
    };
  });

  const remaining = new Set(usedNonAscii);
  for (let i = parsed.length - 1; i >= 0 && remaining.size > 0; i--) {
    const entry = parsed[i];
    if (entry.skip || entry.isLatin || !entry.ranges.length) continue;
    for (const cp of [...remaining]) {
      if (entry.ranges.some(([start, end]) => cp >= start && cp <= end)) {
        entry.claimed.push(cp);
        remaining.delete(cp);
      }
    }
  }

  return parsed
    .filter(entry => !entry.skip && (entry.isLatin || entry.claimed.length > 0))
    .map(entry => {
      if (entry.isLatin) return entry.block;
      subsets.set(entry.file, String.fromCodePoint(...entry.claimed));
      return entry.block.replace(/unicode-range:\s*[^;]+;/, `unicode-range: ${formatUnicodeRanges(entry.claimed)};`);
    })
    .join("\n\n");
}

export async function fonts(root, site) {
  const target = join(site, "quiet/fonts");
  const filesDir = join(target, "files");
  mkdirSync(filesDir, { recursive: true });
  for (const existing of readdirSync(filesDir)) {
    if (existing.endsWith(".woff2")) rmSync(join(filesDir, existing), { force: true });
  }
  const usedNonAscii = collectUsedNonAscii(root, site);
  const latinStyles = [];
  for (const [family, styles] of [
    ["instrument-serif", ["latin-400", "latin-400-italic"]],
    ["inter-tight", ["latin-500"]],
    ["noto-serif-sc", ["600"]],
  ]) {
    const source = join(root, "node_modules/@fontsource", family);
    let css = styles.map(style => readFileSync(join(source, style + ".css"), "utf8")).join("\n");
    const subsets = new Map();
    if (family === "noto-serif-sc") {
      css = pruneNotoSerifCss(css, usedNonAscii, subsets);
    }
    const rewritten = new Map();
    for (const [, file] of css.matchAll(/url\(\.\/(files\/[^)]+)\)/g)) {
      if (rewritten.has(file)) continue;
      // Use the same character assignment for the binary and its unicode-range.
      const original = readFileSync(join(source, file));
      const bytes = subsets.has(file)
        ? await subsetFont(original, subsets.get(file), { targetFormat: "woff2" })
        : original;
      const hashed = file.replace(/(\.[^.]+)$/, `.${hashBytes(bytes)}$1`);
      writeFileSync(join(target, hashed), bytes);
      rewritten.set(file, hashed);
    }
    for (const [orig, hashed] of rewritten) {
      css = css.replaceAll(`url(./${orig})`, `url(./${hashed})`);
    }
    if (family === "noto-serif-sc") writeFileSync(join(target, family + ".css"), css);
    else latinStyles.push(css.replaceAll("url(./files/", "url(./fonts/files/"));
    copyFileSync(join(source, "LICENSE"), join(target, family + "-LICENSE.txt"));
  }
  const siteCss = join(site, "quiet/site.css");
  writeFileSync(siteCss, [...latinStyles, readFileSync(siteCss, "utf8")].join("\n"));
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
    const assetIndex = source.kind === "standard" && page.id ? edition.spreads[i - 1].assetIndex : i;
    page.mobile = writeHashedArt(site, `${book.slug}-${assetIndex}-m`, mobileBuffer);
    page.thumb = writeHashedArt(site, `${book.slug}-${assetIndex}-t`, thumbBuffer);
  }));
  return pages;
}

function renderHeroPreloadScript({ key, skipHash, slides }) {
  if (!slides?.length) return "";
  const data = JSON.stringify(slides);
  const keyLit = JSON.stringify(key || "");
  const skipLit = JSON.stringify(skipHash || "");
  return `<script>(()=>{if(document.hidden||(${skipLit}&&new RegExp(${skipLit}).test(location.hash)))return;const s=${data},k=${keyLit};let p=null;if(k)try{p=sessionStorage.getItem(k)}catch{}const a=s.length>1&&p?s.filter(x=>x[0]!==p):s,c=(a.length?a:s)[Math.random()*(a.length||s.length)|0];if(!c)return;const m=matchMedia("(max-width: 700px), (max-height: 540px) and (pointer: coarse)").matches,w=!m&&matchMedia("(max-width: 1500px) and (max-resolution: 1.5dppx), (max-width: 1500px) and (-webkit-max-device-pixel-ratio: 1.5)").matches,u=(m&&c[2])||(w&&c[3])||c[1],l=document.createElement("link");l.rel="preload";l.as="image";l.type="image/webp";l.fetchPriority="high";l.href=u;document.head.append(l);window.__QUIET_HERO__={key:k,id:c[0],src:u}})();</script>`;
}

// Compute hashes bottom-up from leaf modules to entry HTML so nested edits invalidate every ancestor.
export function versionQuietBundle(site, routes, routeMeta = {}) {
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
  const staticImportPattern = /from\s+"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"/g;
  const dynamicImportPattern = /import\(\s*"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"\s*\)/g;
  const quietCssRefPattern = /"\/quiet\/([a-z-]+\.css)(?:\?v=[0-9a-f]+)?"/g;

  function finalizeJs(name) {
    if (jsHashes.has(name)) return jsHashes.get(name);
    if (visiting.has(name)) throw new Error("Circular module dependency in quiet/: " + name);
    visiting.add(name);
    const file = join(quietDir, name);
    const source = readFileSync(file, "utf8");
    for (const pattern of [staticImportPattern, dynamicImportPattern]) {
      for (const [, dep] of source.matchAll(pattern)) {
        if (jsFiles.has(dep)) finalizeJs(dep);
      }
    }
    const updated = source
      .replace(staticImportPattern, (match, dep) =>
        jsHashes.has(dep) ? `from "./${dep}?v=${jsHashes.get(dep)}"` : match)
      .replace(dynamicImportPattern, (match, dep) =>
        jsHashes.has(dep) ? `import("./${dep}?v=${jsHashes.get(dep)}")` : match)
      .replace(quietCssRefPattern, (match, cssName) =>
        cssHashes.has(cssName) ? `"/quiet/${cssName}?v=${cssHashes.get(cssName)}"` : match);
    if (updated !== source) writeFileSync(file, updated);
    const finalHash = hashBytes(Buffer.from(updated, "utf8"));
    visiting.delete(name);
    jsHashes.set(name, finalHash);
    return finalHash;
  }

  for (const name of jsFiles) finalizeJs(name);

  const fontHashes = new Map();
  const fontFilesDir = join(quietDir, "fonts/files");
  const italicDisplayFont = existsSync(fontFilesDir)
    ? readdirSync(fontFilesDir).find(name => name.startsWith("instrument-serif-latin-400-italic.") && name.endsWith(".woff2"))
    : null;
  for (const name of readdirSync(join(quietDir, "fonts"))) {
    if (name.endsWith(".css")) {
      fontHashes.set(name, hashBytes(readFileSync(join(quietDir, "fonts", name))));
    }
  }

  let baseHtml = readFileSync(join(site, "index.html"), "utf8")
    .replace(/\/quiet\/([a-z-]+\.(?:css|js))(?:\?v=[0-9a-f]+)?/g, (match, name) => {
      const h = jsHashes.get(name) || cssHashes.get(name);
      return h ? `/quiet/${name}?v=${h}` : match;
    })
    .replace(/\/quiet\/fonts\/([a-z-]+\.css)(?:\?v=[0-9a-f]+)?/g, (match, name) =>
      fontHashes.has(name) ? `/quiet/fonts/${name}?v=${fontHashes.get(name)}` : match)
    .replace(/<link rel="preload" href="\/quiet\/fonts\/files\/instrument-serif-latin-400-italic\.[^"]+" as="font" type="font\/woff2" crossorigin>\n\s*/g, "")
    .replace(/<link rel="stylesheet" href="\/quiet\/viewer\.css[^"]*">\n\s*/g, "")
    .replace(/<link rel="modulepreload" href="\/quiet\/[^"]+">\n\s*/g, "")
    .replace(/<script>\(\(\)=>\{if\(.*?window\.__QUIET_HERO__=.*?\}\)\(\);<\/script>\n\s*/g, "");

  if (italicDisplayFont) {
    baseHtml = baseHtml.replace(
      /(<link rel="stylesheet" href="\/quiet\/site\.css[^"]*">)/,
      `<link rel="preload" href="/quiet/fonts/files/${italicDisplayFont}" as="font" type="font/woff2" crossorigin>\n    $1`,
    );
  }

  const renderRouteHtml = routeKey => {
    const meta = routeMeta[routeKey] || {};
    let html = baseHtml;
    if (meta.viewerCss && cssHashes.has("viewer.css")) {
      html = html.replace(
        /(<link rel="stylesheet" href="\/quiet\/site\.css[^"]*">)/,
        `$1\n    <link rel="stylesheet" href="/quiet/viewer.css?v=${cssHashes.get("viewer.css")}">`,
      );
    }
    const preloadModules = meta.modules || ["catalog.js", "shared.js"];
    const moduleTags = preloadModules
      .filter(mod => jsHashes.has(mod))
      .map(mod => `<link rel="modulepreload" href="/quiet/${mod}?v=${jsHashes.get(mod)}">`)
      .join("\n    ");
    // A classic inline script after a blocking stylesheet has to wait for that CSS.
    if (meta.heroPreload) {
      const heroScript = renderHeroPreloadScript(meta.heroPreload);
      html = html.replace(/<meta name="viewport"[^>]*>/, tag => `${tag}\n    ${heroScript}`);
    }
    return moduleTags
      ? html.replace(/(<script type="module" src="\/quiet\/main\.js[^"]*"><\/script>)/, `${moduleTags}\n    $1`)
      : html;
  };

  writeFileSync(join(site, "index.html"), renderRouteHtml(""));
  for (const route of routes) {
    mkdirSync(join(site, route), { recursive: true });
    writeFileSync(join(site, route, "index.html"), renderRouteHtml(route));
  }
}

export async function buildJourneys(root, site) {
  mkdirSync(join(site, "art"), { recursive: true });
  const entries = discoverAlbums(root);
  const heroSlides = await Promise.all(heroPhotos.map(async ({ id, album }) => {
    const bytes = readFileSync(join(root, "homepage/hero", id + ".webp"));
    const [midBuffer, mobileBuffer] = await Promise.all([
      sharp(bytes).resize({ width: 1440, withoutEnlargement: true }).webp({ quality: 82, effort: 6 }).toBuffer(),
      sharp(bytes).resize({ height: 640 }).webp({ quality: 88, effort: 6 }).toBuffer(),
    ]);
    const mid = midBuffer.length < bytes.length * 0.88
      ? writeHashedArt(site, `hero-${id}-w`, midBuffer)
      : undefined;
    return {
      id,
      album,
      src: writeHashedArt(site, "hero-" + id, bytes),
      ...(mid ? { mid } : {}),
      mobile: writeHashedArt(site, `hero-${id}-m`, mobileBuffer),
    };
  }));
  const albums = [];
  const routes = ["about", "journeys"];
  const routeMeta = {};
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
    const introSlides = albumHeroSlides.length ? albumHeroSlides : [pages[feature]];
    routeMeta[path] = {
      modules: ["catalog.js", "shared.js"],
      heroPreload: {
        key: introSlides.length > 1 ? `last-hero-photo-${book.slug}` : "",
        skipHash: "^#(contents|spread-\\d+)$",
        slides: introSlides.map(s => [s.id || "", s.src, s.mobile || s.src, s.mid || s.src]),
      },
    };
    routeMeta[path + "view"] = {
      viewerCss: true,
      modules: ["catalog.js", "shared.js", "viewer.js", "gestures.js"],
    };
    routes.push(path, path + "view");
    // Old bookmarks lead straight to the shared viewer.
    if (source.base) {
      writeFileSync(join(site, source.base, "index.html"),
        `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${book.reader}"><a href="${book.reader}">打开相册</a>\n`);
    }
  }
  for (const album of albums) {
    if (!homeHeroAlbums.includes(album.slug)) continue;
    for (const slide of album.heroSlides) {
      if (!heroSlides.some(item => item.id === slide.id)) heroSlides.push(slide);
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
  const homeSlides = heroSlides.length ? heroSlides : albums.map(a => a.pages[a.feature]);
  routeMeta[""] = {
    modules: ["catalog.js", "shared.js"],
    heroPreload: {
      key: "last-hero-photo",
      skipHash: `^#(journeys|${albums.map(a => a.slug).join("|")})$`,
      slides: homeSlides.map(s => [s.id || "", s.src, s.mobile || s.src, s.mid || s.src]),
    },
  };
  writeFileSync(
    join(site, "quiet/catalog.js"),
    `export const albums = ${JSON.stringify(albums)};\nexport const heroSlides = ${JSON.stringify(heroSlides)};\n`,
  );
  await fonts(root, site);
  versionQuietBundle(site, routes, routeMeta);
}
