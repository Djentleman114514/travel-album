// Optional local art direction step. Only the exported spreads are needed by npm run build.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import sharp from "sharp";
import { books } from "../../japan/src/books.js";
import { plan } from "./layout.mjs";

const source = ".local-workspace/japan-source/public";
const output = ".work/japan-layout";
const originals = JSON.parse(readFileSync(join(source, "originals.json"), "utf8"));
const { chapters } = books[0];
const selected = new Set(process.argv.slice(2).map(Number));
const width = 3072;
const height = 2048;
const used = new Set();

for (const n of selected) assert(Number.isInteger(n) && n > 0 && n <= chapters.length, "Invalid spread number");
for (const dir of ["masters", "spreads"]) mkdirSync(join(output, dir), { recursive: true });

async function place({ id, x, y, w, h, edge }) {
  const wire = id === "wires";
  const meta = wire ? { size: [3072, 4096] } : originals.find(item => item.id === id);
  const bytes = readFileSync(wire ? ".work/japan-photo/wires.png" : join(source, meta.file));
  if (!wire) assert.equal(createHash("sha256").update(bytes).digest("hex"), meta.sha256);
  const [sw, sh] = meta.size;
  const rw = w ? w * 2 : Math.round(h * 2 * sw / sh);
  const rh = h ? h * 2 : Math.round(w * 2 * sh / sw);
  const left = edge === "left" ? 0 : edge === "right" ? width - rw : Math.round(x * 2 - rw / 2);
  const top = Math.round(y * 2 - rh / 2);
  assert(left >= 0 && top >= 0 && left + rw <= width && top + rh <= height, "Photo outside spread");
  const { data, info } = await sharp(bytes).autoOrient()
    .resize(w ? { width: rw } : { height: rh }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [rw, rh, 3]);
  return { input: data, raw: { width: rw, height: rh, channels: 3 }, left, top };
}

for (const [i, chapter] of chapters.entries()) {
  const { ground, images, type } = plan[chapter.id];
  for (const { id } of images) {
    assert(!used.has(id), "Repeated image " + id);
    used.add(id);
  }
  if (selected.size && !selected.has(i + 1)) continue;
  const layers = await Promise.all(images.map(place));
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1536 1024"><rect width="1536" height="1024" fill="${ground}"/>${type}</svg>`);
  const master = join(output, "masters", chapter.id + ".png");
  await sharp(svg).composite(layers).removeAlpha().png({ compressionLevel: 3 }).toFile(master);
  for (const { input, raw, left, top } of layers) {
    const photo = await sharp(master).extract({ left, top, width: raw.width, height: raw.height }).raw().toBuffer();
    assert(input.equals(photo), "Photo changed in " + chapter.id);
  }
  const name = basename(chapter.artwork || chapter.id + ".png");
  const spread = sharp(master).resize(1536, 1024);
  if (name.endsWith(".webp")) spread.webp({ quality: 94, smartSubsample: true, effort: 5 });
  else spread.png({ compressionLevel: 8 });
  await spread.toFile(join(output, "spreads", name));
  console.log(i + 1, name);
}
assert.equal(used.size, 55);
