import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import { books, bookUrl, heroPhotos, sortJourneys } from "./homepage/books.js";
import { buildJourneys, discoverAlbums, fonts, versionQuietBundle } from "./scripts/build-journeys.mjs";
import { runInNewContext } from "node:vm";

test("Singapore packages exactly the accepted sequence and all 48 leaf faces", async () => {
  const base = new URL("singapore/", import.meta.url);
  const context = { window: {} };
  runInNewContext(await readFile(new URL("book-data.js", base), "utf8"), context);
  const book = context.window.PHOTOBOOK;
  assert.equal(book.spreads.length, 23);
  assert.equal(book.pageWidth, 768);
  assert.equal(book.pageHeight, 1024);
  assert.equal(book.frontCover.file, "cover-right.webp");
  assert.equal(book.backCover.file, "cover-left.webp");
  assert.deepEqual(Array.from(book.spreads, x => x.id), [
    "s02", "s03", "s03b", "s04", "s04b", "s05", "s06", "s06b", "s07", "s07b", "s08a", "s08",
    "s17", "s09", "s10", "s10b", "s11", "s12", "s13", "s14", "s15", "s16", "s18",
  ]);
  const faces = [book.frontCover, ...Array.from(book.spreads).flatMap(x => [x.left, x.right]), book.backCover];
  assert.equal(new Set(faces.map(x => x.file)).size, 48);
  for (const face of faces) {
    const path = "assets/pages/" + face.file;
    assert.match(face.file, /^[\w-]+\.webp$/);
    const bytes = await readFile(new URL(path, base));
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    const { width, height } = await sharp(bytes).metadata();
    assert.deepEqual([width, height], [book.pageWidth, book.pageHeight], face.file);
  }
  assert.deepEqual((await readdir(new URL("assets/pages/", base))).sort(), faces.map(x => x.file).sort());
  const shelf = books.find(x => x.id === "between-facades");
  assert.equal(shelf.pageCount, 48);
  assert.equal(shelf.reader, "/journeys/singapore/view/");
  assert.equal(shelf.cover, "albums/singapore/assets/pages/cover-right.webp");
});

test("published albums and bookmarks resolve only to the shared viewer", async () => {
  const destinations = sortJourneys(books);
  assert.equal(new Set(destinations.map(book => book.id)).size, destinations.length);
  const html = await readFile(built("book.html"), "utf8");
  assert.doesNotMatch(html, /iframe|book-frame/i);
  const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
  function redirect(search) {
    let result;
    runInNewContext(script, { URLSearchParams, location: { search, replace: url => { result = url; } } });
    return result;
  }
  for (const book of destinations) {
    const url = "/journeys/" + book.slug + "/view/";
    assert.equal(bookUrl(book.id), url);
    assert.equal(redirect("?book=" + book.id), url);
    assert.match(await readFile(built(url + "index.html"), "utf8"), /\/quiet\/main\.js/);
  }
  for (const search of ["", "?book=missing", "?book=book-03", "?book=__proto__", "?book=//example.org"]) {
    assert.equal(redirect(search), "/#journeys");
  }
});

test("Japan keeps the photo layouts and published spreads in reading order", async () => {
  const { books: [book] } = await import("./japan/src/books.js");
  const { plan } = await import("./scripts/japan-layout/layout.mjs");
  assert.deepEqual(Object.keys(plan), book.chapters.map(chapter => chapter.id));
  const originals = Object.values(plan).flatMap(spread => spread.images.map(image => image.id));
  assert.equal(originals.length, 55);
  assert.equal(new Set(originals).size, 55);
  for (const chapter of book.chapters) {
    const name = chapter.artwork || `assets/spreads/${chapter.id}.png`;
    const meta = await sharp(fileURLToPath(new URL("japan/public/" + name, import.meta.url))).metadata();
    assert.deepEqual([meta.width, meta.height], [1536, 1024], name);
    assert.ok(!meta.exif && !meta.xmp && !meta.iptc, `Unexpected photo metadata in ${name}`);
  }
  const replacements = book.chapters.filter(item => item.id.startsWith("new-"));
  assert.equal(replacements.length, 42);
  assert.equal(book.frontCover, "assets/pages/cover-right.webp");
  assert.equal(book.backCover, "assets/pages/cover-left-tokyo-tower.webp");
  for (const id of ["morning-panorama", "festival-panorama", "cab-panorama", ...Array.from({ length: 8 }, (_, index) => `yn0${index + 1}`)]) {
    assert.ok(book.chapters.some(item => item.id === id), `missing retained spread: ${id}`);
  }
  for (const chapter of replacements) {
    assert.equal(chapter.artwork, `assets/spreads/${chapter.id}.webp`);
  }
});

const deployed = new URL("site/", import.meta.url);
const built = path => new URL(path.replace(/^\//, ""), deployed);
const scuCount = 36;

test("SCU keeps the stair photograph uncaptioned between the window and bridge in Dusk", async () => {
  const readScu = async file => JSON.parse(await readFile(new URL("albums/scu/" + file, import.meta.url), "utf8"));
  const layouts = await readScu("layouts.json");
  const { captions } = await readScu("copy.json");
  const { albums } = await import("./site/quiet/catalog.js");
  const book = albums.find(album => album.slug === "scu");
  assert.equal(book.count, scuCount);
  assert.deepEqual(book.pages.slice(27).map(page => page.id), [
    "rooftops", "sunlight", "stair-rail", "reflection", "afterglow", "lake", "lake-canopy", "lamps", "avenue", "closing",
  ]);
  for (const [offset, index] of [36, 29, 30, 31, 32, 33, 34, 35].entries()) {
    const page = book.pages[29 + offset];
    assert.ok(page.mobile.startsWith(`/art/scu-${index}-m.`));
    assert.ok(page.thumb.startsWith(`/art/scu-${index}-t.`));
  }
  const photo = "IMG20261231172308_20261231172829.png";
  assert.deepEqual(layouts["stair-rail"], [[photo, 0, 0, 1536, 1024]]);
  assert.ok(!captions[photo]);
  const files = ["front", ...book.pages.slice(1).map(page => page.id)].flatMap(id => layouts[id].map(([file]) => file));
  assert.equal(files.length, 46);
  assert.equal(new Set(files).size, files.length);
});

test("each journey opens its configured feature and accounts for its covers", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  const discovered = discoverAlbums(fileURLToPath(new URL(".", import.meta.url)));
  assert.deepEqual(albums.map(item => item.slug), discovered.map(({ book }) => book.slug));
  for (const { book, source } of discovered) {
    const album = albums.find(item => item.slug === book.slug);
    const hasBackCover = Boolean(source.edition.backCover);
    assert.equal(album.pages[album.feature].id, book.feature);
    assert.equal(album.count * 2 + 1 + (hasBackCover ? 1 : 0), album.pageCount);
    assert.equal(album.pageCount, book.pageCount);
    assert.equal(album.pages.length, album.count + 1 + (hasBackCover ? 1 : 0));
  }
});

test("published scripts come from the shared viewer and generated catalog", async () => {
  const files = await readdir(deployed, { recursive: true });
  const scripts = files.filter(file => file.endsWith(".js")).map(file => file.split(sep).join("/"));
  const source = await readdir(new URL("homepage/quiet/", import.meta.url), { recursive: true });
  const expected = source.filter(file => file.endsWith(".js")).map(file => "quiet/" + file.split(sep).join("/"));
  assert.deepEqual(scripts.sort(), [...expected, "quiet/catalog.js"].sort());
});

test("entry points and their local modules and styles resolve in the built site", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  for (const filename of [
    "index.html", "book.html", "quiet/main.js", "quiet/viewer.js", "quiet/shared.js", "quiet/gestures.js",
    "journeys/index.html", "about/index.html",
    ...albums.flatMap(({ slug }) => ["index.html", "view/index.html"].map(file => "journeys/" + slug + "/" + file)),
  ]) {
    const base = built(filename);
    const source = await readFile(base, "utf8");
    const references = filename.endsWith(".html")
      ? [...source.matchAll(/(?:href|src)="([^"#]+)"/g)].map(match => match[1])
      : [...source.matchAll(/from\s+"([^"]+)"/g)].map(match => match[1]);
    for (const reference of references) {
      if (reference.startsWith("data:")) continue;
      const url = reference.startsWith("/") ? built(reference) : new URL(reference, base);
      assert.ok(url.href.startsWith(deployed.href));
      assert.ok((await stat(url)).isFile(), filename + ": missing " + reference);
    }
  }
});

test("former album roots contain only redirect pages and the artwork used by the viewer", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  for (const [directory, slug] of [["japan-book-art-edition/dist", "japan"], ["albums/singapore", "singapore"]]) {
    const base = built(directory + "/");
    const html = await readFile(new URL("index.html", base), "utf8");
    assert.ok(html.includes(`content="0;url=/journeys/${slug}/view/"`));
    assert.doesNotMatch(html, /script|canvas|iframe|photo-gallery/i);
    const files = (await readdir(base, { recursive: true, withFileTypes: true }))
      .filter(entry => entry.isFile())
      .map(entry => relative(fileURLToPath(base), join(entry.parentPath, entry.name)).split(sep).join("/"));
    const images = albums.find(album => album.slug === slug).pages
      .map(page => page.src.split("?")[0])
      .filter(src => src.startsWith("/" + directory + "/"))
      .map(src => src.slice(directory.length + 2));
    assert.deepEqual(files.sort(), ["index.html", ...images].sort());
  }
  for (const file of ["book.css", "collection.css"]) {
    await assert.rejects(stat(built(file)), { code: "ENOENT" });
  }
});

test("journeys retain the approved order, Q90 WebP spreads, responsive variants and versioned assets", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  const { books: editions } = await import("./japan/src/books.js");
  const context = { window: {} };
  runInNewContext(await readFile(new URL("singapore/book-data.js", import.meta.url), "utf8"), context);
  const singapore = context.window.PHOTOBOOK;
  const clean = url => url.split("?")[0];
  const versioned = url => /\.[0-9a-f]{8}\.webp$|\?v=[0-9a-f]{8}$/.test(url);

  function comparePixels(a, b) {
    assert.equal(a.length, b.length);
    let absDiff = 0;
    let sqDiff = 0;
    for (let k = 0; k < a.length; k++) {
      const d = a[k] - b[k];
      absDiff += Math.abs(d);
      sqDiff += d * d;
    }
    const mae = absDiff / a.length;
    const mse = sqDiff / a.length;
    const psnr = mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
    return { mae, psnr };
  }

  const discovered = discoverAlbums(fileURLToPath(new URL(".", import.meta.url)));
  const jpAlbum = albums.find(b => b.slug === "japan");
  const sgAlbum = albums.find(b => b.slug === "singapore");
  assert.deepEqual([jpAlbum.count, jpAlbum.feature], [53, 14]);
  assert.deepEqual([sgAlbum.count, sgAlbum.feature], [23, 9]);
  assert.deepEqual(albums.map(b => b.slug), discovered.map(({ book }) => book.slug));
  const { heroSlides } = await import("./site/quiet/catalog.js");
  assert.equal(heroPhotos.length, 18);
  assert.ok(heroPhotos.some(item => item.album === "japan") && heroPhotos.some(item => item.album === "singapore"));
  const campusSlides = albums.find(book => book.slug === "scu").heroSlides;
  assert.equal(campusSlides.length, 7);
  const stairSlide = campusSlides.find(slide => slide.id === "scu-stair-rail");
  assert.ok(stairSlide);
  const stairHero = await readFile(new URL("albums/scu/hero/stair-rail.webp", import.meta.url));
  assert.ok(stairHero.equals(await readFile(built(stairSlide.src))));
  const { width, height } = await sharp(stairHero).metadata();
  assert.deepEqual([width, height], [1920, 1080]);
  assert.deepEqual(heroSlides.filter(slide => slide.album === "scu"), campusSlides);
  assert.equal(new Set(heroSlides.map(slide => slide.id)).size, 25);
  const travelSlides = heroSlides.filter(slide => slide.album !== "scu");
  assert.deepEqual(travelSlides.map(({ id, album }) => ({ id, album })), heroPhotos);
  for (const slide of travelSlides) {
    for (const variant of [slide.src, slide.mobile]) {
      assert.ok(variant.startsWith("/art/hero-"), `expected hashed /art/hero-* asset, got ${variant}`);
      assert.ok(clean(variant).endsWith(".webp") && versioned(variant), `expected hashed WebP hero URL, got ${variant}`);
    }
    const sourceBytes = await readFile(new URL(`homepage/hero/${slide.id}.webp`, import.meta.url));
    const builtBytes = await readFile(built(slide.src));
    assert.ok(sourceBytes.equals(builtBytes), `${slide.id} desktop hero WebP should not be recompressed`);
    const meta = await sharp(builtBytes).metadata();
    assert.equal(meta.width, 1920);
    assert.ok(meta.width > meta.height, `${slide.id} hero photo should be landscape`);
    assert.ok(!meta.exif && !meta.xmp && !meta.iptc, `Unexpected photo metadata in hero ${slide.id}`);
    const mobileMeta = await sharp(await readFile(built(slide.mobile))).metadata();
    assert.equal(mobileMeta.height, 640);
    assert.ok(mobileMeta.width > mobileMeta.height);
  }
  for (const book of albums) {
    const entry = discovered.find(({ book: item }) => item.slug === book.slug);
    const kind = entry.source.kind;
    assert.ok(Array.isArray(book.heroSlides) && book.heroSlides.length > 0, `${book.slug} should publish landscape heroSlides`);
    for (const slide of book.heroSlides) {
      assert.equal(slide.album, book.slug);
      for (const variant of [slide.src, slide.mobile]) {
        assert.ok(variant.startsWith("/art/hero-"), `expected hashed /art/hero-* asset, got ${variant}`);
        assert.ok(clean(variant).endsWith(".webp") && versioned(variant), `expected hashed WebP hero URL, got ${variant}`);
      }
      const meta = await sharp(await readFile(built(slide.src))).metadata();
      assert.ok(meta.width > meta.height, `${book.slug} album hero ${slide.id} should be landscape`);
      assert.ok(!meta.exif && !meta.xmp && !meta.iptc, `Unexpected photo metadata in album hero ${slide.id}`);
      const mobileMeta = await sharp(await readFile(built(slide.mobile))).metadata();
      assert.equal(mobileMeta.height, 640);
      assert.ok(mobileMeta.width > mobileMeta.height);
    }
    const sequence = kind === "legacy-japan"
      ? editions[0].chapters
      : kind === "legacy-singapore"
        ? singapore.spreads
        : entry.source.edition.spreads;
    const hasBackCover = Boolean(entry.source.edition.backCover);
    assert.deepEqual(book.pages.slice(1, book.count + 1).map(p => p.id), Array.from(sequence, p => p.id));
    assert.deepEqual(book.pages.slice(1, book.count + 1).map(p => p.title), Array.from(sequence, p => p.title));
    assert.equal(book.pages.length, book.count + 1 + (hasBackCover ? 1 : 0));
    if (book.slug === "scu") {
      assert.equal(hasBackCover, false, "SCU should omit the back cover");
      assert.equal(book.pages.at(-1).id, "closing");
    }
    assert.equal(clean(book.pages[0].src), "/" + book.cover);
    if (kind === "legacy-japan" || kind === "legacy-singapore") {
      assert.ok(clean(book.pages.at(-1).src).endsWith(kind === "legacy-singapore" ? singapore.backCover.file : editions[0].backCover));
    }
    for (const page of book.pages) {
      for (const variant of [page.src, page.mobile, page.thumb]) {
        assert.ok(variant, `missing responsive variant on ${book.slug} ${page.id || page.title}`);
        assert.ok(clean(variant).endsWith(".webp"), `expected WebP output, got ${variant}`);
        assert.ok(versioned(variant), `expected content-hashed asset URL, got ${variant}`);
      }
      const fullBytes = await readFile(built(page.src));
      assert.equal(fullBytes.toString("ascii", 0, 4), "RIFF");
      assert.equal(fullBytes.toString("ascii", 8, 12), "WEBP");
      const image = sharp(fullBytes);
      const { width, height, exif, xmp, iptc } = await image.metadata();
      assert.deepEqual([width, height], [page.id ? 1536 : 768, 1024]);
      const mobileMeta = await sharp(await readFile(built(page.mobile))).metadata();
      assert.deepEqual([mobileMeta.width, mobileMeta.height], [page.id ? 960 : 480, 640]);
      const preview = await sharp(await readFile(built(page.thumb))).metadata();
      assert.deepEqual([preview.width, preview.height], [page.id ? 540 : 270, 360]);

      if (kind === "standard") {
        assert.ok(!exif && !xmp && !iptc, `Unexpected photo metadata in ${book.slug} ${page.id || page.title}`);
        continue;
      }
      if (!page.id) {
        const source = kind === "legacy-singapore" ? "singapore" : "japan/public";
        const name = clean(page.src).split("/").at(-1);
        const original = await readFile(new URL(`${source}/assets/pages/${name}`, import.meta.url));
        assert.ok(original.equals(fullBytes), `stale cover: ${name}`);
        continue;
      }
      if (kind === "legacy-japan") {
        const chapter = sequence.find(item => item.id === page.id);
        if (chapter.artwork) {
          const original = await readFile(new URL("japan/public/" + chapter.artwork, import.meta.url));
          assert.ok(original.equals(fullBytes), `${page.id} existing WebP should not be recompressed`);
        } else {
          const pngSource = await readFile(new URL(`japan/public/assets/spreads/${page.id}.png`, import.meta.url));
          const srcPixels = await sharp(pngSource).removeAlpha().raw().toBuffer();
          const outPixels = await image.clone().removeAlpha().raw().toBuffer();
          const { mae, psnr } = comparePixels(srcPixels, outPixels);
          assert.ok(mae < 3.5 && psnr > 34, `${page.id} Q90 conversion drifted (MAE=${mae.toFixed(2)}, PSNR=${psnr.toFixed(2)})`);
          assert.ok(fullBytes.length < pngSource.length * 0.5, `${page.id} WebP should be significantly smaller than PNG`);
        }
      } else {
        const spread = sequence.find(item => item.id === page.id);
        for (const [side, left] of [["left", 0], ["right", 768]]) {
          const original = await readFile(new URL("singapore/assets/pages/" + spread[side].file, import.meta.url));
          const pixels = await sharp(original).removeAlpha().raw().toBuffer();
          const crop = await image.clone().extract({ left, top: 0, width: 768, height }).removeAlpha().raw().toBuffer();
          const { mae, psnr } = comparePixels(pixels, crop);
          assert.ok(mae < 3.5 && psnr > 34, `${page.id} ${side} Q90 stitch drifted (MAE=${mae.toFixed(2)}, PSNR=${psnr.toFixed(2)})`);
        }
      }
    }
  }
});

