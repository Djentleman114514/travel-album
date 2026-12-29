// Local layout source. The site build only needs album.json and the finished WebPs.
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = import.meta.dirname;
const graded = join(root, "../../scu/已调色");
const album = JSON.parse(readFileSync(join(root, "album.json"), "utf8"));
const copy = JSON.parse(readFileSync(join(root, "copy.json"), "utf8"));
const width = 1536;
const height = 1024;

function escapeXml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function type(text, x, y, size, space, color = "#f3eee1", align = "middle", font = "Songti SC, serif") {
  return `<text x="${x}" y="${y}" font-family="${font}" fill="${color}" text-anchor="${align}" font-size="${size}" letter-spacing="${space}">${escapeXml(text)}</text>`;
}

// Respect authored line breaks and never let overset text disappear silently.
function paragraph(value, x, y, measure, maxRows, size, leading, tracking, align = "middle") {
  const rows = [];
  for (const line of value.split("\n")) {
    const chars = Array.from(line);
    do {
      let span = measure;
      if (chars.length > span && "，。！？、；：）》”".includes(chars[span])) span--;
      rows.push(chars.splice(0, span).join(""));
    } while (chars.length);
  }
  if (rows.length > maxRows) throw new Error("请缩短文案或调整行距：" + value);
  return rows.map((line, i) => type(line, x, y + leading * (i - (rows.length - 1) / 2),
    size, tracking, "#f2ebdd", align)).join("");
}

function overlay(markup, w = width) {
  return { left: 0, top: 0, input: Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}">${markup}</svg>`
  ) };
}

// Each entry is [source, x, y, box width, box height]. Keep every image uncropped.
const layouts = JSON.parse(readFileSync(join(root, "layouts.json"), "utf8"));

