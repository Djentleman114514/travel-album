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
    layers.push(overlay(
      type(album.title, 108, 228, 44, 10, "#f3eddf", "start") +
      paragraph(copy.introduction || "……", 110, 531, 17, 9, 30, 60, 2, "start") +
      type(String(album.year), 110, 879, 26, 5, "#cec6b1", "start", "Baskerville, serif")
    ));
  } else if (id === "closing") {
    layers.push(overlay(paragraph(copy.closing, 771, 908, 27, 3, 35, 56, 6)));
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
    await render({ id: "back", file: album.backCover }, 768);
    for (const hero of album.heroPhotos ?? []) await renderHero(hero);
  }
  for (const spread of album.spreads) {
    if (!copyOnly || Object.hasOwn(copy, spread.id)) await render(spread);
  }
}