test("journey ordering honors explicit order fields and vercel headers cache versioned assets", async () => {
  const ordered = sortJourneys([
    { slug: "third", order: 3 },
    { id: "legacy-only" },
    { slug: "first", order: 1 },
    { slug: "unranked-a" },
    { slug: "second", order: 2 },
    { slug: "unranked-b" },
  ]);
  assert.deepEqual(ordered.map(item => item.slug), ["first", "second", "third", "unranked-a", "unranked-b"]);
  const vercel = JSON.parse(await readFile(new URL("vercel.json", import.meta.url), "utf8"));
  assert.ok(Array.isArray(vercel.headers) && vercel.headers.some(rule =>
    rule.source === "/art/(.*)" && rule.headers.some(h => h.key === "Cache-Control" && h.value.includes("immutable"))));
  const bundles = vercel.headers.filter(rule => rule.source.startsWith("/quiet/") && rule.source.includes("js|css"));
  const versioned = bundles.find(rule => rule.has);
  const fallback = bundles.find(rule => rule.missing);
  assert.deepEqual(versioned.has, fallback.missing);
  assert.equal(versioned.has[0].type, "query");
  assert.equal(versioned.has[0].key, "v");
  const hash = new RegExp(versioned.has[0].value);
  assert.ok(hash.test("0123abcd") && !hash.test("latest") && !hash.test("0123abcd0"));
  assert.match(versioned.headers[0].value, /max-age=31536000, immutable/);
  assert.doesNotMatch(fallback.headers[0].value, /immutable/);
});

