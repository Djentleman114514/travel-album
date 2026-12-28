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

const photos = {
  front: "IMG20261127182431.png",
  introduction: "IMG_20260708_010959.png",
  glass: "IMG20260331182942.png",
  books: "IMG20260426110126.png",
  windows: "1000019572.png",
  balcony: "IMG20260509173549.png",
  stairs: "IMG20261227173315.png",
  glance: "IMG20260117154337.png",
  tilt: "IMG20260117154405.png",
  gaze: "IMG20260117154558.png",
  jacaranda: "blue.png",
  speaker: "IMG20260429103322.png",
  clock: "IMG20260520105758.png",
  cloud: "IMG_20260729_203444.png",
  reflection: "IMG20260519192646.png",
  passage: "IMG20261120163720.png",
  railing: "IMG20261120164519.png",
  branches: "IMG20261120163930_20261228103908.png",
  leaves: "IMG20261209162954.png",
  sunlight: "IMG20260724192309.png",
  rooftops: "IMG20260718200726.png",
  lake: "IMG20260608195925.png",
  lamps: "IMG20260917192530.png",
  closing: "IMG20260114185100.png",
  back: "IMG20261219185825.png"
};

// Scatter a few samples of the projected light into the margins.
// No mirrored panels or enlarged copies of the photograph.
async function spill(input, w, strength) {
  const colors = await sharp(input).removeAlpha().resize(3, 5, { fit: "fill" }).raw().toBuffer();
  const stops = [];
  for (let i = 0; i < 15; i++) {
    const rgb = colors.subarray(3 * i, 3 * i + 3);
    stops.push([...rgb].map(v => Math.round(5 + strength * v)));
  }
  const field = Buffer.from(stops.flat());
  return sharp(field, { raw: { width: 3, height: 5, channels: 3 } })
    .resize(w, height, { fit: "fill", kernel: "cubic" }).blur(95).png().toBuffer();
}

async function render(id, output, w = width) {
  const layers = [];
  const intro = id === "introduction";
  if (photos[id]) {
    const { data, info } = await sharp(join(graded, photos[id])).autoOrient()
      .resize(intro ? w / 2 : w, height, { fit: "inside" }).png().toBuffer({ resolveWithObject: true });
    const left = intro ? w - info.width : Math.floor((w - info.width) / 2);
    const top = Math.floor((height - info.height) / 2);
    if (info.width < w || info.height < height) {
      layers.push({ input: await spill(data, w, intro ? 0.23 : 0.34), left: 0, top: 0 });
      layers.push(overlay(`<defs><radialGradient id="falloff" r="65%">
        <stop offset=".33" stop-color="#020303" stop-opacity=".04"/>
        <stop offset="1" stop-color="#020303" stop-opacity=".90"/>
      </radialGradient></defs><rect width="100%" height="100%" fill="url(#falloff)"/>`, w));
    }
    layers.push({ input: data, left, top });
  }

  if (id === "front") {
    const ink = "#20180f";
    const title = Array.from(album.title, (ch, i) => type(ch, 621, 139 + 77 * i, 61, 0, ink)).join("");
    layers.push(overlay(title + type(String(album.year), 621, 525, 25, 4, ink, "middle", "Baskerville, serif"), w));
  } else if (id === "dedication") {
    layers.push(overlay(paragraph(copy.dedication, 773, 516, 24, 4, 42, 84, 9)));
  } else if (intro) {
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
    .toFile(join(root, output));
}

mkdirSync(join(root, "spreads"), { recursive: true });
const copyOnly = process.argv.includes("--copy-only");
if (!copyOnly) {
  await render("front", album.frontCover, 768);
  await render("back", album.backCover, 768);
}
for (const { id, file } of album.spreads) {
  if (!copyOnly || Object.hasOwn(copy, id)) await render(id, file);
}