async function place([file, x, y, boxWidth, boxHeight]) {
  const { data, info } = await sharp(join(graded, file)).autoOrient()
    .resize(boxWidth, boxHeight, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
  return {
    input: data,
    left: x + Math.floor((boxWidth - info.width) / 2),
    top: y + Math.floor((boxHeight - info.height) / 2),
    width: info.width,
    height: info.height,
  };
}

// Use two independent sets of light samples so that the gutter blends both prints.
async function spill(images, w, strength) {
  const samples = await Promise.all(images.map(({ input }) =>
    sharp(input).removeAlpha().resize(3, 5, { fit: "fill" }).raw().toBuffer()));
  const field = Buffer.alloc(45 * samples.length);
  for (let row = 0; row < 5; row++) {
    samples.forEach((buffer, i) =>
      buffer.copy(field, (row * samples.length + i) * 9, row * 9, row * 9 + 9));
  }
  for (let i = 0; i < field.length; i++) field[i] = Math.round(4 + strength * field[i]);
  return sharp(field, { raw: { width: 3 * samples.length, height: 5, channels: 3 } })
    .resize(w, height, { fit: "fill", kernel: "cubic" }).blur(95).png().toBuffer();
}

function chapterTitle(title) {
  const [han, english] = title.split(" · ");
  return overlay(type(han, 384, 526, 157, 0) +
    `<text x="384" y="627" text-anchor="middle" font-family="Baskerville, serif"
      font-style="italic" font-size="46" fill="#e8dfd0">${escapeXml(english)}</text>`);
}

// Caption positions belong to the spread. Words stay keyed to the original photograph.
const placements = {
  books: [[281, 352, "columns"]],
  windows: [[1344, 706, "vertical"]],
  stairs: [[1195, 295, "columns"]],
  walkway: [[173, 303, "vertical"]],
  corridor: [[294, 330, "tricolumn"]],
  glass: ["below"],
  waterbird: [[1272, 656]],
  blossom: ["below"],
  jacaranda: ["below"],
  highrise: [[1344, 325, "vertical"]],
  cloud: ["below"],
  ginkgo: ["chapter"],
  railing: [null, "below"],
  bridge: [null, "below"],
  leaves: ["below"],
  fallen: [[270, 623, "vertical"]],
  sunlight: [[1344, 625, "vertical"]],
  reflection: ["below"],
  afterglow: [[1228, 571]],
  lake: ["below"],
  lamps: ["below"],
  avenue: [[206, 702]],
};

function caption(text, placement, image) {
  const { left, top, width: w, height: h } = image;
  const latin = /^[a-z]+$/i.test(text);
  const ink = "#e4ded1";
  if (Array.isArray(placement)) {
    const [x, y, style] = placement;
    if (style === "vertical") {
      return Array.from(text, (ch, i) => type(ch, x, y + i * 49, 31, 0, ink)).join("");
    }
    if (style === "columns") {
      // Read down the right column first. Hang its comma high in the last cell.
      const columns = text.split(/(?<=，)/u);
      return columns.map((line, column) => {
        const cx = x + (0.5 - column) * 68;
        const start = y + column * 106;
        return Array.from(line, (ch, i) => ch === "，"
          ? type(ch, cx + 15, start + i * 44 - 12, 28, 0, ink)
          : type(ch, cx, start + i * 44, 30, 0, ink)).join("");
      }).join("");
    }
    if (style === "tricolumn") {
      // Read right to left in three descending columns, keeping pause marks compact.
      const columns = text.split(/(?<=，)|(?<=、)(?=[^、]+$)/u);
      const drops = [0, 86, 196];
      return columns.map((line, column) => {
        const cx = x + (1 - column) * 70;
        const chars = Array.from(line);
        let cy = y + (drops[column] ?? column * 98);
        let last = cy;
        return chars.map((ch, i) => {
          if (ch === "，" || ch === "、") {
            const isLast = i === chars.length - 1;
            const markup = type(ch, cx + 15, last + (isLast ? 32 : 28), 28, 0, ink);
            if (!isLast) cy += 16;
            return markup;
          }
          const markup = type(ch, cx, cy, 30, 0, ink);
          last = cy;
          cy += 44;
          return markup;
        }).join("");
      }).join("");
    }
    return latin ? italic(text, x, y) : type(text, x, y, 29, 5, ink);
  }
  if (placement === "chapter") return type(text, 384, 871, 26, 2, ink);
  const gap = height - top - h;
  const y = top + h + Math.min(52, gap / 2) + 9;
  const x = left + w / 2;
  if (latin) return italic(text, x, y);
  return type(text, x, y, 27, text.length > 15 ? 1 : 2, ink);
}

function italic(text, x, y) {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Baskerville, serif"
    font-style="italic" font-size="35" letter-spacing="2" fill="#e4ded1">${escapeXml(text)}</text>`;
}

function introduction() {
  let y = 242;
  const lines = copy.introduction.split("\n").map(line => {
    const markup = type(line, 82, y, 26, 1, "#e7e1d6", "start");
    y += line ? 51 : 22;
    return markup;
  });
  if (y > 877) throw new Error("Introduction exceeds the space above the signature");
  return type(album.title, 82, 130, 43, 9, "#f3eddf", "start") + lines.join("") +
    type(copy.colophon, 82, 887, 24, 2, "#c9bda9", "start");
}

// Check actual glyph bounds after shaping, including fallback fonts on another machine.
async function checkCaption(layer, images, id) {
  const { info } = await sharp(layer.input).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
  const x = -info.trimOffsetLeft;
  const y = -info.trimOffsetTop;
  const right = x + info.width;
  const bottom = y + info.height;
  if (x < 23 || right > width - 23 || y < 18 || bottom > height - 18 ||
    images.some(img => right + 12 > img.left && x < img.left + img.width + 12 &&
      bottom + 12 > img.top && y < img.top + img.height + 12)) {
    throw new Error("Text touches a photograph or page edge in " + id);
  }
}

async function render({ id, file, title }, w = width) {
  const layers = [];
  const chapter = title?.includes(" · ");
  const images = await Promise.all(layouts[id].map(place));
  if (images.length) {
    const strength = chapter ? 0.42 : images.length === 2 ? 0.22 : id === "introduction" ? 0.23 : 0.34;
    layers.push({ input: await spill(images, w, strength), left: 0, top: 0 });
    layers.push(overlay(`<defs><radialGradient id="falloff" r="65%">
      <stop offset=".33" stop-color="#020303" stop-opacity=".04"/>
      <stop offset="1" stop-color="#020303" stop-opacity=".90"/>
    </radialGradient></defs><rect width="100%" height="100%" fill="url(#falloff)"/>`, w));
    let right = -Infinity;
    for (const image of images) {
      const { left, top, input } = image;
      if (left < 0 || top < 0 || left + image.width > w || top + image.height > height || left - right < 40) {
        throw new Error("Check bounds and gutter for " + id);
      }
      layers.push({ input, left, top });
      right = left + image.width;
    }
  }
  if (chapter) layers.push(chapterTitle(title));

  if (id === "front") {
    const ink = "#20180f";
    const title = Array.from(album.title, (ch, i) => type(ch, 357, 330 + 70 * i, 56, 0, ink)).join("");
    layers.push(overlay(title + type(String(album.year), 357, 678, 24, 4, ink, "middle", "Baskerville, serif"), w));
  } else if (id === "dedication") {
    layers.push(overlay(paragraph(copy.dedication, 773, 516, 24, 4, 42, 84, 9)));
  } else if (id === "introduction") {
    const opening = overlay(introduction());
    await checkCaption(opening, images, id);
    layers.push(opening);
  } else if (id === "closing") {
    layers.push(overlay(paragraph(copy.closing, 768, 923, 27, 3, 35, 56, 5)));
  }

  for (const [index, image] of images.entries()) {
    const source = layouts[id][index][0];
    const text = copy.captions[source];
    if (!text) continue;
    const position = placements[id]?.[index] ?? "below";
    const layer = overlay(caption(text, position, image));
    await checkCaption(layer, images, id);
    layers.push(layer);
  }

  await sharp({ create: { width: w, height, channels: 3, background: "#090909" } })
    .composite(layers).webp({ quality: 93, effort: 6, smartSubsample: true })
    .toFile(join(root, file));
}

const heroSources = {
  "scu-glass": "IMG20260331182942.png",
  "scu-jacaranda": "blue.png",
  "scu-cloud": "IMG_20260729_203444.png",
  "scu-lake": "IMG20260608195925.png",
  "scu-lamps": "IMG20260917192530.png",
  "scu-closing": "IMG20260114185100.png",
};

async function renderHero({ id, file }) {
  const source = heroSources[id];
  if (!source) throw new Error("Missing hero photo source for " + id);
  const full = join(root, file);
  mkdirSync(join(full, ".."), { recursive: true });
  await sharp(join(graded, source)).autoOrient()
    .resize({ width: 1920, withoutEnlargement: true })
    .webp({ quality: 90, effort: 6, smartSubsample: true })
    .toFile(full);
}

mkdirSync(join(root, "spreads"), { recursive: true });
const copyOnly = process.argv.includes("--copy-only");
const heroOnly = process.argv.includes("--hero-only");
if (heroOnly) {
  for (const hero of album.heroPhotos ?? []) await renderHero(hero);
} else {
  if (!copyOnly) {
    await render({ id: "front", file: album.frontCover }, 768);
    if (album.backCover) await render({ id: "back", file: album.backCover }, 768);
    for (const hero of album.heroPhotos ?? []) await renderHero(hero);
  }
  for (const spread of album.spreads) {
    // Repaint cleared captions too, even when the last text on a spread was removed.
    await render(spread);
  }
}
