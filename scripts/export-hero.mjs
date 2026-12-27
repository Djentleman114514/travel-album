// Optional local asset export step. Only the exported WebP files in homepage/hero/ are needed by npm run build.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { heroPhotos } from "../homepage/books.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const japanOriginals = join(root, ".local-workspace/japan-source/public/originals");
const singaporeOriginals = join(root, ".local-workspace/legacy-root/albums/singapore/assets/originals");
const outputDir = join(root, "homepage/hero");

const SOURCES = {
  "japan-coastal-crossing": join(japanOriginals, "31.jpg"),
  "singapore-strait-sunset": join(singaporeOriginals, "IMG20260303191112.jpg"),
  "japan-shibuya-night": join(japanOriginals, "42.jpg"),
  "singapore-merlion-night": join(singaporeOriginals, "IMG20260302194452.jpg"),
  "japan-coastal-tram": join(japanOriginals, "43.jpg"),
  "singapore-palm-shadows": join(singaporeOriginals, "IMG20260303171824.jpg"),
  "japan-train-viaduct": join(japanOriginals, "09.jpg"),
  "singapore-serangoon-road": join(singaporeOriginals, "IMG20260303105015.jpg"),
  "japan-night-screens": join(japanOriginals, "18.jpg"),
  "singapore-sentosa-ships": join(singaporeOriginals, "IMG20260303171703.jpg"),
  "japan-cab-window": join(japanOriginals, "47.png"),
  "singapore-north-bridge-road": join(singaporeOriginals, "IMG20260302172232.jpg"),
  "japan-temple-facade": join(japanOriginals, "04.jpg"),
  "singapore-twilight-horizon": join(singaporeOriginals, "IMG20260303194443.jpg"),
  "japan-city-railways": join(japanOriginals, "46.png"),
  "singapore-botanic-gardens": join(singaporeOriginals, "IMG20260304143748.jpg"),
  "japan-shoreline": join(japanOriginals, "33.jpg"),
  "singapore-night-fireworks": join(singaporeOriginals, "IMG20260303195502.jpg"),
};

mkdirSync(outputDir, { recursive: true });
assert.deepEqual(heroPhotos.map(item => item.id), Object.keys(SOURCES));

for (const { id } of heroPhotos) {
  const sourcePath = SOURCES[id];
  const destPath = join(outputDir, id + ".webp");
  await sharp(sourcePath)
    .autoOrient()
    .resize({ width: 1920, withoutEnlargement: true })
    .webp({ quality: 90, effort: 6 })
    .toFile(destPath);
  const meta = await sharp(destPath).metadata();
  assert.equal(meta.width, 1920, `${id} should export at 1920px width`);
  assert.ok(meta.width > meta.height, `${id} should be landscape`);
  assert.ok(!meta.exif && !meta.xmp && !meta.iptc, `Unexpected metadata in ${id}`);
  console.log(`${id}.webp (${meta.width}x${meta.height})`);
}