test("nested module and font edits propagate content-hash versions up the entire reference chain", async () => {
  // 1. Deployed woff2 files must carry content hashes matching font CSS URLs
  const fontFilesDir = built("quiet/fonts/files/");
  const deployedWoff = await readdir(fontFilesDir);
  assert.ok(deployedWoff.length >= 4);
  for (const file of deployedWoff) {
    assert.match(file, /\.[0-9a-f]{8}\.woff2$/, `unhashed immutable font file: ${file}`);
  }
  for (const cssName of ["quiet/site.css", "quiet/fonts/noto-serif-sc.css"]) {
    const css = await readFile(built(cssName), "utf8");
    const urls = [...css.matchAll(/url\(\.\/((?:fonts\/)?files\/[^)]+)\)/g)].map(m => m[1]);
    assert.ok(urls.length > 0);
    if (cssName === "quiet/site.css") {
      assert.equal(urls.filter(url => url.includes("instrument-serif")).length, 2);
      assert.equal(urls.filter(url => url.includes("inter-tight")).length, 1);
    }
    for (const rel of urls) {
      const bytes = await readFile(new URL(rel, built(cssName)));
      const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 8);
      assert.ok(rel.endsWith(`.${hash}.woff2`));
    }
  }

  // 2. Editing a leaf JS module (gestures.js) must invalidate viewer.js, main.js, and route HTMLs
  const tempRoot = await mkdtemp(join(tmpdir(), "quiet-hash-test-"));
  try {
    const copySite = async dir => {
      await cp(new URL("homepage/index.html", import.meta.url), join(dir, "index.html"));
      await cp(new URL("homepage/quiet/", import.meta.url), join(dir, "quiet"), { recursive: true });
      await cp(built("quiet/catalog.js"), join(dir, "quiet/catalog.js"));
      await cp(built("quiet/site.css"), join(dir, "quiet/site.css"));
      await cp(built("quiet/fonts/"), join(dir, "quiet/fonts"), { recursive: true });
    };
    const siteA = join(tempRoot, "a");
    const siteB = join(tempRoot, "b");
    await copySite(siteA);
    await copySite(siteB);

    versionQuietBundle(siteA, ["about", "journeys"]);
    await writeFile(
      join(siteB, "quiet/gestures.js"),
      (await readFile(join(siteB, "quiet/gestures.js"), "utf8")) + "\n// leaf dependency revision\n",
    );
    versionQuietBundle(siteB, ["about", "journeys"]);

    const extract = async (dir, rel, pattern) => {
      const text = await readFile(join(dir, rel), "utf8");
      const match = text.match(pattern);
      assert.ok(match, `missing ${pattern} in ${rel}`);
      return match[1];
    };

    const gesturesVerA = await extract(siteA, "quiet/viewer.js", /from "\.\/gestures\.js\?v=([0-9a-f]{8})"/);
    const gesturesVerB = await extract(siteB, "quiet/viewer.js", /from "\.\/gestures\.js\?v=([0-9a-f]{8})"/);
    assert.notEqual(gesturesVerA, gesturesVerB, "viewer.js must reference updated gestures.js hash");

    const viewerVerA = await extract(siteA, "quiet/main.js", /(?:from "|import\(")\.\/viewer\.js\?v=([0-9a-f]{8})"/);
    const viewerVerB = await extract(siteB, "quiet/main.js", /(?:from "|import\(")\.\/viewer\.js\?v=([0-9a-f]{8})"/);
    assert.notEqual(viewerVerA, viewerVerB, "main.js must reference updated viewer.js hash");

    for (const htmlRel of ["index.html", "about/index.html", "journeys/index.html"]) {
      const mainVerA = await extract(siteA, htmlRel, /\/quiet\/main\.js\?v=([0-9a-f]{8})/);
      const mainVerB = await extract(siteB, htmlRel, /\/quiet\/main\.js\?v=([0-9a-f]{8})/);
      assert.notEqual(mainVerA, mainVerB, `${htmlRel} must reference updated main.js hash`);
    }

    // 3. Editing a font binary must change the woff2 filename, font CSS, and HTML font stylesheet hash
    const fakeRoot = join(tempRoot, "fontroot");
    for (const family of ["instrument-serif", "inter-tight", "noto-serif-sc"]) {
      await cp(
        new URL(`node_modules/@fontsource/${family}/`, import.meta.url),
        join(fakeRoot, `node_modules/@fontsource/${family}`),
        { recursive: true },
      );
    }
    const fontFilesPath = join(fakeRoot, "node_modules/@fontsource/inter-tight/files");
    const targetFont = (await readdir(fontFilesPath)).find(f => f.includes("latin-500-normal") && f.endsWith(".woff2"));
    const origFontBytes = await readFile(join(fontFilesPath, targetFont));
    await writeFile(join(fontFilesPath, targetFont), Buffer.concat([origFontBytes, Buffer.from("v2")]));

    const siteC = join(tempRoot, "c");
    await cp(new URL("homepage/index.html", import.meta.url), join(siteC, "index.html"));
    await cp(new URL("homepage/quiet/", import.meta.url), join(siteC, "quiet"), { recursive: true });
    await cp(built("quiet/catalog.js"), join(siteC, "quiet/catalog.js"));
    await fonts(fakeRoot, siteC);
    versionQuietBundle(siteC, ["about"]);

    const fontCssVerA = await extract(siteA, "index.html", /\/quiet\/site\.css\?v=([0-9a-f]{8})/);
    const fontCssVerC = await extract(siteC, "index.html", /\/quiet\/site\.css\?v=([0-9a-f]{8})/);
    assert.notEqual(fontCssVerA, fontCssVerC, "index.html font CSS hash must update when font binary changes");
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

// Self-contained DOM + History + ViewTransition VM harness to execute real quiet/*.js modules in node:test.
async function bootQuietApp({
  initialUrl = "http://127.0.0.1:4180/",
  reverseAlbums = false,
  mutateCatalog = null,
  catalogSource = null,
  vtDuration = 140,
  heroIntervalMs = null,
  reducedMotion = false,
  connection = {},
  viewTransitions = true,
} = {}) {
  const VOID_TAGS = new Set(["img", "input", "br", "hr", "meta", "link", "path"]);
  const errors = [];
  const timers = new Set();

  function matchSimple(el, token) {
    if (!el || el.nodeType !== 1) return false;
    let rest = token;
    if (rest.includes(":last-child")) {
      const siblings = el.parentNode?.children || [];
      if (siblings.at(-1) !== el) return false;
      rest = rest.replaceAll(":last-child", "");
    }
    if (rest.includes(":first-child")) {
      const siblings = el.parentNode?.children || [];
      if (siblings[0] !== el) return false;
      rest = rest.replaceAll(":first-child", "");
    }
    if (rest.includes(":last-of-type")) {
      const sameTag = (el.parentNode?.children || []).filter(c => c.tagName === el.tagName);
      if (sameTag.at(-1) !== el) return false;
      rest = rest.replaceAll(":last-of-type", "");
    }
    const attrs = [...rest.matchAll(/\[([\w-]+)(?:(\*=|=)["']?([^"'\]]*)["']?)?\]/g)];
    rest = rest.replace(/\[[^\]]+\]/g, "");
    for (const [, name, op, val] of attrs) {
      const actual = el.getAttribute(name);
      if (actual === null) return false;
      if (op === "=" && actual !== val) return false;
      if (op === "*=" && !actual.includes(val)) return false;
    }
    const ids = [...rest.matchAll(/#([\w-]+)/g)].map(m => m[1]);
    rest = rest.replace(/#[\w-]+/g, "");
    for (const id of ids) if (el.id !== id) return false;
    const classes = [...rest.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
    rest = rest.replace(/\.[\w-]+/g, "");
    for (const cls of classes) if (!el.classList.contains(cls)) return false;
    const tag = rest.trim().toLowerCase();
    if (tag && tag !== "*" && el.tagName.toLowerCase() !== tag) return false;
    return true;
  }

  function matchChain(el, parts, idx = parts.length - 1) {
    if (!matchSimple(el, parts[idx])) return false;
    if (idx === 0) return true;
    if (parts[idx - 1] === ">") {
      return Boolean(el.parentNode) && matchChain(el.parentNode, parts, idx - 2);
    }
    let cur = el.parentNode;
    while (cur && cur.nodeType === 1) {
      if (matchChain(cur, parts, idx - 1)) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  function matchesSelector(el, selector) {
    return selector.split(",").map(s => s.trim()).filter(Boolean).some(branch => {
      const parts = branch.replace(/\s*>\s*/g, " > ").trim().split(/\s+/);
      return matchChain(el, parts);
    });
  }

  class MiniTarget {
    constructor() { this._listeners = new Map(); }
    addEventListener(type, fn, opts) {
      if (!fn) return;
      const signal = opts && typeof opts === "object" ? opts.signal : null;
      if (signal?.aborted) return;
      if (!this._listeners.has(type)) this._listeners.set(type, new Set());
      const set = this._listeners.get(type);
      set.add(fn);
      if (signal) signal.addEventListener("abort", () => set.delete(fn), { once: true });
    }
    removeEventListener(type, fn) {
      this._listeners.get(type)?.delete(fn);
    }
    _invokeListeners(event) {
      event.currentTarget = this;
      const prop = this["on" + event.type];
      if (typeof prop === "function") prop.call(this, event);
      const list = this._listeners.get(event.type);
      if (list) for (const fn of [...list]) fn.call(this, event);
    }
    dispatchEvent(event) {
      if (!event.target) event.target = this;
      this._invokeListeners(event);
      return !event.defaultPrevented;
    }
  }

  let doc;
  let win;

  class MiniElement extends MiniTarget {
    constructor(tagName) {
      super();
      this.nodeType = 1;
      this.tagName = tagName.toUpperCase();
      this.parentNode = null;
      this.children = [];
      this._text = "";
      this._attrs = new Map();
      this._classes = new Set();
      this._styles = new Map();
      this.open = false;
      this.offsetWidth = 1200;
      this.offsetHeight = 800;
      this.clientWidth = 1200;
      this.clientHeight = 800;
      this.scrollWidth = 1200;
      this.offsetLeft = 0;
      this.offsetTop = 0;
      const self = this;
      this.classList = {
        add(... list) { list.forEach(c => c && self._classes.add(c)); self._syncClassAttr(); },
        remove(...list) { list.forEach(c => self._classes.delete(c)); self._syncClassAttr(); },
        toggle(c, force) {
          const on = force === undefined ? !self._classes.has(c) : Boolean(force);
          if (on) self._classes.add(c); else self._classes.delete(c);
          self._syncClassAttr();
          return on;
        },
        contains(c) { return self._classes.has(c); },
      };
      this.dataset = new Proxy({}, {
        get(_, prop) {
          const attr = "data-" + String(prop).replace(/[A-Z]/g, m => "-" + m.toLowerCase());
          return self._attrs.get(attr);
        },
        set(_, prop, val) {
          const attr = "data-" + String(prop).replace(/[A-Z]/g, m => "-" + m.toLowerCase());
          self.setAttribute(attr, String(val));
          return true;
        },
        deleteProperty(_, prop) {
          const attr = "data-" + String(prop).replace(/[A-Z]/g, m => "-" + m.toLowerCase());
          self.removeAttribute(attr);
          return true;
        },
      });
      this.style = new Proxy({
        setProperty(k, v) { self._styles.set(k, String(v)); self._syncStyleAttr(); },
        getPropertyValue(k) { return self._styles.get(k) || ""; },
        removeProperty(k) { self._styles.delete(k); self._syncStyleAttr(); },
      }, {
        get(target, prop) {
          if (prop in target) return target[prop];
          const kebab = String(prop).replace(/[A-Z]/g, m => "-" + m.toLowerCase());
          return self._styles.get(kebab) || "";
        },
        set(target, prop, val) {
          const kebab = String(prop).replace(/[A-Z]/g, m => "-" + m.toLowerCase());
          if (val === "" || val === null || val === undefined) self._styles.delete(kebab);
          else self._styles.set(kebab, String(val));
          self._syncStyleAttr();
          return true;
        },
      });
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc?.documentElement) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    _syncClassAttr() {
      if (this._classes.size) this._attrs.set("class", [...this._classes].join(" "));
      else this._attrs.delete("class");
    }
    _syncStyleAttr() {
      if (this._styles.size) {
        this._attrs.set("style", [...this._styles.entries()].map(([k, v]) => `${k}:${v}`).join(";"));
      } else {
        this._attrs.delete("style");
      }
    }
    get id() { return this._attrs.get("id") || ""; }
    set id(v) { if (v) this.setAttribute("id", v); else this.removeAttribute("id"); }
    get className() { return [...this._classes].join(" "); }
    set className(v) {
      this._classes = new Set(String(v || "").split(/\s+/).filter(Boolean));
      this._syncClassAttr();
    }
    get inert() { return this._attrs.has("inert"); }
    set inert(v) { if (v) this.setAttribute("inert", ""); else this.removeAttribute("inert"); }
    get value() { return this._value ?? this._attrs.get("value") ?? ""; }
    set value(v) { this._value = String(v); }
    get href() {
      const raw = this._attrs.get("href");
      return raw ? new URL(raw, win.location.href).href : "";
    }
    set href(v) { this.setAttribute("href", v); }
    get src() { return this._attrs.get("src") || ""; }
    set src(v) {
      if (!v) {
        this.removeAttribute("src");
        this.complete = false;
        this.naturalWidth = 0;
        return;
      }
      this.setAttribute("src", v);
      this.complete = true;
      this.naturalWidth = v.includes("-m.") ? 960 : 1536;
      this.naturalHeight = v.includes("-m.") ? 640 : 1024;
      queueMicrotask(() => { if (typeof this.onload === "function") this.onload(); });
    }
    decode() {
      return Promise.resolve().then(() => {
        if (!this.src) throw new Error("empty src");
        this.complete = true;
        this.naturalWidth = this.src.includes("-m.") ? 960 : 1536;
      });
    }
    getAttribute(name) { return this._attrs.has(name) ? this._attrs.get(name) : null; }
    setAttribute(name, value) {
      const str = String(value);
      this._attrs.set(name, str);
      if (name === "class") this._classes = new Set(str.split(/\s+/).filter(Boolean));
      if (name === "style") {
        this._styles.clear();
        for (const part of str.split(";")) {
          const idx = part.indexOf(":");
          if (idx > 0) this._styles.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
        }
      }
    }
    hasAttribute(name) { return this._attrs.has(name); }
    removeAttribute(name) {
      this._attrs.delete(name);
      if (name === "class") this._classes.clear();
      if (name === "style") this._styles.clear();
    }
    get textContent() {
      if (!this.children.length) return this._text;
      return this._text + this.children.map(c => c.textContent).join("");
    }
    set textContent(v) {
      this.children.forEach(c => { c.parentNode = null; });
      this.children = [];
      this._text = String(v ?? "");
    }
    get innerText() { return this.textContent; }
    set innerHTML(html) {
      this.children.forEach(c => { c.parentNode = null; });
      this.children = [];
      this._text = "";
      if (html) parseInto(this, String(html));
    }
    get innerHTML() { return this.textContent; }
    insertAdjacentHTML(pos, html) {
      const temp = new MiniElement("div");
      parseInto(temp, String(html));
      if (pos === "beforeend") this.append(...temp.children);
    }
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        if (typeof n === "string") { this._text += n; continue; }
        n.remove();
        n.parentNode = this;
        this.children.push(n);
      }
    }
    prepend(...nodes) {
      for (const n of [...nodes].reverse()) {
        if (!n) continue;
        n.remove();
        n.parentNode = this;
        this.children.unshift(n);
      }
    }
    replaceChildren(...nodes) {
      this.children.forEach(c => { c.parentNode = null; });
      this.children = [];
      this._text = "";
      this.append(...nodes);
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.children.indexOf(this);
      if (idx >= 0) this.parentNode.children.splice(idx, 1);
      this.parentNode = null;
    }
    cloneNode(deep = false) {
      const copy = new MiniElement(this.tagName.toLowerCase());
      for (const [k, v] of this._attrs) copy.setAttribute(k, v);
      copy._text = this._text;
      copy.complete = this.complete;
      copy.naturalWidth = this.naturalWidth;
      copy.naturalHeight = this.naturalHeight;
      if (deep) for (const c of this.children) copy.append(c.cloneNode(true));
      return copy;
    }
    contains(other) {
      let cur = other;
      while (cur) { if (cur === this) return true; cur = cur.parentNode; }
      return false;
    }
    matches(sel) { return matchesSelector(this, sel); }
    closest(sel) {
      let cur = this;
      while (cur && cur.nodeType === 1) {
        if (matchesSelector(cur, sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    querySelector(sel) {
      for (const child of this.children) {
        if (matchesSelector(child, sel)) return child;
        const found = child.querySelector(sel);
        if (found) return found;
      }
      return null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = node => {
        for (const child of node.children) {
          if (matchesSelector(child, sel)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    getBoundingClientRect() {
      const m = this.id.match(/^spread-(\d+)$/);
      if (m) {
        const y = 900 + Number(m[1]) * 120 - win.scrollY;
        return { left: 100, top: y, right: 500, bottom: y + 260, width: 400, height: 260 };
      }
      return { left: 0, top: 0, right: 1440, bottom: 900, width: 1440, height: 900 };
    }
    scrollIntoView() {
      const m = this.id.match(/^spread-(\d+)$/);
      if (m) win.scrollTo({ top: 900 + Number(m[1]) * 120 - 300 });
      else if (this.id === "journeys" || this.id === "contents") win.scrollTo({ top: 900 });
    }
    scrollTo() {}
    focus() { doc.activeElement = this; }
    showModal() { this.open = true; }
    close() { this.open = false; }
    setPointerCapture() {}
    getAnimations() { return []; }
    animate() { return { cancel() {}, set onfinish(fn) { setTimeout(fn, 5); } }; }
    dispatchEvent(event) {
      if (!event.target) event.target = this;
      let cur = this;
      while (cur) {
        cur._invokeListeners(event);
        if (event._stopped) break;
        cur = cur.parentNode;
      }
      if (!event._stopped && this.isConnected) {
        doc._invokeListeners(event);
        if (!event._stopped) win._invokeListeners(event);
      }
      return !event.defaultPrevented;
    }
  }

  function decodeEntities(text) {
    return text.replaceAll("&nbsp;", "\u00a0").replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
  }

  function parseInto(root, html) {
    const stack = [root];
    const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = tokenRe.exec(html))) {
      const [, closeTag, openTag, attrStr, selfClose, text] = m;
      const top = stack.at(-1);
      if (text) {
        if (top.children.length === 0) top._text += decodeEntities(text);
        else {
          const span = new MiniElement("text-node");
          span._text = decodeEntities(text);
          span.parentNode = top;
          top.children.push(span);
        }
      } else if (closeTag) {
        const lower = closeTag.toLowerCase();
        for (let k = stack.length - 1; k > 0; k--) {
          if (stack[k].tagName.toLowerCase() === lower) {
            stack.length = k;
            break;
          }
        }
      } else if (openTag) {
        const el = new MiniElement(openTag);
        const attrRe = /([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
        let am;
        while ((am = attrRe.exec(attrStr))) {
          const val = am[2] ?? am[3] ?? am[4] ?? "";
          el.setAttribute(am[1], decodeEntities(val));
        }
        el.parentNode = top;
        top.children.push(el);
        if (!selfClose && !VOID_TAGS.has(openTag.toLowerCase())) stack.push(el);
      }
    }
  }

  class MiniEvent {
    constructor(type, init = {}) {
      Object.assign(this, init);
      this.type = type;
      this.bubbles = init.bubbles ?? true;
      this.defaultPrevented = false;
      this._stopped = false;
    }
    preventDefault() { this.defaultPrevented = true; }
    stopPropagation() { this._stopped = true; }
    stopImmediatePropagation() { this._stopped = true; }
  }

  doc = new MiniTarget();
  doc.title = "";
  doc.hidden = false;
  doc.documentElement = new MiniElement("html");
  doc.body = new MiniElement("body");
  const mainEl = new MiniElement("main");
  mainEl.id = "app";
  doc.body.append(mainEl);
  doc.documentElement.append(doc.body);
  doc.activeElement = doc.body;
  doc.createElement = tag => new MiniElement(tag);
  doc.querySelector = sel => doc.documentElement.querySelector(sel);
  doc.querySelectorAll = sel => doc.documentElement.querySelectorAll(sel);
  if (viewTransitions) {
    doc.startViewTransition = cb => {
      let resolveFinished;
      const finished = new Promise(r => { resolveFinished = r; });
      let settled = false;
      const finish = () => { if (!settled) { settled = true; resolveFinished(); } };
      Promise.resolve().then(() => {
        try { cb(); } catch (err) { errors.push(err); }
        const id = setTimeout(finish, vtDuration);
        timers.add(id);
      });
      return { finished, skipTransition: finish };
    };
  }

  let curUrl = new URL(initialUrl);
  const historyStack = [{ url: curUrl.href, state: null }];
  let historyIdx = 0;

  const locationObj = {
    get href() { return curUrl.href; },
    get origin() { return curUrl.origin; },
    get pathname() { return curUrl.pathname; },
    get hash() { return curUrl.hash; },
    assign(u) {
      curUrl = new URL(u, curUrl.href);
      historyStack.splice(historyIdx + 1);
      historyStack.push({ url: curUrl.href, state: null });
      historyIdx++;
    },
  };

  const historyObj = {
    scrollRestoration: "auto",
    get state() { return historyStack[historyIdx].state; },
    pushState(state, _, url) {
      if (url) curUrl = new URL(url, curUrl.href);
      historyStack.splice(historyIdx + 1);
      historyStack.push({ url: curUrl.href, state: structuredClone(state) });
      historyIdx++;
    },
    replaceState(state, _, url) {
      if (url) curUrl = new URL(url, curUrl.href);
      historyStack[historyIdx] = { url: curUrl.href, state: structuredClone(state) };
    },
    back() {
      if (historyIdx <= 0) return;
      historyIdx--;
      curUrl = new URL(historyStack[historyIdx].url);
      win.dispatchEvent(new MiniEvent("popstate", { state: structuredClone(historyStack[historyIdx].state) }));
    },
    forward() {
      if (historyIdx >= historyStack.length - 1) return;
      historyIdx++;
      curUrl = new URL(historyStack[historyIdx].url);
      win.dispatchEvent(new MiniEvent("popstate", { state: structuredClone(historyStack[historyIdx].state) }));
    },
  };

  const store = new Map();
  const localStorageObj = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k),
  };

  const intersections = new Map();
  function intersect(target, intersectionRatio, top = 0) {
    intersections.get(target)?.([{ target, intersectionRatio, isIntersecting: intersectionRatio > 0, boundingClientRect: { top } }]);
  }
  win = new MiniTarget();
  Object.assign(win, {
    window: null,
    document: doc,
    location: locationObj,
    history: historyObj,
    localStorage: localStorageObj,
    navigator: { connection },
    innerWidth: 1440,
    innerHeight: 900,
    scrollY: 0,
    scrollTo(arg, y) {
      win.scrollY = typeof arg === "object" ? Number(arg.top || 0) : Number(y || 0);
      win.dispatchEvent(new MiniEvent("scroll"));
    },
    matchMedia: query => ({
      matches: Boolean(reducedMotion && String(query).includes("prefers-reduced-motion")),
      addEventListener() {},
      removeEventListener() {},
    }),
    getComputedStyle: () => ({ position: "static" }),
    requestAnimationFrame: fn => {
      const id = setTimeout(() => fn(performance.now()), 4);
      timers.add(id);
      return id;
    },
    cancelAnimationFrame: id => { timers.delete(id); clearTimeout(id); },
    setTimeout: (fn, ms = 0) => {
      const id = setTimeout(() => {
        timers.delete(id);
        try { fn(); } catch (err) { errors.push(err); }
      }, ms);
      timers.add(id);
      return id;
    },
    clearTimeout: id => { timers.delete(id); clearTimeout(id); },
    performance,
    URL,
    Event: MiniEvent,
    CustomEvent: class extends MiniEvent { constructor(t, i) { super(t, i); this.detail = i?.detail; } },
    HashChangeEvent: class extends MiniEvent { constructor(t = "hashchange", i) { super(t, i); } },
    AbortController,
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class {
      constructor(cb) { this._cb = cb; }
      observe(target) {
        intersections.set(target, this._cb);
        queueMicrotask(() => {
          const hero = target.matches(".hero, .album-hero");
          intersect(target, hero && win.scrollY >= win.innerHeight ? 0 : 1);
        });
      }
      unobserve(target) { intersections.delete(target); }
      disconnect() {
        for (const [target, cb] of intersections) if (cb === this._cb) intersections.delete(target);
      }
    },
    Image: class extends MiniElement {
      constructor() { super("img"); }
    },
    console,
  });
  win.window = win;
  win.addEventListener = win.addEventListener.bind(win);
  win.removeEventListener = win.removeEventListener.bind(win);
  win.dispatchEvent = win.dispatchEvent.bind(win);

  function wrapEsm(code, modName) {
    const exported = [];
    let transformed = code
      .replace(
        /import\s*\{([^}]+)\}\s*from\s*"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"\s*;?/g,
        (_, names, dep) => `const { ${names.replace(/\s+as\s+/g, ": ")} } = __modules["${dep}"];`,
      )
      .replace(
        /import\(\s*"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"\s*\)/g,
        (_, dep) => `Promise.resolve(__modules["${dep}"])`,
      );
    transformed = transformed
      .replace(/export\s+async\s+function\s+([\w$]+)/g, (_, name) => { exported.push(name); return `async function ${name}`; })
      .replace(/export\s+function\s+([\w$]+)/g, (_, name) => { exported.push(name); return `function ${name}`; })
      .replace(/export\s+const\s+([\w$]+)\s*=/g, (_, name) => { exported.push(name); return `const ${name} =`; });
    return `(function(__exports, __modules) {\n${transformed}\nObject.assign(__exports, { ${exported.join(", ")} });\n})(__modules["${modName}"] = {}, __modules);\n`;
  }

  let catalogCode = catalogSource ?? await readFile(built("quiet/catalog.js"), "utf8");
  if (reverseAlbums) catalogCode += "\nalbums.reverse();\n";
  if (mutateCatalog) catalogCode += `\n(${mutateCatalog.toString()})(albums, heroSlides);\n`;

  let mainCode = await readFile(new URL("homepage/quiet/main.js", import.meta.url), "utf8");
  if (heroIntervalMs !== null) {
    mainCode = mainCode.replace(/HERO_INTERVAL_MS\s*=\s*\d+/, `HERO_INTERVAL_MS = ${Number(heroIntervalMs)}`);
  }

  const scripts = [
    ["catalog.js", catalogCode],
    ["shared.js", await readFile(new URL("homepage/quiet/shared.js", import.meta.url), "utf8")],
    ["gestures.js", await readFile(new URL("homepage/quiet/gestures.js", import.meta.url), "utf8")],
    ["viewer.js", await readFile(new URL("homepage/quiet/viewer.js", import.meta.url), "utf8")],
    ["main.js", mainCode],
  ];

  win.__modules = {};
  for (const [name, src] of scripts) {
    runInNewContext(wrapEsm(src, name), win, { filename: name });
  }
  await new Promise(resolve => setImmediate(resolve));

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const click = el => {
    assert.ok(el, "click target missing");
    el.dispatchEvent(new MiniEvent("click", { button: 0 }));
  };
  const cleanup = () => {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  };

  return { win, doc, MiniEvent, wait, click, intersect, errors, cleanup };
}

test("journeys reveal resets only after returning to the homepage hero", async () => {
  const { win, doc, intersect, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/#journeys",
  });
  try {
    const stage = doc.querySelector("#journeys");
    const waiting = () => stage.classList.contains("awaiting-entry");
    assert.equal(waiting(), false, "a direct link shows the stage immediately");
    intersect(stage, 0, win.innerHeight);
    assert.equal(waiting(), true);
    intersect(stage, .05, 855);
    assert.equal(waiting(), true, "a small scroll should not start the entrance");
    intersect(stage, .3, 630);
    assert.equal(waiting(), false);
    intersect(stage, 0, -900);
    assert.equal(waiting(), false, "scrolling to the footer should not reset the entrance");
    intersect(stage, 0, win.innerHeight);
    assert.equal(waiting(), true);
    intersect(stage, 1);
    assert.equal(waiting(), false, "a fast scroll may skip intermediate frames");
  } finally {
    cleanup();
  }
});

test("Fragments opens on SCU and shows only the selected name and year in the directory", async () => {
  const { doc, click, cleanup } = await bootQuietApp();
  try {
    const title = doc.querySelector("h1.signature");
    const glyphs = title.querySelectorAll("span");
    assert.equal(title.getAttribute("aria-label"), "Fragments 拾零");
    assert.equal(glyphs.map(el => el.textContent).join(""), "Fragments\u00a0拾零");
    glyphs.forEach((el, i) => {
      assert.equal(el.getAttribute("aria-hidden"), "true");
      assert.equal(el.style.animationDelay, i * 55 + "ms");
    });
    assert.equal(doc.querySelector(".signature p"), null);
    const tabs = doc.querySelectorAll(".catalog-item");
    assert.deepEqual(tabs.map(tab => tab.dataset.slug), ["scu", "japan", "singapore"]);
    assert.equal(doc.querySelector(".catalog-item.active").dataset.slug, "scu");
    for (const [i, label] of ["四川大学·2026", "日本·2026", "新加坡·2026"].entries()) {
      if (i) click(tabs[i]);
      assert.equal(doc.querySelector(".stage-detail").textContent.trim(), label);
      assert.equal(doc.querySelector(".stage-book.active").id, tabs[i].dataset.slug);
      assert.equal(doc.querySelector(".ordinal-current").textContent, "0" + (i + 1));
    }
  } finally {
    cleanup();
  }
});

test("regression #1: browser back during active transitions keeps URL, view, active album and shortcuts synchronized", async () => {
  const { win, doc, MiniEvent, wait, click, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/#journeys",
    vtDuration: 240,
  });
  try {
    assert.equal(win.scrollY, 900);
    click(doc.querySelector('.catalog-item[data-slug="japan"]'));
    const startTransition = doc.startViewTransition;
    let openedAtSnapshot = false;
    doc.startViewTransition = callback => {
      if (doc.documentElement.dataset.vt === "book-open") {
        openedAtSnapshot = Boolean(doc.querySelector("#japan .open-book.opening"));
      }
      return startTransition(callback);
    };
    // Open Japan book, then press Back 90ms after URL enters /journeys/japan/ while VT is still running
    click(doc.querySelector("#japan .open-book"));
    await wait(330);
    assert.ok(openedAtSnapshot, "the book must stay open until the spread snapshot is captured");
    assert.equal(win.location.pathname, "/journeys/japan/");
    await wait(90);
    win.history.back();
    await wait(120);
    assert.equal(win.location.pathname + win.location.hash, "/#journeys");
    assert.equal(doc.title, "Fragments · 拾零");
    assert.equal(win.scrollY, 900);
    assert.equal(doc.querySelector(".catalog-item.active")?.dataset.slug, "japan");

    // Enter Japan album, click Start Viewing, press Back 75ms into cover transition, then press ArrowRight
    await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/japan/");
    await wait(280);
    click(doc.querySelector(".start a"));
    await wait(75);
    assert.equal(win.location.pathname, "/journeys/japan/view/");
    win.history.back();
    await wait(60);
    assert.equal(win.location.pathname, "/journeys/japan/");
    assert.equal(doc.title, "Japan · After the Lights");
    win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
    await wait(40);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/", "unmounted viewer must not write #1 onto album URL");

    // Rapid consecutive Back across two routes
    click(doc.querySelector("#spread-5"));
    await wait(40);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/view/#5");
    win.history.back();
    win.history.back();
    await wait(80);
    assert.equal(win.location.pathname + win.location.hash, "/#journeys");
    assert.equal(doc.querySelector(".catalog-item.active")?.dataset.slug, "japan");
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("back to the album intro cancels a pending thumbnail navigation before image decoding finishes", async () => {
  const { win, doc, wait, click, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/japan/",
  });
  try {
    click(doc.querySelector("a.scroll"));
    let finishDecode;
    win.Image.prototype.decode = () => new Promise(resolve => { finishDecode = resolve; });
    click(doc.querySelector("#spread-5"));
    assert.equal(typeof finishDecode, "function");
    win.history.back();
    finishDecode();
    await wait(200);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/");
    assert.ok(doc.querySelector(".album-hero"));
    assert.equal(win.localStorage.getItem("japan-reading"), null);
    win.history.forward();
    assert.equal(win.location.hash, "#contents");
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("viewer back arrow opens the album intro at the top and preserves the resume link", async () => {
  const { win, doc, click, wait, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/singapore/view/#2",
  });
  try {
    click(doc.querySelector(".rail .return"));
    await wait(0);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/singapore/");
    assert.equal(win.scrollY, 0);
    assert.equal(doc.querySelector(".album-hero .resume")?.href, "http://127.0.0.1:4180/journeys/singapore/view/#2");
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("regression #2: exiting viewer after a single-click cancels the 260ms turn timer without mutating saved progress", async () => {
  for (const delay of [30, 100]) {
    const { win, doc, MiniEvent, wait, errors, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/journeys/japan/view/#19",
    });
    try {
      await wait(40);
      const canvas = doc.querySelector(".canvas");
      assert.ok(canvas);
      canvas.dispatchEvent(new MiniEvent("pointerdown", { pointerId: 1, button: 0, clientX: 1180, clientY: 420, pointerType: "mouse" }));
      canvas.dispatchEvent(new MiniEvent("pointerup", { pointerId: 1, button: 0, clientX: 1180, clientY: 420, pointerType: "mouse" }));
      await wait(delay);
      win.dispatchEvent(new MiniEvent("keydown", { key: "Escape" }));
      await wait(340);
      assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/#spread-19");
      assert.equal(JSON.parse(win.localStorage.getItem("japan-reading")).position, 19);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }
});

test("regression #3: browser back restores exact scrolled position for both #contents and #spread-N origins", async () => {
  const { win, doc, wait, click, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/japan/",
  });
  try {
    // Origin 1: #contents scrolled down to 5733px
    click(doc.querySelector("a.scroll"));
    await wait(30);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/#contents");
    win.scrollTo({ top: 5733 });
    await wait(20);
    click(doc.querySelector("#spread-40"));
    await wait(200);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/view/#40");
    win.history.back();
    await wait(200);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/#contents");
    assert.equal(win.scrollY, 5733);
    win.history.forward();
    await wait(200);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/view/#40");

    // Origin 2: #spread-12 anchor scrolled down manually to 5733px before opening #spread-40
    await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/japan/#spread-12");
    await wait(200);
    const directAnchorY = win.scrollY;
    assert.ok(directAnchorY > 1500, "fresh #spread-12 navigation should position to anchor");
    assert.equal(doc.querySelector(".tile.selected")?.id, "spread-12");
    win.scrollTo({ top: 5733 });
    await wait(20);
    click(doc.querySelector("#spread-40"));
    await wait(200);
    const startTransition = doc.startViewTransition;
    let thumbnailTransition;
    doc.startViewTransition = callback => startTransition(() => {
      callback();
      thumbnailTransition = doc.querySelector("#spread-40 img")?.style.viewTransitionName;
    });
    win.history.back();
    await wait(200);
    assert.equal(win.location.pathname + win.location.hash, "/journeys/japan/#spread-12");
    assert.equal(win.scrollY, 5733);
    assert.equal(doc.querySelector(".tile.selected")?.id, "spread-40");
    assert.equal(thumbnailTransition, "art");
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("opening a book uses its landscape original photo for the transition and album intro only", async () => {
  for (const slug of ["japan", "singapore", "scu"]) {
    const { win, doc, wait, click, errors, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/#" + slug,
      reverseAlbums: true,
    });
    try {
      const { albums } = win.__modules["catalog.js"];
      const book = albums.find(album => album.slug === slug);
      const albumSources = new Set(book.heroSlides.map(slide => slide.src));
      const interiorSrc = doc.querySelector(`#${slug} .interior`).src;
      assert.ok(albumSources.has(interiorSrc), `${slug} interior should use one of its landscape originals`);
      click(doc.querySelector(`#${slug} .open-book`));
      await wait(460);
      assert.equal(doc.querySelector(".album-hero .feature").src, interiorSrc);
      assert.equal(doc.querySelector(`#spread-${book.feature} img`).src, book.pages[book.feature].thumb);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }
});

test("home and SCU use the same stair photo and portrait framing on first load", async () => {
  const css = await readFile(built("quiet/site.css"), "utf8");
  assert.match(css, /\.slides img\[data-slide="scu-stair-rail"\]\s*\{\s*object-position:\s*78% center/);
  for (const path of ["/", "/journeys/scu/"]) {
    const { win, doc, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180" + path,
      mutateCatalog: () => {
        const key = location.pathname === "/" ? "last-hero-photo" : "last-hero-photo-scu";
        window.__QUIET_HERO__ = { key, id: "scu-stair-rail" };
      },
    });
    try {
      const photo = win.__modules["catalog.js"].heroSlides.find(slide => slide.id === "scu-stair-rail");
      const image = doc.querySelector(".slides img");
      assert.equal(image.dataset.slide, photo.id);
      assert.equal(image.src, photo.src);
    } finally {
      cleanup();
    }
  }
});

test("each album intro shuffles and auto-rotates its own landscape photos without adjacent repeats", async () => {
  for (const slug of ["japan", "singapore", "scu"]) {
    const { win, doc, MiniEvent, wait, errors, cleanup } = await bootQuietApp({
      initialUrl: `http://127.0.0.1:4180/journeys/${slug}/`,
      heroIntervalMs: 18,
      mutateCatalog: albums => {
        const currentSlug = location.pathname.split("/")[2];
        const target = albums.find(album => album.slug === currentSlug);
        target.heroSlides.length = 3;
        const draws = [0, 0, 0, .99, .99, 0];
        Math.random = () => draws.shift() ?? 0;
        window.sessionStorage = { getItem: () => target.heroSlides[1].id, setItem() {} };
      },
    });
    try {
      const book = win.__modules["catalog.js"].albums.find(album => album.slug === slug);
      const sources = Array.from(book.heroSlides, slide => slide.src);
      assert.equal(doc.querySelector(".album-hero .feature")?.fetchPriority, "high");
      for (let i = 0; i < 60 && doc.querySelectorAll(".album-hero .slides img").length < 6; i++) await wait(10);
      const shown = doc.querySelectorAll(".album-hero .slides img").map(img => img.src);
      assert.ok(shown.length >= 6, `${slug} album hero should rotate across full rounds, got ${shown.length}`);
      assert.notEqual(shown[0], sources[1], `${slug} reload should not repeat the last shown photo`);
      assert.notEqual(shown[2], shown[3], `${slug} round boundary should not repeat adjacent photo`);
      for (const start of [0, 3]) {
        assert.deepEqual(new Set(shown.slice(start, start + 3)), new Set(sources));
      }
      assert.notDeepEqual(shown.slice(0, 3), shown.slice(3, 6));

      // Hidden tab pauses album hero rotation until visible again
      doc.hidden = true;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      const countWhileHidden = doc.querySelectorAll(".album-hero .slides img").length;
      await wait(70);
      assert.equal(doc.querySelectorAll(".album-hero .slides img").length, countWhileHidden);
      doc.hidden = false;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      await wait(60);
      assert.ok(doc.querySelectorAll(".album-hero .slides img").length > countWhileHidden);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }
});

test("homepage shuffles complete rounds and avoids adjacent repeats on reload and between rounds", async () => {
  const { win, doc, wait, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/",
    heroIntervalMs: 12,
    mutateCatalog: (_albums, slides) => {
      slides.length = 3;
      // Force a collision with the previous photo on both shuffles.
      const draws = [0, 0, 0, .99, .99, 0];
      Math.random = () => draws.shift() ?? 0;
      window.sessionStorage = { getItem: () => slides[1].id, setItem() {} };
    },
  });
  try {
    const { heroSlides } = win.__modules["catalog.js"];
    const sources = Array.from(heroSlides, slide => slide.src);
    for (let i = 0; i < 50 && doc.querySelectorAll(".slides img").length < 6; i++) await wait(10);
    const shown = doc.querySelectorAll(".slides img").map(img => img.src);
    assert.notEqual(shown[0], sources[1]);
    assert.notEqual(shown[2], shown[3]);
    for (const start of [0, 3]) {
      assert.deepEqual(new Set(shown.slice(start, start + 3)), new Set(sources));
    }
    assert.notDeepEqual(shown.slice(0, 3), shown.slice(3, 6));
  } finally {
    cleanup();
  }
});

test("regression #4: homepage hero auto-rotates original photos without captions or manual controls while keeping about backdrop intact", async () => {
  for (const reverseAlbums of [false, true]) {
    const { win, doc, MiniEvent, wait, errors, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/",
      reverseAlbums,
      heroIntervalMs: 35,
    });
    try {
      await wait(15);
      // Caption and manual cycle controls must be absent on the homepage hero
      for (const removedSelector of [".caption", ".cycle", ".hero-bottom", ".prev", ".next", ".timer", ".counter"]) {
        assert.equal(doc.querySelector(removedSelector), null, `unexpected element ${removedSelector}`);
      }
      assert.equal(doc.querySelector(".hero a.scroll")?.getAttribute("href"), "/#journeys");

      const firstImg = doc.querySelector(".slides img:last-child");
      assert.ok(win.__modules["catalog.js"].heroSlides.some(slide => slide.src === firstImg?.src));
      assert.equal(firstImg.fetchPriority, "high");

      const slugs = doc.querySelectorAll(".catalog-item").map(el => el.dataset.slug);
      const expectedSlugs = Array.from(win.__modules["catalog.js"].albums, album => album.slug);
      assert.deepEqual(slugs, expectedSlugs);

      // Automatic timer rotation advances across the expanded original-photo slides without clicks
      const seenSlides = new Set([firstImg.src]);
      await wait(140);
      for (const img of doc.querySelectorAll(".slides img")) seenSlides.add(img.src);
      const latestSrc = doc.querySelector(".slides img:last-child")?.src || "";
      seenSlides.add(latestSrc);
      assert.ok(seenSlides.size >= 3, `expected auto-rotation across >=3 slides, saw ${seenSlides.size}`);
      assert.ok([...seenSlides].every(src => src.startsWith("/art/hero-") && src.endsWith(".webp")));

      // Hidden tab pauses automatic switching until visible again
      doc.hidden = true;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      const pausedAtSrc = doc.querySelector(".slides img:last-child")?.src;
      await wait(95);
      assert.equal(doc.querySelector(".slides img:last-child")?.src, pausedAtSrc, "hidden tab must pause hero auto-rotation");
      doc.hidden = false;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      await wait(65);
      assert.notEqual(doc.querySelector(".slides img:last-child")?.src, pausedAtSrc, "visible tab must resume hero auto-rotation");

      // Render About page and verify Shoreline backdrop is preserved regardless of order
      await win.__modules["main.js"].navigate("http://127.0.0.1:4180/about/");
      await wait(200);
      const aboutStyle = doc.querySelector(".about-image")?.getAttribute("style") || "";
      assert.match(aboutStyle, /background-image:url\(['"][^'"]+\.webp[^'"]*['"]\)/);
      assert.equal(doc.querySelectorAll(".about > div").length, 1);
      const aboutText = doc.querySelector(".about")?.textContent || "";
      assert.match(aboutText, /关于画册/);
      assert.doesNotMatch(aboutText, /AI|ImageGen|Creative process|制作说明|声明/i);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }

  // Fallback check when heroSlides is empty
  const fallbackApp = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/",
    mutateCatalog: (_albums, slides) => { slides.length = 0; },
  });
  try {
    await fallbackApp.wait(40);
    assert.equal(fallbackApp.win.__modules["main.js"].HERO_INTERVAL_MS, 5500);
    assert.ok(fallbackApp.doc.querySelector(".slides img:last-child")?.src.includes(".webp"));
    assert.equal(fallbackApp.errors.length, 0);
  } finally {
    fallbackApp.cleanup();
  }
});

for (const [slug, count] of [["scu", scuCount], ["japan", 53], ["singapore", 23]]) {
  test(`${slug} keeps the page counter in sync with the manual scrubber`, async () => {
    const { win, doc, MiniEvent, click, wait, errors, cleanup } = await bootQuietApp({
      initialUrl: `http://127.0.0.1:4180/journeys/${slug}/view/#10`,
    });
    try {
      const app = doc.querySelector("#app");
      const canvas = doc.querySelector(".canvas");
      assert.ok(doc.querySelector(".hud .progress"));
      const counter = doc.querySelector(".page-count");
      assert.equal(counter.getAttribute("aria-label"), `第 10 跨，共 ${count} 跨`);
      assert.equal(counter.querySelector("span").getAttribute("aria-hidden"), "true");
      assert.equal(doc.querySelectorAll(".page-count b").length, 2);
      assert.equal(app.classList.contains("controls"), false);
      for (const type of ["pointerdown", "pointerup"]) {
        canvas.dispatchEvent(new MiniEvent(type, { pointerId: 1, pointerType: "mouse", clientX: 720, clientY: 420, button: 0 }));
      }
      await wait(300);
      assert.equal(app.classList.contains("controls"), true);
      const slider = doc.querySelector(".progress input");
      slider.value = "12";
      slider.oninput();
      assert.equal(counter.getAttribute("aria-label"), `第 12 跨，共 ${count} 跨`);
      slider.onchange();
      assert.equal(win.location.hash, "#12");
      assert.equal(app.classList.contains("controls"), false);
      win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
      win.dispatchEvent(new MiniEvent("pointermove", { pointerType: "mouse" }));
      assert.equal(app.classList.contains("controls"), false);
      assert.equal(doc.querySelector(".page-count").getAttribute("aria-label"), `第 13 跨，共 ${count} 跨`);
      assert.equal(doc.querySelector(".percent").textContent, Math.round(1300 / count) + "%");
      assert.deepEqual(counter.querySelectorAll("b").map(el => Number(el.dataset.position) % 10), [1, 3]);
      const album = win.__modules["catalog.js"].albums.find(item => item.slug === slug);
      assert.equal(slider.getAttribute("aria-valuetext"), album.pages[13].title);
      click(doc.querySelector(".rail .menu"));
      click(doc.querySelector(".covers button"));
      assert.equal(counter.textContent, "封面");
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  });
}

test("the side counter rolls without a floating bar or reserved control space", async () => {
  const css = await readFile(built("quiet/viewer.css"), "utf8");
  assert.match(css, /\.canvas, \.frame\s*\{[^}]*inset:\s*0;/);
  assert.match(css, /\.hud\s*\{[^}]*position:\s*absolute;/);
  assert.doesNotMatch(css, /\.idle \.page-count|\.status\b|--page-height/);

  const { doc, click, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/scu/view/#19",
  });
  try {
    const app = doc.querySelector("#app");
    assert.equal(doc.querySelector(".status"), null);
    assert.equal(doc.querySelectorAll(".page-count").length, 1);
    assert.equal(doc.querySelectorAll(".page-count b").length, 2);
    const expand = doc.querySelector(".mobile-bar .expand");
    app.classList.add("controls");
    click(expand);
    assert.ok(app.classList.contains("immersive"));
    assert.equal(app.classList.contains("controls"), false);
    click(expand);
    assert.equal(app.classList.contains("immersive"), false);
    assert.equal(app.dataset.viewerPage, "19");

    const slider = doc.querySelector(".progress input");
    slider.getBoundingClientRect = () => ({ left: 0, bottom: 400, width: 22, height: 400 });
    slider.onpointermove({ clientX: 11, clientY: 400 });
    assert.equal(doc.querySelector(".preview small").textContent, "01");
    slider.onpointermove({ clientX: 11, clientY: 0 });
    assert.equal(doc.querySelector(".preview small").textContent, String(scuCount));
  } finally {
    cleanup();
  }
});

test("chapter indexes cover each printed spread once and return focus after jumps and dismissal", async () => {
  for (const [slug, starts, current, name] of [
    ["scu", [1, 2, 3, 12, 17, 22, 27, scuCount], 11, "隙 · In Between"],
    ["japan", [1, 29, 37], 34, "君の名は。"],
    ["singapore", [1, 7, 11, 14, 19], 13, "Palms toward Sultan Mosque"],
  ]) {
    const { doc, win, click, MiniEvent, cleanup } = await bootQuietApp({
      initialUrl: `http://127.0.0.1:4180/journeys/${slug}/view/#${current}`,
    });
    try {
      const book = win.__modules["catalog.js"].albums.find(b => b.slug === slug);
      const index = doc.querySelector(".hud .grid-open");
      const sheet = doc.querySelector(".sheet");
      click(index);
      assert.equal(sheet.open, true);
      assert.equal(sheet.getAttribute("aria-label"), "索引");
      assert.equal(doc.activeElement, sheet.querySelector('[aria-pressed="true"]'));
      assert.ok(doc.activeElement.textContent.startsWith(name));
      assert.equal(sheet.querySelector('[aria-current="page"]').dataset.to, String(current));
      const buttons = sheet.querySelectorAll("[data-chapter]");
      assert.equal(buttons.length, starts.length);
      for (const [i, button] of buttons.entries()) {
        click(button);
        const tiles = sheet.querySelectorAll(".tile");
        const end = starts[i + 1] ?? book.count + 1;
        assert.equal(tiles.length, end - starts[i]);
        for (const [j, tile] of tiles.entries()) {
          const n = starts[i] + j;
          assert.equal(tile.dataset.to, String(n));
          assert.equal(tile.querySelector("em").textContent, book.pages[n].title);
          assert.equal(tile.querySelector("img").getAttribute("src"), book.pages[n].thumb);
        }
      }
      click(sheet.querySelector(".tile"));
      assert.equal(win.location.hash, "#" + starts.at(-1));
      assert.equal(sheet.open, false);
      assert.equal(doc.activeElement, index);
      win.dispatchEvent(new MiniEvent("keydown", { key: "g" }));
      assert.equal(sheet.open, true);
      win.dispatchEvent(new MiniEvent("keydown", { key: "Escape" }));
      assert.equal(sheet.open, false);
      click(index);
      click(sheet);
      assert.equal(sheet.open, false);
      assert.equal(doc.activeElement, index);
    } finally {
      cleanup();
    }
  }
});

test("reduced motion lands directly on the selected tab, progress and 09 ↔ 10 digits", async () => {
  const { doc, win, click, MiniEvent, cleanup } = await bootQuietApp({ reducedMotion: true });
  try {
    assert.equal(doc.querySelector(".signature.enter"), null);
    const tab = doc.querySelectorAll(".catalog-item")[2];
    tab.offsetTop = 170;
    click(tab);
    assert.equal(doc.querySelector(".tab-line").style.getPropertyValue("--y"), "970px");
    await win.__modules["main.js"].navigate("/journeys/scu/view/#9");
    const digits = () => doc.querySelectorAll(".page-count b").map(el => Number(el.dataset.position) % 10);
    assert.deepEqual(digits(), [0, 9]);
    win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
    assert.deepEqual(digits(), [1, 0]);
    assert.equal(doc.querySelector(".percent").textContent, Math.round(1000 / scuCount) + "%");
    const ratio = Number(doc.querySelector(".hud").style.getPropertyValue("--progress"));
    assert.ok(Math.abs(ratio - 10 / scuCount) < 1e-6);
    win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowLeft" }));
    assert.deepEqual(digits(), [0, 9]);
    await win.__modules["main.js"].navigate("/");
    assert.equal(doc.querySelector(".signature.enter"), null);
  } finally {
    cleanup();
  }
});

test("SCU preserves previous five-chapter samples' reading positions and leaves inserted spreads unread", async () => {
  const { win, cleanup } = await bootQuietApp();
  try {
    const { saved } = win.__modules["shared.js"];
    const book = win.__modules["catalog.js"].albums.find(b => b.slug === "scu");
    const sample31 = [
      "dedication", "introduction", "balcony", "books", "pottery", "keepsakes", "stairs",
      "corridor", "glass", "cosmos", "glance", "tilt", "waterbird", "blossom", "speaker",
      "clock", "jacaranda", "highrise", "cloud", "ginkgo", "railing", "bridge", "leaves",
      "fallen", "rooftops", "sunlight", "reflection", "afterglow", "lake", "lamps", "closing",
    ];
    const sample25 = [
      "dedication", "introduction", "balcony", "books", "stairs", "glass", "cosmos", "glance",
      "tilt", "waterbird", "blossom", "speaker", "clock", "jacaranda", "cloud", "ginkgo",
      "railing", "bridge", "leaves", "rooftops", "sunlight", "reflection", "lake", "lamps", "closing",
    ];
    const sample35 = Array.from(book.pages.slice(1), page => page.id).filter(id => id !== "stair-rail");
    const sample34 = sample35.filter(id => id !== "lake-canopy");
    for (const ids of [sample35, sample34, sample31, sample25, sample25.filter(id => id !== "waterbird")]) {
      const count = ids.length;
      const seen = ids.map((_, i) => i + 1);
      for (let position = 0; position <= count + 1; position++) {
        win.localStorage.setItem("scu-reading", JSON.stringify({ count, position, seen }));
        const record = saved(book);
        assert.equal(record.count, scuCount);
        if (position > 0 && position <= count) {
          assert.equal(book.pages[record.position].id, ids[position - 1]);
        } else {
          assert.equal(record.position, position === 0 ? 0 : book.pages.length - 1);
        }
        assert.deepEqual(Array.from(record.seen, n => book.pages[n].id), ids);
        assert.equal(saved(book).position, record.position);
      }
    }
    win.localStorage.setItem("scu-reading", JSON.stringify({ count: 34, position: 35, seen: [1, 34] }));
    assert.equal(saved(book).position, scuCount, "saved back-cover position clamps to the final spread once back cover is removed");
  } finally {
    cleanup();
  }
});

test("Singapore resumes the same photos after moving Little India Arcade next to Serangoon Road", async () => {
  const { win, cleanup } = await bootQuietApp();
  try {
    const { saved, saveReading } = win.__modules["shared.js"];
    const book = win.__modules["catalog.js"].albums.find(b => b.slug === "singapore");
    const key = "singapore-reading";
    for (const count of [22, 23]) {
      const offset = 23 - count;
      const seen = [12, 13, 21, 22, 23].map(n => n - offset);
      for (const [old, id] of [[12, "s08"], [13, "s09"], [21, "s16"], [22, "s17"], [23, "s18"]]) {
        win.localStorage.setItem(key, JSON.stringify({ count, seen, position: old - offset }));
        const record = saved(book);
        assert.equal(book.pages[record.position].id, id);
        assert.deepEqual(Array.from(record.seen), [12, 14, 22, 13, 23]);
        assert.equal(saved(book).position, record.position);
      }
      win.localStorage.setItem(key, JSON.stringify({ count, seen, position: count + 1 }));
      assert.equal(saved(book).position, 24);
    }
    saveReading(book, 13, new Set([12, 13]));
    assert.equal(saved(book).position, 13);
    assert.deepEqual(Array.from(saved(book).seen), [12, 13]);
  } finally {
    cleanup();
  }
});

test("regression #5: Singapore 23-spread edition migrates legacy 22-spread reading progress once and scopes portrait focal point", async () => {
  const { win, doc, wait, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/",
  });
  try {
    await wait(40);
    // Seed legacy 22-spread progress before visiting Singapore intro page
    const { saved } = win.__modules["shared.js"];
    const plain = value => JSON.parse(JSON.stringify(value));
    win.localStorage.setItem("singapore-reading", JSON.stringify({ position: 8, seen: [1, 2, 3, 8, 22] }));

    // Visiting Singapore intro page triggers migration and renders resume link (#9) + portrait focal hook
    await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/singapore/");
    await wait(200);
    const hero = doc.querySelector(".album-hero");
    assert.equal(hero?.dataset.slug, "singapore");
    assert.equal(doc.querySelector(".resume")?.getAttribute("href"), "/journeys/singapore/view/#9");
    const css = await readFile(built("quiet/site.css"), "utf8");
    assert.match(css, /\.album-hero\[data-slug="singapore"\]\s+\.feature\s*\{\s*object-position:\s*90%\s+center;/);

    // Persisted record is migrated and idempotent on subsequent reads (never double-shifted)
    const book = { slug: "singapore", count: 23 };
    const expected = { position: 9, seen: [1, 2, 4, 9, 23], count: 23, orderVersion: 2 };
    assert.deepEqual(plain(saved(book)), expected);
    assert.deepEqual(plain(saved(book)), expected);

    // Japan progress is unaffected
    win.localStorage.setItem("japan-reading", JSON.stringify({ position: 14, seen: [1, 14] }));
    assert.deepEqual(plain(saved({ slug: "japan", count: 53 })), { position: 14, seen: [1, 14] });
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("standard albums/<slug>/album.json builds, versions, routes and renders without editing site code", async () => {
  const repoRoot = fileURLToPath(new URL(".", import.meta.url));
  const tempRoot = await mkdtemp(join(tmpdir(), "quiet-new-album-"));
  try {
    for (const dir of ["japan", "singapore", "homepage", "node_modules"]) {
      await symlink(join(repoRoot, dir), join(tempRoot, dir));
    }
    const kyotoDir = join(tempRoot, "albums/kyoto");
    await mkdir(join(kyotoDir, "spreads"), { recursive: true });
    const coverBuf = await sharp({ create: { width: 768, height: 1024, channels: 3, background: "#231a16" } })
      .webp({ quality: 90 }).toBuffer();
    const backBuf = await sharp({ create: { width: 768, height: 1024, channels: 3, background: "#1a1412" } })
      .png().toBuffer();
    const spread1Buf = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#2b211c" } })
      .webp({ quality: 90 }).toBuffer();
    const spread2Buf = await sharp({ create: { width: 1536, height: 1024, channels: 3, background: "#352822" } })
      .png().toBuffer();
    await writeFile(join(kyotoDir, "cover-front.webp"), coverBuf);
    await writeFile(join(kyotoDir, "cover-back.png"), backBuf);
    await writeFile(join(kyotoDir, "spreads/01.webp"), spread1Buf);
    await writeFile(join(kyotoDir, "spreads/02.png"), spread2Buf);
    await writeFile(join(kyotoDir, "album.json"), JSON.stringify({
      id: "quiet-temples",
      order: 4,
      title: "Kyoto",
      zh: "京都",
      subtitle: "Quiet Temples",
      year: 2027,
      accent: "#C98A63",
      surface: "#12100e",
      intro: "沿着石板路穿过清晨的庭院。",
      feature: "s02",
      featurePosition: "60% center",
      frontCover: "cover-front.webp",
      backCover: "cover-back.png",
      spreads: [
        { id: "s01", title: "Stone Path", file: "spreads/01.webp" },
        { id: "s02", title: "Moss Courtyard", file: "spreads/02.png" },
      ],
    }, null, 2));

    const tempSite = join(tempRoot, "site");
    await mkdir(tempSite, { recursive: true });
    await cp(join(repoRoot, "homepage/index.html"), join(tempSite, "index.html"));
    await cp(join(repoRoot, "homepage/quiet"), join(tempSite, "quiet"), { recursive: true });
    await buildJourneys(tempRoot, tempSite);

    // Static routes and bookmark redirect include the new album
    assert.ok((await stat(join(tempSite, "journeys/kyoto/index.html"))).isFile());
    assert.ok((await stat(join(tempSite, "journeys/kyoto/view/index.html"))).isFile());
    const bookHtml = await readFile(join(tempSite, "book.html"), "utf8");
    const script = bookHtml.match(/<script>([\s\S]+?)<\/script>/)[1];
    let redirectTarget;
    runInNewContext(script, { URLSearchParams, location: { search: "?book=quiet-temples", replace: u => { redirectTarget = u; } } });
    assert.equal(redirectTarget, "/journeys/kyoto/view/");

    // Built catalog and art files match dimensions, lossless WebP copy, and PNG->WebP conversion
    const catalogSource = await readFile(join(tempSite, "quiet/catalog.js"), "utf8");
    const { win, doc, wait, click, errors, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/#journeys",
      catalogSource,
    });
    try {
      const builtAlbums = win.__modules["catalog.js"].albums;
      assert.deepEqual(Array.from(builtAlbums, a => a.slug), ["japan", "singapore", "kyoto"]);
      const kyoto = builtAlbums[2];
      assert.equal(kyoto.count, 2);
      assert.equal(kyoto.pageCount, 6);
      assert.equal(kyoto.feature, 2);
      assert.equal(kyoto.year, 2027);
      assert.equal("/" + kyoto.cover, kyoto.pages[0].src);
      assert.ok(kyoto.pages[0].src.startsWith("/art/kyoto-cover."));
      assert.ok((await readFile(join(tempSite, kyoto.pages[0].src))).equals(coverBuf), "clean WebP cover should not be recompressed");
      assert.ok((await readFile(join(tempSite, kyoto.pages[1].src))).equals(spread1Buf), "clean WebP spread should not be recompressed");
      const convertedMeta = await sharp(await readFile(join(tempSite, kyoto.pages[2].src))).metadata();
      assert.deepEqual([convertedMeta.format, convertedMeta.width, convertedMeta.height], ["webp", 1536, 1024]);

      // Homepage directory shows 3 albums and switches metadata dynamically
      assert.deepEqual(doc.querySelectorAll(".catalog-item").map(el => el.dataset.slug), ["japan", "singapore", "kyoto"]);
      click(doc.querySelector('.catalog-item[data-slug="kyoto"]'));
      assert.equal(doc.querySelector(".detail-meta").textContent, "京都·2027");
      assert.match(doc.querySelector("footer").textContent, /© 2027/);

      // Album page applies custom featurePosition, surface theme, and year
      await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/kyoto/");
      await wait(180);
      assert.equal(doc.querySelector(".album-hero .feature")?.getAttribute("style"), "object-position:60% center");
      assert.equal(doc.querySelector(".album-hero .feature").src, kyoto.pages[kyoto.feature].src);
      assert.equal(doc.documentElement.style.getPropertyValue("--bg"), "#12100e");
      assert.match(doc.querySelector(".description").textContent, /Vol\. 03/);
      assert.match(doc.querySelector(".description").textContent, /京都\s*·\s*Quiet Temples/);
      assert.doesNotMatch(doc.querySelector(".description").textContent, /2027|Spreads/i);

      // Viewer opens cleanly with dynamic year and 2 spreads
      await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/kyoto/view/#2");
      await wait(120);
      assert.match(doc.querySelector(".identity").textContent, /Vol\. 03.*2027/);
      assert.equal(doc.querySelector(".page-count").getAttribute("aria-label"), "第 2 跨，共 2 跨");
      assert.equal(doc.querySelector(".current em").textContent, "Moss Courtyard");

      // About page resets custom surface and dynamically reflects 3 albums
      await win.__modules["main.js"].navigate("http://127.0.0.1:4180/about/");
      await wait(180);
      assert.equal(doc.documentElement._styles.has("--bg"), false);
      assert.match(doc.querySelector(".about").textContent, /三段旅程，三本画册。/);
      assert.match(doc.querySelector(".about").textContent, /京都《Quiet Temples》/);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test("turning past the last page of every album closes the physical book onto its own journeys slot", async () => {
  for (const [slug, lastPage, hasBackCover, expectedStatus] of [
    ["scu", scuCount, false, `第 ${scuCount} 跨，共 ${scuCount} 跨`],
    ["japan", 54, true, "封底"],
    ["singapore", 24, true, "封底"],
  ]) {
    const { win, doc, MiniEvent, wait, errors, cleanup } = await bootQuietApp({
      initialUrl: `http://127.0.0.1:4180/journeys/${slug}/view/#${lastPage + (slug === "scu" ? 1 : 0)}`,
      vtDuration: 80,
    });
    try {
      const album = win.__modules["catalog.js"].albums.find(item => item.slug === slug);
      const lastPageSrc = album.pages[lastPage].src;
      const heroSources = new Set(album.heroSlides.map(slide => slide.src));
      assert.equal(win.location.hash, `#${lastPage}`, `${slug} should clamp at its final page`);
      assert.equal(doc.querySelector(".page-count").getAttribute("aria-label"), expectedStatus);
      if (hasBackCover) assert.equal(doc.querySelector(".page-count").textContent, "封底");
      assert.equal(doc.querySelectorAll(".covers button").length, hasBackCover ? 2 : 1);
      assert.equal(doc.querySelector(".panel .following")?.getAttribute("href"), "/#journeys");
      if (slug === "scu") {
        assert.equal(doc.querySelectorAll(".numbers button").length, scuCount);
      }

      const startTransition = doc.startViewTransition;
      let capturedVt = null;
      let capturedTargetTag = null;
      let capturedTargetSrc = null;
      let capturedBookClasses = null;
      doc.startViewTransition = callback => {
        capturedVt = doc.documentElement.dataset.vt;
        return startTransition(() => {
          callback();
          const named = doc.querySelector("[style*='view-transition-name']");
          capturedTargetTag = named?.className || null;
          capturedTargetSrc = named?.src || null;
          capturedBookClasses = doc.querySelector(`#${slug} .open-book`)?.className || "";
        });
      };

      // Trigger forward turn twice rapidly; the second press must be ignored while closing.
      win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
      win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
      await wait(120);

      assert.equal(doc.querySelector(".handoff"), null, `${slug} must not show a cross-album handoff`);
      assert.equal(win.location.pathname + win.location.hash, "/#journeys");
      assert.ok(doc.querySelector("#journeys"), `${slug} should return to the album selection stage`);
      assert.equal(win.scrollY, 900, `${slug} should land on the journeys stage rather than the hero top`);
      assert.equal(doc.querySelector(".catalog-item.active")?.dataset.slug, slug, `${slug} should remain selected on journeys`);
      assert.equal(doc.querySelector(".stage-book.active")?.id, slug);
      assert.equal(capturedVt, "book-close", `${slug} should use the book-close view transition`);
      assert.equal(capturedTargetSrc, lastPageSrc, `${slug} should morph the exact final page into the book`);

      const bookEl = doc.querySelector(`#${slug} .open-book`);
      if (hasBackCover) {
        assert.match(capturedTargetTag, /\bback-cover\b/);
        assert.match(capturedBookClasses, /\bclosing-back\b/);
        assert.equal(bookEl.classList.contains("is-turning-back"), true, `${slug} should flip back-to-front after morphing`);
        assert.equal(bookEl.querySelector(".back-cover")?.src, lastPageSrc);
      } else {
        assert.match(capturedTargetTag, /\binterior\b/);
        assert.match(capturedBookClasses, /\bclosing\b/);
        assert.equal(bookEl.classList.contains("is-closing"), true, `${slug} should fold its cover shut after morphing`);
        assert.equal(bookEl.querySelector(".interior")?.src, lastPageSrc);
        assert.equal(bookEl.querySelector(".leaf-spread")?.src, lastPageSrc);
      }

      // After the closing settle completes, temporary states and closing artwork are cleaned up.
      await wait(780);
      assert.equal(bookEl.classList.contains("is-closing"), false);
      assert.equal(bookEl.classList.contains("is-turning-back"), false);
      assert.equal(bookEl.querySelector(".back-cover"), null);
      assert.ok(heroSources.has(bookEl.querySelector(".interior").src), `${slug} interior should restore to a landscape hero photo`);
      assert.equal(bookEl.querySelector(".leaf-spread").src, bookEl.querySelector(".interior").src);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }
});

test("book-closing return keeps the finished album selected under reduced motion and without View Transitions", async () => {
  const reducedApp = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/japan/view/#54",
    reducedMotion: true,
  });
  try {
    reducedApp.win.dispatchEvent(new reducedApp.MiniEvent("keydown", { key: "ArrowRight" }));
    await reducedApp.wait(40);
    assert.equal(reducedApp.win.location.pathname + reducedApp.win.location.hash, "/#journeys");
    assert.equal(reducedApp.doc.querySelector(".catalog-item.active")?.dataset.slug, "japan");
    assert.equal(reducedApp.doc.querySelector("#japan .open-book").className, "open-book");
    assert.equal(reducedApp.doc.querySelector("#japan .back-cover"), null);
    assert.deepEqual(reducedApp.errors, []);
  } finally {
    reducedApp.cleanup();
  }

  const noVtApp = await bootQuietApp({
    initialUrl: `http://127.0.0.1:4180/journeys/scu/view/#${scuCount}`,
    viewTransitions: false,
  });
  try {
    const scu = noVtApp.win.__modules["catalog.js"].albums.find(item => item.slug === "scu");
    const heroSources = new Set(scu.heroSlides.map(slide => slide.src));
    noVtApp.win.dispatchEvent(new noVtApp.MiniEvent("keydown", { key: "ArrowRight" }));
    await noVtApp.wait(30);
    const bookEl = noVtApp.doc.querySelector("#scu .open-book");
    assert.equal(noVtApp.doc.querySelector(".catalog-item.active")?.dataset.slug, "scu");
    assert.equal(bookEl.classList.contains("is-closing"), true, "non-VT browsers still run the 3D cover-closing fold");
    assert.equal(bookEl.querySelector(".leaf-spread").src, scu.pages[scuCount].src);
    await noVtApp.wait(760);
    assert.equal(bookEl.classList.contains("is-closing"), false);
    assert.ok(heroSources.has(bookEl.querySelector(".interior").src));
    assert.deepEqual(noVtApp.errors, []);
  } finally {
    noVtApp.cleanup();
  }
});

test("viewer directory drawer stays collapsed by default across desktop viewports and opens/closes on demand", async () => {
  const viewerCss = await readFile(built("quiet/viewer.css"), "utf8");
  assert.doesNotMatch(viewerCss, /150dvh\s*\+\s*260px/, "wide desktop screens must not auto-dock an unclosable sidebar");
  assert.match(viewerCss, /\.panel\s*\{[^}]*position:\s*absolute;[^}]*visibility:\s*hidden;/s);

  const { win, doc, MiniEvent, click, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/scu/view/#5",
  });
  try {
    const app = doc.querySelector("#app");
    const stage = doc.querySelector(".stage");
    assert.equal(app.classList.contains("drawer"), false, "drawer must start closed");
    assert.equal(stage.inert, false);
    assert.equal(doc.querySelector(".page-count").getAttribute("aria-label"), `第 5 跨，共 ${scuCount} 跨`);
    click(doc.querySelector(".rail .menu"));
    assert.equal(app.classList.contains("drawer"), true, "clicking menu opens drawer");
    assert.equal(stage.inert, true);
    assert.equal(doc.activeElement, doc.querySelector(".panel .close"));
    click(doc.querySelector(".panel .close"));
    assert.equal(app.classList.contains("drawer"), false, "clicking close button dismisses drawer");
    assert.equal(stage.inert, false);
    win.dispatchEvent(new MiniEvent("keydown", { key: "i" }));
    assert.equal(app.classList.contains("drawer"), true, "pressing I opens drawer even when static style mock is present");
    win.dispatchEvent(new MiniEvent("keydown", { key: "Escape" }));
    assert.equal(app.classList.contains("drawer"), false, "pressing Escape dismisses drawer");
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("album intros use SCU life for SCU and omit year and spread count across all albums", async () => {
  for (const [slug, expectedSub, expectIntro] of [
    ["scu", "SCU life", false],
    ["japan", "After the Lights", true],
    ["singapore", "Between facades", true],
  ]) {
    const { doc, errors, cleanup } = await bootQuietApp({
      initialUrl: `http://127.0.0.1:4180/journeys/${slug}/`,
    });
    try {
      const desc = doc.querySelector(".album-hero .description");
      assert.equal(desc.querySelector(".subtitle em").textContent, expectedSub);
      assert.equal(Boolean(desc.querySelector("p")), expectIntro);
      assert.doesNotMatch(desc.textContent, /2026|Spreads|摄影样册|成都/i);
      assert.equal(doc.querySelector(".next-journey")?.getAttribute("href"), "/#journeys");
      assert.doesNotMatch(doc.querySelector(".next-journey")?.textContent || "", /Next journey/i);
      if (slug === "scu") {
        assert.equal(doc.querySelectorAll("#contents .tile").length, scuCount);
        assert.ok(doc.querySelector("#spread-" + scuCount));
      }
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }

  const { doc, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/about/",
  });
  try {
    const aboutText = doc.querySelector(".about")?.textContent || "";
    assert.match(aboutText, /四川大学《SCU life》。/);
    assert.doesNotMatch(aboutText, /摄影样册|《SCU life》，/);
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("first-screen resource optimizations prune CJK fonts, preload random heroes, lazy-load viewer and tier media", async () => {
  // 1. Pruned Noto Serif SC CSS & non-blocking font stylesheet + display font preload + SVG favicon
  const notoCss = await readFile(built("quiet/fonts/noto-serif-sc.css"), "utf8");
  assert.ok(Buffer.byteLength(notoCss, "utf8") < 16384, `expected pruned noto-serif-sc.css < 16KB, got ${Buffer.byteLength(notoCss, "utf8")}B`);
  assert.doesNotMatch(notoCss, /-(cyrillic|latin-ext|vietnamese|extra)-/, "unused scripts and 3.4MB extra slice must be pruned");

  const homeHtml = await readFile(built("index.html"), "utf8");
  assert.match(homeHtml, /<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,/);
  assert.match(homeHtml, /<link rel="preload" href="\/quiet\/fonts\/files\/instrument-serif-latin-400-italic\.[0-9a-f]{8}\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.match(homeHtml, /<link rel="stylesheet" href="\/quiet\/fonts\/noto-serif-sc\.css\?v=[0-9a-f]{8}" media="print" onload="this\.media='all'">/);

  // 2. Route-specific modulepreload, viewer CSS lazy loading, and inline hero preload script
  assert.doesNotMatch(homeHtml, /\/quiet\/viewer\.css/, "homepage HTML must not block on viewer.css");
  assert.doesNotMatch(homeHtml, /modulepreload" href="\/quiet\/(viewer|gestures)\.js/, "homepage HTML must not preload viewer modules");
  assert.match(homeHtml, /modulepreload" href="\/quiet\/catalog\.js\?v=[0-9a-f]{8}"/);
  assert.match(homeHtml, /modulepreload" href="\/quiet\/shared\.js\?v=[0-9a-f]{8}"/);
  assert.match(homeHtml, /window\.__QUIET_HERO__=/, "homepage HTML must inline early random hero preloader");
  assert.doesNotMatch(homeHtml, /\/fonts\/(instrument-serif|inter-tight)\.css/);

  const aboutHtml = await readFile(built("about/index.html"), "utf8");
  assert.doesNotMatch(aboutHtml, /window\.__QUIET_HERO__=|\/quiet\/viewer\.css/);

  const scuIntroHtml = await readFile(built("journeys/scu/index.html"), "utf8");
  assert.match(scuIntroHtml, /window\.__QUIET_HERO__=/, "album intro HTML must inline early random hero preloader");
  assert.doesNotMatch(scuIntroHtml, /\/quiet\/viewer\.css/);

  const scuViewerHtml = await readFile(built("journeys/scu/view/index.html"), "utf8");
  assert.match(scuViewerHtml, /\/quiet\/viewer\.css\?v=[0-9a-f]{8}/, "direct viewer route keeps static viewer.css");
  assert.match(scuViewerHtml, /modulepreload" href="\/quiet\/viewer\.js\?v=[0-9a-f]{8}"/);
  assert.match(scuViewerHtml, /modulepreload" href="\/quiet\/gestures\.js\?v=[0-9a-f]{8}"/);
  assert.doesNotMatch(scuViewerHtml, /window\.__QUIET_HERO__=/);

  // 3. Mid-tier 1440w hero variants & Vercel edge/immutable headers
  const { albums, heroSlides } = await import("./site/quiet/catalog.js");
  assert.ok(heroSlides.every(slide => slide.mid && slide.mid.startsWith("/art/hero-") && slide.mid.includes("-w.")));
  for (const slide of heroSlides) {
    assert.ok(homeHtml.includes(JSON.stringify([slide.id, slide.src, slide.mobile, slide.mid])), `Missing preload candidate ${slide.id}`);
  }
  for (const slide of albums.find(book => book.slug === "scu").heroSlides) {
    assert.ok(scuIntroHtml.includes(JSON.stringify([slide.id, slide.src, slide.mobile, slide.mid])), `Missing SCU preload candidate ${slide.id}`);
  }
  for (const slide of [heroSlides[0], albums[0].heroSlides[0]]) {
    const fullBytes = await readFile(built(slide.src));
    const midBytes = await readFile(built(slide.mid));
    const midMeta = await sharp(midBytes).metadata();
    assert.equal(midMeta.width, 1440);
    assert.ok(midBytes.length < fullBytes.length * 0.88, `1440w mid hero should be smaller than 1920w original for ${slide.id}`);
  }

  const vercel = JSON.parse(await readFile(new URL("vercel.json", import.meta.url), "utf8"));
  const homeHeader = vercel.headers.find(rule => rule.source === "/")?.headers.find(h => h.key === "Cache-Control")?.value || "";
  assert.match(homeHeader, /max-age=0/);
  assert.match(homeHeader, /s-maxage=\d+/);
  assert.match(homeHeader, /stale-while-revalidate=\d+/);
  const legacyArtHeader = vercel.headers.find(rule => rule.source.includes("japan-book-art-edition"))?.headers.find(h => h.key === "Cache-Control")?.value || "";
  assert.match(legacyArtHeader, /max-age=31536000,\s*immutable/);

  // 4. Inline __QUIET_HERO__ handoff & offscreen lazy images / low-priority hidden book spreads
  const targetSlide = heroSlides[4];
  const { win, doc, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/",
    mutateCatalog: () => {
      window.__QUIET_HERO__ = { key: "last-hero-photo", id: "japan-coastal-tram", src: "" };
    },
  });
  try {
    const firstHero = doc.querySelector(".hero .slides img");
    assert.equal(firstHero?.src, targetSlide.src, "main.js must adopt the exact hero image preloaded in <head>");
    assert.equal(win.__QUIET_HERO__, undefined, "preloaded hero token must be consumed once");
    for (const hiddenBookImg of doc.querySelectorAll(".open-book .interior, .open-book .leaf-spread")) {
      assert.equal(hiddenBookImg.getAttribute("fetchpriority"), "low");
    }

    await win.__modules["main.js"].navigate("http://127.0.0.1:4180/journeys/japan/");
    const nextJourneyBg = doc.querySelector(".next-journey .next-journey-bg");
    assert.ok(nextJourneyBg, ".next-journey should render a lazy-loaded backdrop image");
    assert.equal(nextJourneyBg.getAttribute("loading"), "lazy");
    assert.equal(doc.querySelector(".next-journey")?.getAttribute("style"), null);
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("Noto WOFF2 files are subset again when album text changes", async () => {
  const site = await mkdtemp(join(tmpdir(), "quiet-fonts-"));
  try {
    const root = fileURLToPath(new URL(".", import.meta.url));
    await symlink(join(root, "node_modules"), join(site, "node_modules"));
    await mkdir(join(site, "quiet"));
    async function render(text) {
      await writeFile(join(site, "quiet/catalog.js"), text);
      await writeFile(join(site, "quiet/site.css"), "");
      await fonts(site, site);
      const css = await readFile(join(site, "quiet/fonts/noto-serif-sc.css"), "utf8");
      const filename = css.match(/url\(\.\/(files\/noto-serif-sc-chinese-[^)]+)\)/)[1];
      const bytes = await readFile(join(site, "quiet/fonts", filename));
      assert.equal(bytes.toString("ascii", 0, 4), "wOF2");
      assert.ok(bytes.length < 5000, "a two-character font must not ship the full CJK slice");
      return { css, filename };
    }
    const first = await render("日");
    const second = await render("日中");
    assert.match(first.css, /unicode-range: U\+65E5;/);
    assert.match(second.css, /unicode-range: U\+4E2D, U\+65E5;/);
    assert.notEqual(first.filename, second.filename);
  } finally {
    await rm(site, { recursive: true, force: true });
  }
});

test("hero preload runs before styles and skips hidden documents and offscreen entry points", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  for (const book of [null, ...albums]) {
    const html = await readFile(built((book?.path || "") + "index.html"), "utf8");
    const script = html.match(/<script>([^<]+__QUIET_HERO__=[^<]+)<\/script>/)[1];
    assert.ok(html.indexOf('name="viewport"') < html.indexOf(script));
    assert.ok(html.indexOf(script) < html.indexOf('rel="stylesheet"'));
    const preload = (hash, hidden = false) => {
      const links = [];
      runInNewContext(script, {
        window: {}, location: { hash }, matchMedia: () => ({ matches: false }),
        document: { hidden, createElement: () => ({}), head: { append: link => links.push(link) } },
      });
      return links;
    };
    assert.equal(preload("").length, 1);
    assert.deepEqual(preload("", true), []);
    for (const hash of book ? ["#contents", "#spread-12"] : ["#journeys", ...albums.map(a => "#" + a.slug)]) {
      assert.deepEqual(preload(hash), []);
    }
  }
});

test("offscreen heroes start on return and do not warm while paused or on a slow network", async () => {
  const cases = [
    { initialUrl: "http://127.0.0.1:4180/#journeys" },
    { initialUrl: "http://127.0.0.1:4180/journeys/scu/#contents" },
    { initialUrl: "http://127.0.0.1:4180/journeys/scu/#spread-12" },
    { reducedMotion: true },
    { connection: { effectiveType: "3g" } },
    {},
  ];
  const apps = await Promise.all(cases.map(options => bootQuietApp(options)));
  try {
    for (const { doc } of apps.slice(0, 3)) assert.equal(doc.querySelector(".slides img"), null);
    for (const { doc } of apps.slice(3)) assert.ok(doc.querySelector(".slides img"));
    const paused = apps.at(-1);
    paused.intersect(paused.doc.querySelector(".hero"), 0);
    await paused.wait(1300);
    for (const { win, doc, intersect, errors } of apps) {
      const { isDecoded } = win.__modules["shared.js"];
      const { albums, heroSlides } = win.__modules["catalog.js"];
      const interior = doc.querySelector(".stage-book.active .interior")?.src;
      for (const slide of [...heroSlides, ...albums.flatMap(a => a.heroSlides)]) {
        if (slide.src !== interior) assert.equal(isDecoded(slide.src), false, slide.id);
      }
      win.scrollTo({ top: 0 });
      intersect(doc.querySelector(".hero, .album-hero"), 1);
      assert.ok(doc.querySelector(".slides img"));
      assert.deepEqual(errors, []);
    }
    await paused.wait(0); // Flush image load callbacks before clearing their timers.
  } finally {
    for (const app of apps) app.cleanup();
  }
});

test("album entry warms only the intended cover, resume link or thumbnail", async () => {
  const { win, doc, wait, MiniEvent, cleanup, errors } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/journeys/japan/#spread-12",
    mutateCatalog: () => localStorage.setItem("japan-reading", JSON.stringify({ position: 8, seen: [8], count: 53 })),
  });
  try {
    const pages = win.__modules["catalog.js"].albums.find(a => a.slug === "japan").pages;
    const decoded = n => win.__modules["shared.js"].isDecoded(pages[n].src);
    doc.querySelector("#spread-12").dispatchEvent(new MiniEvent("focusin"));
    await wait(180);
    assert.deepEqual([0, 1, 8, 12].map(decoded), [false, false, false, false]);
    doc.querySelector(".resume").dispatchEvent(new MiniEvent("focusin"));
    await wait(10);
    assert.deepEqual([0, 1, 8].map(decoded), [false, false, true]);
    const tile = doc.querySelector("#spread-12");
    tile.dispatchEvent(new MiniEvent("pointerover", { pointerType: "mouse" }));
    tile.dispatchEvent(new MiniEvent("pointerout", { pointerType: "mouse" }));
    await wait(115);
    assert.equal(decoded(12), false);
    tile.dispatchEvent(new MiniEvent("pointerover", { pointerType: "mouse" }));
    await wait(115);
    assert.equal(decoded(12), true);
    doc.querySelector(".start a").dispatchEvent(new MiniEvent("focusin"));
    await wait(10);
    assert.deepEqual([0, 1].map(decoded), [true, false]);
    assert.deepEqual(errors, []);
  } finally {
    cleanup();
  }
});

test("viewer limits prefetch after a deep link, while hidden and under data saving", async () => {
  for (const connection of [{}, { saveData: true }, { effectiveType: "3g" }]) {
    const { win, doc, MiniEvent, wait, cleanup, errors } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/journeys/japan/view/#12",
      connection,
    });
    try {
      const pages = win.__modules["catalog.js"].albums.find(a => a.slug === "japan").pages;
      const decoded = n => win.__modules["shared.js"].isDecoded(pages[n].src);
      const turn = () => win.dispatchEvent(new MiniEvent("keydown", { key: "ArrowRight" }));
      assert.deepEqual([11, 12, 13, 14].map(decoded), [false, true, true, false]);
      doc.hidden = true;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      turn();
      await wait(10);
      assert.equal(decoded(14), false);
      doc.hidden = false;
      doc.dispatchEvent(new MiniEvent("visibilitychange"));
      await wait(10);
      assert.deepEqual([14, 15].map(decoded), [true, false]);
      turn();
      await wait(10);
      assert.equal(decoded(15), true);
      assert.equal(decoded(16), !connection.saveData && !connection.effectiveType);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }
});
