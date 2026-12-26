import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import { books, bookUrl, selectedBook, sortJourneys } from "./homepage/books.js";
import { restoreOrder } from "./homepage/shelf-order.js";
import { fonts, versionQuietBundle } from "./scripts/build-journeys.mjs";
import { runInNewContext } from "node:vm";

test("Singapore packages exactly the accepted sequence and all 46 leaf faces", async () => {
  const base = new URL("singapore/", import.meta.url);
  const context = { window: {} };
  runInNewContext(await readFile(new URL("book-data.js", base), "utf8"), context);
  const book = context.window.PHOTOBOOK;
  assert.equal(book.spreads.length, 22);
  assert.equal(book.faithfulDisplay, true);
  assert.equal(book.pageWidth, 768);
  assert.equal(book.pageHeight, 1024);
  assert.equal(book.frontCover.file, "cover-right.webp");
  assert.equal(book.backCover.file, "cover-left.webp");
  assert.deepEqual(Array.from(book.spreads, x => x.id), [
    "s02", "s03", "s04", "s04b", "s05", "s06", "s06b", "s07", "s07b", "s08a", "s08",
    "s09", "s10", "s10b", "s11", "s12", "s13", "s14", "s15", "s16", "s17", "s18",
  ]);
  const faces = [book.frontCover, ...Array.from(book.spreads).flatMap(x => [x.left, x.right]), book.backCover];
  assert.equal(new Set(faces.map(x => x.file)).size, 46);
  for (const face of faces) {
    const path = "assets/pages/" + face.file;
    assert.match(face.file, /^[\w-]+\.webp$/);
    const bytes = await readFile(new URL(path, base));
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    const deployed = await readFile(new URL("site/albums/singapore/" + path, import.meta.url));
    assert.ok(bytes.equals(deployed), `missing or stale deployed page: ${path}`);
  }
  assert.deepEqual((await readdir(new URL("assets/pages/", base))).sort(), faces.map(x => x.file).sort());
  const shelf = books.find(x => x.id === "between-facades");
  assert.equal(shelf.pageCount, 46);
  assert.equal(shelf.reader, "albums/singapore/index.html");
  assert.equal(shelf.cover, "albums/singapore/assets/pages/cover-right.webp");
});

