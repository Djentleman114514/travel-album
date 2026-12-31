// Local layout source. The site build only needs album.json and the finished WebPs.
import { readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = import.meta.dirname;
const graded = join(root, "../../scu/已调色");
const album = JSON.parse(readFileSync(join(root, "album.json"), "utf8"));
const copy = JSON.parse(readFileSync(join(root, "copy.json"), "utf8"));
const sources = JSON.parse(readFileSync(join(root, "sources.json"), "utf8"));
const sourcePath = file => join(graded, sources[file] ?? file);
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
  const { data, info } = await sharp(sourcePath(file)).autoOrient()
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
// Only side captions run vertically. Other photos keep a centered caption below.
// [rightmost baseline x, first baseline y, optional phrase lengths].
const placements = {
  books: [315, 304, [6]],
  windows: [1344, 484],
  stairs: [1229, 295, [8]],
  walkway: [173, 396],
  corridor: [364, 330, [4, 6]],
  waterbird: [1272, 389],
  highrise: [1344, 405],
  fallen: [270, 364],
  sunlight: [1344, 478],
};

function caption(text, placement) {
  const [x, y, breaks = []] = placement;
  const chars = Array.from(text);
  const columns = breaks.map(length => chars.splice(0, length));
  columns.push(chars);
  return columns.map((column, index) => {
    const cx = x - index * 68;
    let cy = y + (columns.length === 3 ? [0, 86, 196][index] : index * 106);
    return column.map(ch => {
      const pause = "，、".includes(ch);
      if (cy > height - 32) throw Error("Caption overflow: " + text);
      const glyph = type(ch, cx + (pause ? 15 : 0), cy - (pause ? 12 : 0),
        pause ? 28 : 30, 0, "#e4ded1");
      cy += pause ? 16 : 44;
      return glyph;
    }).join("");
  }).join("");
}

function bottomCaption(text, image) {
  const x = image.left + image.width / 2;
  const bottom = image.top + image.height;
  const y = bottom + Math.min(52, (height - bottom) / 2) + 9;
  if (!/^[a-z]+$/i.test(text)) return type(text, x, y, 27, text.length > 15 ? 1 : 2, "#e4ded1");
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
    const position = placements[id];
    const layer = overlay(position ? caption(text, position) : bottomCaption(text, image));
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
  "scu-stair-rail": "IMG20261231172308_20261231172829.png",
  "scu-lake": "IMG20260608195925.png",
  "scu-lamps": "IMG20260917192530.png",
  "scu-closing": "IMG20260114185100.png",
};

async function renderHero({ id, file }) {
  const source = heroSources[id];
  if (!source) throw new Error("Missing hero photo source for " + id);
  const full = join(root, file);
  mkdirSync(join(full, ".."), { recursive: true });
  await sharp(sourcePath(source)).autoOrient()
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
