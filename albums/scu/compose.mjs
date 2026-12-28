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

// x and y choose a point within the excess width or height, preserving aspect ratio.
async function frame(file, left, top, w, h, x = 0.5, y = 0.5) {
  const photo = sharp(join(graded, file));
  const { width: sw, height: sh } = await photo.metadata();
  const scale = Math.min(sw / w, sh / h);
  const cropW = Math.round(w * scale);
  const cropH = Math.round(h * scale);
  const input = await photo.extract({
    left: Math.round((sw - cropW) * x), top: Math.round((sh - cropH) * y),
    width: cropW, height: cropH,
  }).resize(w, h).png().toBuffer();
  return { input, left, top };
}

const full = (file, x, y) => frame(file, 0, 0, width, height, x, y);
const pair = (a, b) => [frame(a, 0, 0, 768, height), frame(b, 768, 0, 768, height)];
const cover = file => frame(file, 0, 0, 768, height);

async function opening() {
  const still = await full("IMG20260114185100.png", 0.64);
  const input = await sharp(still.input).blur(64).png().toBuffer();
  return [{ ...still, input }, overlay(
    '<rect width="100%" height="100%" fill="#030506" opacity=".90"/>' +
    paragraph(copy.dedication, 773, 516, 24, 4, 42, 84, 9)
  )];
}

async function introduction() {
  const chair = await frame("IMG_20260708_010959.png", 768, 0, 768, height);
  const shadow = await sharp(chair.input).flop().blur(64).png().toBuffer();
  const shade = `<defs><linearGradient id="shade">
    <stop stop-color="#080b09" stop-opacity=".88"/>
    <stop offset=".80" stop-color="#090d0b" stop-opacity=".82"/>
    <stop offset="1" stop-color="#090d0b" stop-opacity="0"/>
  </linearGradient></defs><rect width="860" height="1024" fill="url(#shade)"/>`;
  return [{ input: shadow, left: 0, top: 0 }, chair, overlay(shade +
    type(album.title, 108, 228, 44, 10, "#f3eddf", "start") +
    paragraph(copy.introduction || "……", 110, 531, 17, 9, 30, 60, 2, "start") +
    type(String(album.year), 110, 879, 26, 5, "#cec6b1", "start", "Baskerville, serif"))];
}

const layouts = {
  dedication: opening,
  introduction,
  glass: () => [full("IMG20260331182942.png", 0.5, 0.72)],
  windows: () => pair("IMG20260426110126.png", "1000019572.png"),
  stairs: () => pair("IMG20260509173549.png", "IMG20261227173315.png"),
  glance: () => [
    frame("IMG20260117154337.png", 0, 0, 436, height, 0.57),
    frame("IMG20260117154405.png", 436, 0, 588, height, 0.5),
    frame("IMG20260117154558.png", 1024, 0, 512, height, 0.42),
  ],
  jacaranda: () => [full("blue.png", 0.88)],
  clock: () => pair("IMG20260429103322.png", "IMG20260520105758.png"),
  reflection: () => [
    frame("IMG_20260729_203444.png", 0, 0, width, 618, 0.5, 0.36),
    frame("IMG20260519192646.png", 0, 618, width, 406, 0.5, 0.85),
  ],
  passage: () => [
    frame("IMG20261120163720.png", 0, 0, 680, height),
    frame("IMG20261120164519.png", 680, 0, 364, height, 0.66),
    frame("IMG20261120163930_20261228103908.png", 1044, 0, 492, height, 0.12),
  ],
  leaves: () => [full("IMG20261209162954.png", 0.5, 0.02)],
  rooftops: () => pair("IMG20260724192309.png", "IMG20260718200726.png"),
  lake: () => [full("IMG20260608195925.png", 0.45)],
  lamps: () => [full("IMG20260917192530.png", 0.94)],
  closing: () => [
    full("IMG20261219185825.png", 0.5, 0.58),
    overlay('<rect width="100%" height="100%" fill="#040507" opacity=".32"/>' +
      paragraph(copy.closing, 771, 511, 25, 6, 39, 77, 6)),
  ],
};

async function save(file, layers, w = width) {
  const images = await Promise.all(layers);
  await sharp({ create: { width: w, height, channels: 3, background: "#000" } })
    .composite(images).webp({ quality: 93, effort: 6, smartSubsample: true })
    .toFile(join(root, file));
}

mkdirSync(join(root, "spreads"), { recursive: true });
const copyOnly = process.argv.includes("--copy-only");
if (!copyOnly) {
  const ink = "#20180f";
  const title = Array.from(album.title, (letter, i) => type(letter, 621, 131 + 82 * i, 61, 0, ink)).join("");
  await save(album.frontCover, [
    cover("IMG20261127182431.png"),
    overlay(title + type(String(album.year), 621, 535, 25, 4, ink, "middle", "Baskerville, serif"), 768),
  ], 768);
  await save(album.backCover, [frame("IMG20260114185100.png", 0, 0, 768, height, 0.72)], 768);
}
for (const spread of album.spreads) {
  if (!copyOnly || Object.hasOwn(copy, spread.id)) await save(spread.file, await layouts[spread.id]());
}