test("Singapore deploys its scripts, styles, fonts, and texture dependencies", async () => {
  const base = new URL("site/albums/singapore/", import.meta.url);
  const html = await readFile(new URL("index.html", base), "utf8");
  const css = await readFile(new URL("book.css", base), "utf8");
  const references = [
    ...[...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map(x => x[1]),
    ...[...css.matchAll(/url\("([^"]+)"\)/g)].map(x => x[1]),
    "assets/paper/felt.webp", "assets/paper/cloth.webp",
    "assets/fonts/OFL.txt", "assets/vendor/THREE-LICENSE.txt",
  ];
  for (const reference of references) {
    if (reference.startsWith("data:")) continue;
    assert.ok((await stat(new URL(reference, base))).isFile(), `missing Singapore dependency: ${reference}`);
  }
});

test("Singapore edge previews keep the sheet above the next page at the binding", async () => {
  const base = new URL("singapore/", import.meta.url);
  const source = await readFile(new URL("book.js", base), "utf8");
  const context = { window: {} };
  runInNewContext(await readFile(new URL("book-data.js", base), "utf8"), context);
  runInNewContext(await readFile(new URL("assets/vendor/three-r128.min.js", base), "utf8"), context);
  // Exercise the reader's real geometry and deformation, without a WebGL renderer.
  runInNewContext([
    "const BOOK = window.PHOTOBOOK, PI = Math.PI;",
    "const clamp = (v, a, b) => Math.min(b, Math.max(a, v));",
    "const smooth = v => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };",
    source.slice(source.indexOf("  const H ="), source.indexOf("  // Every visible face")),
    source.slice(source.indexOf("  function leafGeometry"), source.indexOf("  function faceMap")),
    source.slice(source.indexOf("  const phiR ="), source.indexOf("  // ---------- state")),
    `globalThis.physics = { deformPage, PT, HUMP, COLS, ROWS,
      createLeaf: (te, curl = 0, grabY = 0) => ({
        te, curl, grabY, ds: DS, dy: 0, wave: new Float32Array(ROWS + 1),
        geo: leafGeometry().front, rib: ribbonGeometry(), maps: [null, null], edge: { material: {} },
      }),
    };`,
  ].join("\n"), context);
  const { deformPage, createLeaf, PT, HUMP, COLS, ROWS } = context.physics;
  const pageCount = context.window.PHOTOBOOK.spreads.length - 1;
  const peek = Number(source.match(/L\.kind === "board" \? [\d.]+ : ([\d.]+);/)[1]);
  const curl = Number(source.match(/L\.curlTarget = side \* ([\d.]+)/)[1]);

  for (let i = 1; i <= pageCount; i++) {
    const hR = (pageCount - i + 0.5) * PT, hL = (i - 0.5) * PT;
    for (const side of [1, -1]) {
      if ((side === 1 && i === pageCount) || (side === -1 && i === 1)) continue;
      const below = createLeaf(side === 1 ? 0 : 1);
      deformPage(below, hR - (side === 1 ? PT : 0), hL - (side === -1 ? PT : 0), HUMP, HUMP);
      const stack = below.geo.attributes.position.array;
      for (const grabY of [-0.9, 0, 0.9]) {
        for (const amount of [peek / 4, peek / 2, peek]) {
          const leaf = createLeaf(side === 1 ? amount : 1 - amount, side * curl, grabY);
          deformPage(leaf, hR, hL, HUMP, HUMP);
          const positions = leaf.geo.attributes.position.array;
          let minGap = Infinity;
          for (let row = 0; row <= ROWS; row++) {
            let col = 0;
            for (let x = 0; x <= COLS; x++) {
              const k = (row * (COLS + 1) + x) * 3;
              // Match world-space x, because a bent page contracts horizontally.
              while (col < COLS - 1 && side * stack[(row * (COLS + 1) + col + 1) * 3] < side * positions[k]) col++;
              const j = (row * (COLS + 1) + col) * 3;
              const u = (positions[k] - stack[j]) / (stack[j + 3] - stack[j]);
              if (u < 0 || u > 1) continue;
              const z = stack[j + 2] + u * (stack[j + 5] - stack[j + 2]);
              minGap = Math.min(minGap, positions[k + 2] - z);
            }
          }
          assert.ok(Number.isFinite(minGap) && minGap > 0, `page ${i}, side ${side}, grab ${grabY}, peek ${amount}: gap ${minGap}`);
          leaf.geo.dispose();
          leaf.rib.dispose();
        }
      }
      below.geo.dispose();
      below.rib.dispose();
    }
  }
});

test("the three shelf books have unique IDs and working reader destinations", async () => {
  const deployed = new URL("site/", import.meta.url);
  assert.equal(books.length, 3);
  assert.equal(new Set(books.map((book) => book.id)).size, 3);
  for (const book of books) {
    if (!book.reader) assert.deepEqual(book.pages, []);
    const url = new URL(bookUrl(book.id), deployed);
    assert.equal(selectedBook(url.search), book);
    assert.ok((await stat(new URL(url.pathname, url))).isFile());
  }
});

test("the real photobook's reader, cover, page count, and built assets are available locally", async () => {
  const { books: editions } = await import("./japan/src/books.js");
  const deployed = new URL("site/", import.meta.url);
  const book = books.find((item) => item.id === "after-the-lights");
  assert.ok(book);
  assert.equal(book.pageCount, editions[0].pages.length);
  assert.ok((await stat(new URL(book.cover, deployed))).isFile());
  const reader = new URL(book.reader, deployed);
  const html = await readFile(reader, "utf8");
  const assets = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((match) => match[1]);
  assert.ok(assets.some((asset) => asset.endsWith(".js")));
  for (const asset of assets) {
    assert.ok((await stat(new URL(asset, reader))).isFile(), `missing reader asset: ${asset}`);
  }
});

test("Japan deploys chapter artwork overrides and the matching reader leaves", async () => {
  const { books: editions } = await import("./japan/src/books.js");
  const book = editions[0];
  const base = new URL("japan/public/", import.meta.url);
  const deployed = new URL("site/japan-book-art-edition/dist/", import.meta.url);
  const replacements = book.chapters.filter((item) => item.id.startsWith("new-"));
  assert.equal(replacements.length, 42);
  assert.deepEqual(book.pages.slice(0, 1), ["assets/pages/cover-right.webp"]);
  assert.equal(book.pages.at(-1), "assets/pages/cover-left-tokyo-tower.webp");
  for (const id of ["morning-panorama", "festival-panorama", "cab-panorama", ...Array.from({ length: 8 }, (_, index) => `yn0${index + 1}`)]) {
    assert.ok(book.chapters.some((item) => item.id === id), `missing retained spread: ${id}`);
  }
  for (const chapter of replacements) {
    assert.equal(chapter.artwork, `assets/spreads/${chapter.id}.webp`);
    for (const side of ["left", "right"]) {
      assert.ok(book.pages.includes(`assets/pages/${chapter.id}-${side}.webp`));
    }
  }
  for (const path of [
    ...book.chapters.map((item) => item.artwork || `assets/spreads/${item.id}.png`),
    ...book.pages,
  ]) {
    const bytes = await readFile(new URL(path, base));
    assert.ok(bytes.equals(await readFile(new URL(path, deployed))), `stale Japan artwork: ${path}`);
    if (path.endsWith(".webp")) {
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    }
  }
});

test("missing and unknown reader IDs do not silently select a different book", () => {
  for (const search of ["", "?book=", "?book=missing", "?book=../outside", "?book=%3Cscript%3E"]) {
    assert.equal(selectedBook(search), null);
  }
});

test("saved arrangements ignore stale IDs and duplicates, appending newly added books", () => {
  const ids = ["a", "b", "c", "new"];
  const saved = ["removed", "c", "c", null, "a", { id: "b" }];
  assert.deepEqual(restoreOrder(ids, saved), ["c", "a", "b", "new"]);
  assert.deepEqual(ids, ["a", "b", "c", "new"]);
  assert.deepEqual(saved, ["removed", "c", "c", null, "a", { id: "b" }]);
});

test("absent or malformed saved arrangements retain the catalog order", () => {
  for (const saved of [null, undefined, false, 12, "c,a,b", { a: 1 }, []]) {
    assert.deepEqual(restoreOrder(["a", "b", "c"], saved), ["a", "b", "c"]);
  }
  assert.deepEqual(restoreOrder([], ["removed"]), []);
});

const deployed = new URL("site/", import.meta.url);
const built = path => new URL(path.replace(/^\//, ""), deployed);

test("entry points and their local modules and styles resolve in the built site", async () => {
  for (const filename of [
    "index.html", "book.html", "book.js", "books.js", "quiet/main.js", "quiet/viewer.js",
    "journeys/index.html", "about/index.html",
    ...["japan", "singapore"].flatMap(slug => ["index.html", "view/index.html"].map(file => "journeys/" + slug + "/" + file)),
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

test("the original photo galleries and files are excluded, including at legacy reader URLs", async () => {
  for (const directory of ["japan-book-art-edition/dist", "albums/singapore"]) {
    const base = built(directory + "/");
    const html = await readFile(new URL("index.html", base), "utf8");
    assert.doesNotMatch(html, /photo-gallery|open-contents|original photographs/i);
    for (const name of ["assets/originals", "photo-gallery.js", "photo-gallery.css"]) {
      await assert.rejects(stat(new URL(name, base)), { code: "ENOENT" });
    }
  }
});

test("journeys retain the approved order, Q90 WebP spreads, responsive variants and versioned assets", async () => {
  const { albums } = await import("./site/quiet/catalog.js");
  const { books: editions } = await import("./japan/src/books.js");
  const context = { window: {} };
  runInNewContext(await readFile(built("albums/singapore/book-data.js"), "utf8"), context);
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

  assert.deepEqual(albums.map(b => [b.slug, b.count, b.feature]), [["japan", 53, 14], ["singapore", 22, 8]]);
  for (const [i, book] of albums.entries()) {
    const sequence = i ? singapore.spreads : editions[0].chapters;
    assert.deepEqual(book.pages.slice(1, -1).map(p => p.id), Array.from(sequence, p => p.id));
    assert.equal(book.pages.length, book.count + 2);
    assert.equal(clean(book.pages[0].src), "/" + book.cover);
    assert.ok(clean(book.pages.at(-1).src).endsWith(i ? singapore.backCover.file : editions[0].pages.at(-1)));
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
      const { width, height } = await image.metadata();
      assert.deepEqual([width, height], [page.id ? 1536 : 768, 1024]);
      const mobileMeta = await sharp(await readFile(built(page.mobile))).metadata();
      assert.deepEqual([mobileMeta.width, mobileMeta.height], [page.id ? 960 : 480, 640]);
      const preview = await sharp(await readFile(built(page.thumb))).metadata();
      assert.deepEqual([preview.width, preview.height], [page.id ? 540 : 270, 360]);

      if (!page.id) continue;
      if (i === 0) {
        const chapter = sequence.find(item => item.id === page.id);
        if (chapter.artwork) {
          const original = await readFile(built("japan-book-art-edition/dist/" + chapter.artwork));
          assert.ok(original.equals(fullBytes), `${page.id} existing WebP should not be recompressed`);
        } else {
          const pngSource = await readFile(built(`japan-book-art-edition/dist/assets/spreads/${page.id}.png`));
          const srcPixels = await sharp(pngSource).removeAlpha().raw().toBuffer();
          const outPixels = await image.clone().removeAlpha().raw().toBuffer();
          const { mae, psnr } = comparePixels(srcPixels, outPixels);
          assert.ok(mae < 3.5 && psnr > 34, `${page.id} Q90 conversion drifted (MAE=${mae.toFixed(2)}, PSNR=${psnr.toFixed(2)})`);
          assert.ok(fullBytes.length < pngSource.length * 0.5, `${page.id} WebP should be significantly smaller than PNG`);
        }
      } else {
        const spread = sequence.find(item => item.id === page.id);
        for (const [side, left] of [["left", 0], ["right", 768]]) {
          const original = await readFile(built("albums/singapore/assets/pages/" + spread[side].file));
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
});

test("nested module and font edits propagate content-hash versions up the entire reference chain", async () => {
  // 1. Deployed woff2 files must carry content hashes matching font CSS URLs
  const fontFilesDir = built("quiet/fonts/files/");
  const deployedWoff = await readdir(fontFilesDir);
  assert.ok(deployedWoff.length >= 4);
  for (const file of deployedWoff) {
    assert.match(file, /\.[0-9a-f]{8}\.woff2$/, `unhashed immutable font file: ${file}`);
  }
  for (const cssName of ["instrument-serif.css", "inter-tight.css", "noto-serif-sc.css"]) {
    const css = await readFile(built("quiet/fonts/" + cssName), "utf8");
    const urls = [...css.matchAll(/url\(\.\/(files\/[^)]+)\)/g)].map(m => m[1]);
    assert.ok(urls.length > 0);
    for (const rel of urls) {
      assert.match(rel, /\.[0-9a-f]{8}\.woff2$/);
      assert.ok((await stat(built("quiet/fonts/" + rel))).isFile());
    }
  }

  // 2. Editing a leaf JS module (gestures.js) must invalidate viewer.js, main.js, and route HTMLs
  const tempRoot = await mkdtemp(join(tmpdir(), "quiet-hash-test-"));
  try {
    const copySite = async dir => {
      await cp(new URL("homepage/index.html", import.meta.url), join(dir, "index.html"));
      await cp(new URL("homepage/quiet/", import.meta.url), join(dir, "quiet"), { recursive: true });
      await cp(built("quiet/catalog.js"), join(dir, "quiet/catalog.js"));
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

    const viewerVerA = await extract(siteA, "quiet/main.js", /from "\.\/viewer\.js\?v=([0-9a-f]{8})"/);
    const viewerVerB = await extract(siteB, "quiet/main.js", /from "\.\/viewer\.js\?v=([0-9a-f]{8})"/);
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
    fonts(fakeRoot, siteC);
    versionQuietBundle(siteC, ["about"]);

    const fontCssVerA = await extract(siteA, "index.html", /\/quiet\/fonts\/inter-tight\.css\?v=([0-9a-f]{8})/);
    const fontCssVerC = await extract(siteC, "index.html", /\/quiet\/fonts\/inter-tight\.css\?v=([0-9a-f]{8})/);
    assert.notEqual(fontCssVerA, fontCssVerC, "index.html font CSS hash must update when font binary changes");
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

// Self-contained DOM + History + ViewTransition VM harness to execute real quiet/*.js modules in node:test.
async function bootQuietApp({ initialUrl = "http://127.0.0.1:4180/", reverseAlbums = false, mutateCatalog = null, vtDuration = 140 } = {}) {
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

  win = new MiniTarget();
  Object.assign(win, {
    window: null,
    document: doc,
    location: locationObj,
    history: historyObj,
    localStorage: localStorageObj,
    innerWidth: 1440,
    innerHeight: 900,
    scrollY: 0,
    scrollTo(arg, y) {
      win.scrollY = typeof arg === "object" ? Number(arg.top || 0) : Number(y || 0);
      win.dispatchEvent(new MiniEvent("scroll"));
    },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ position: "static" }),
    requestAnimationFrame: fn => {
      const id = setTimeout(() => fn(performance.now()), 4);
      timers.add(id);
      return id;
    },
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
    IntersectionObserver: class {
      constructor(cb) { this._cb = cb; }
      observe(target) { queueMicrotask(() => this._cb([{ isIntersecting: true, target }])); }
      disconnect() {}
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
    let transformed = code.replace(
      /import\s*\{([^}]+)\}\s*from\s*"\.\/([^"?]+\.js)(?:\?v=[0-9a-f]+)?"\s*;?/g,
      (_, names, dep) => `const { ${names.replace(/\s+as\s+/g, ": ")} } = __modules["${dep}"];`,
    );
    transformed = transformed
      .replace(/export\s+async\s+function\s+([\w$]+)/g, (_, name) => { exported.push(name); return `async function ${name}`; })
      .replace(/export\s+function\s+([\w$]+)/g, (_, name) => { exported.push(name); return `function ${name}`; })
      .replace(/export\s+const\s+([\w$]+)\s*=/g, (_, name) => { exported.push(name); return `const ${name} =`; });
    return `(function(__exports, __modules) {\n${transformed}\nObject.assign(__exports, { ${exported.join(", ")} });\n})(__modules["${modName}"] = {}, __modules);\n`;
  }

  let catalogCode = await readFile(built("quiet/catalog.js"), "utf8");
  if (reverseAlbums) catalogCode += "\nalbums.reverse();\n";
  if (mutateCatalog) catalogCode += `\n(${mutateCatalog.toString()})(albums);\n`;

  const scripts = [
    ["catalog.js", catalogCode],
    ["shared.js", await readFile(new URL("homepage/quiet/shared.js", import.meta.url), "utf8")],
    ["gestures.js", await readFile(new URL("homepage/quiet/gestures.js", import.meta.url), "utf8")],
    ["viewer.js", await readFile(new URL("homepage/quiet/viewer.js", import.meta.url), "utf8")],
    ["main.js", await readFile(new URL("homepage/quiet/main.js", import.meta.url), "utf8")],
  ];

  win.__modules = {};
  for (const [name, src] of scripts) {
    runInNewContext(wrapEsm(src, name), win, { filename: name });
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const click = el => {
    assert.ok(el, "click target missing");
    el.dispatchEvent(new MiniEvent("click", { button: 0 }));
  };
  const cleanup = () => {
    for (const id of timers) clearTimeout(id);
    timers.clear();
  };

  return { win, doc, MiniEvent, wait, click, errors, cleanup };
}

test("regression #1: browser back during active transitions keeps URL, view, active album and shortcuts synchronized", async () => {
  const { win, doc, MiniEvent, wait, click, errors, cleanup } = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/#journeys",
    vtDuration: 240,
  });
  try {
    assert.equal(win.scrollY, 900);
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
    assert.equal(doc.title, "Photographs · 摄影");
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

test("regression #4: rendering both album orders keeps hero slides and about backdrop intact while updating showcase order", async () => {
  for (const reverseAlbums of [false, true]) {
    const { win, doc, wait, click, errors, cleanup } = await bootQuietApp({
      initialUrl: "http://127.0.0.1:4180/",
      reverseAlbums,
    });
    try {
      await wait(40);
      const slideImg = doc.querySelector(".slides img:last-child");
      assert.ok(slideImg?.src.includes(".webp"), `missing hero slide image (reverse=${reverseAlbums})`);
      assert.match(doc.querySelector(".caption").href, /\/journeys\/japan\/view\/#43$/);

      const slugs = doc.querySelectorAll(".catalog-item").map(el => el.dataset.slug);
      assert.deepEqual(slugs, reverseAlbums ? ["singapore", "japan"] : ["japan", "singapore"]);

      // Cycle through all 5 hero slides without errors
      for (let k = 0; k < 4; k++) {
        click(doc.querySelector(".cycle .next"));
        await wait(25);
        assert.ok(doc.querySelector(".slides img:last-child")?.src.includes(".webp"));
      }

      // Render About page and verify Shoreline backdrop is preserved regardless of order
      await win.__modules["main.js"].navigate("http://127.0.0.1:4180/about/");
      await wait(200);
      const aboutStyle = doc.querySelector(".about-image")?.getAttribute("style") || "";
      assert.match(aboutStyle, /background-image:url\(['"][^'"]+\.webp[^'"]*['"]\)/);
      assert.deepEqual(errors, []);
    } finally {
      cleanup();
    }
  }

  // Fallback check when a hero spread ID is absent
  const fallbackApp = await bootQuietApp({
    initialUrl: "http://127.0.0.1:4180/",
    mutateCatalog: list => { list[0].pages = list[0].pages.filter(p => p.id !== "new-31-coastal-crossing"); },
  });
  try {
    await fallbackApp.wait(40);
    assert.ok(fallbackApp.doc.querySelector(".slides img:last-child")?.src.includes(".webp"));
    assert.equal(fallbackApp.errors.length, 0);
  } finally {
    fallbackApp.cleanup();
  }
});
