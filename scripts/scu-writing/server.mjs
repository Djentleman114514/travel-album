import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";

const root = resolve(import.meta.dirname, "../..");
const albumDir = join(root, "albums/scu");
const graded = join(root, "scu/已调色");
const port = Number(process.env.SCU_PORT || 4181);
const home = "http://127.0.0.1:" + port;
const out = join(root, ".local-workspace/scu", process.env.SCU_TEST === "1" ? "writing-test" : "writing");
const draft = join(out, "川大路二段-文稿.json");
mkdirSync(out, { recursive: true });
const read = file => JSON.parse(readFileSync(file, "utf8"));
const digest = data => createHash("sha256").update(data).digest("hex");
const assets = new Map();
const cache = new Map();
let catalog;

function load() {
  const album = read(join(albumDir, "album.json"));
  const sources = read(join(albumDir, "sources.json"));
  const layouts = read(join(albumDir, "layouts.json"));
  const copy = read(join(albumDir, "copy.json"));
  const pages = [{ id: "front", title: "封面", file: album.frontCover }, ...album.spreads,
    ...(album.backCover ? [{ id: "back", title: "封底", file: album.backCover }] : [])];
  const items = [];
  let chapter = "开篇";
  for (const [i, page] of pages.entries()) {
    if (page.title.includes(" · ")) chapter = page.title;
    if (page.id === "closing") chapter = "尾声";
    const label = i === 0 || page.id === "back" ? page.title : "第 " + String(i).padStart(2, "0") + " 跨";
    const base = { spread: page.id, page: label, chapter };
    const spread = join(albumDir, page.file);
    assets.set("/spread/" + page.id, spread);
    const text = (id, title, hint) => items.push({
      ...base, id: "text:" + id, title, hint, type: "text",
    });
    if (page.id === "dedication") text("dedication", "开篇献词", copy.dedication);
    if (page.id === "introduction") {
      text("introduction", "相册简述", copy.introduction);
      text("colophon", "简述落款", copy.colophon);
    }
    const boxes = layouts[page.id];
    for (const [j, [file]] of boxes.entries()) {
      const path = join(graded, sources[file] ?? file);
      const stat = statSync(path);
      const key = [file, stat.size, stat.mtimeMs].join("/");
      if (!cache.has(key)) cache.set(key, digest(readFileSync(path)));
      const hash = cache.get(key);
      assets.set("/photo/" + hash, path);
      const side = boxes.length > 1 ? (j === 0 ? "左图" : "右图") : "";
      items.push({ ...base, id: "photo:" + file, type: "photo", file, hash, side, hint: copy.captions[file] ?? "",
        title: page.title + (side ? " · " + side : "") });
    }
    if (page.id === "closing") text("closing", "致谢词", copy.closing);
    if (page.id === "back") text("endnote", "尾页文案", "");
  }
  if (new Set(items.map(i => i.id)).size !== items.length) throw Error("重复的图片文件名，请检查排版");
  const previous = existsSync(draft) ? read(draft) : { entries: [], revision: 0 };
  const unused = new Set([...previous.entries, ...(previous.detached || [])]);
  const renamed = new Map();
  const entries = items.map(item => {
    let old = [...unused].find(e => e.id === item.id);
    if (!old && item.hash) {
      old = [...unused].find(e => e.hash === item.hash && !items.some(i => i.id === e.id));
    }
    if (old) {
      unused.delete(old);
      renamed.set(old.id, item.id);
    }
    return { ...item, text: old?.text ?? item.hint ?? "", blank: old?.blank ?? false };
  });
  const order = previous.order?.map(id => renamed.get(id)).filter(Boolean) || [];
  if (order.length) {
    for (const e of entries) if (e.type === "photo" && !order.includes(e.id)) order.push(e.id);
  }
  catalog = { title: album.title, version: digest(JSON.stringify(items)), revision: previous.revision,
    updated: previous.updated, order, entries, detached: [...unused] };
  return catalog;
}

function save(data) {
  const current = load();
  if (data.version !== current.version || data.revision !== current.revision) return false;
  const { changes, order } = data;
  if (!Array.isArray(order) || !Array.isArray(changes)) throw Error("格式有误");
  const photos = current.entries.filter(e => e.type === "photo");
  if (order.length && (photos.length !== order.length || !photos.every(e => order.includes(e.id)))) {
    throw Error("照片顺序有误");
  }
  for (const { id, text, blank } of changes) {
    const entry = current.entries.find(e => e.id === id);
    if (!entry || typeof text !== "string" || typeof blank !== "boolean" || (blank && text.trim())) {
      throw Error("文案有误");
    }
    Object.assign(entry, { text, blank });
  }
  current.order = order;
  current.revision++;
  current.updated = new Date().toISOString();
  writeFileSync(draft + ".tmp", JSON.stringify(current, null, 2) + "\n", { mode: 0o600 });
  renameSync(draft + ".tmp", draft);
  return current.revision;
}

const ui = new Map([["/", ["index.html", "text/html"]], ["/style.css", ["style.css", "text/css"]],
  ["/editor.js", ["editor.js", "text/javascript"]]]);
load();
createServer(async (req, res) => {
  const send = (code, data, type = "application/json") => {
    res.writeHead(code, { "Content-Type": type + (type.startsWith("image") ? "" : "; charset=utf-8"),
      "Cache-Control": type.startsWith("image") ? "private, max-age=60" : "no-store",
      "Content-Security-Policy": "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
      "Cross-Origin-Resource-Policy": "same-origin", "X-Content-Type-Options": "nosniff" });
    res.end(type === "application/json" ? JSON.stringify(data) : data);
  };
  try {
    if (req.headers.host !== "127.0.0.1:" + port) return send(403, {});
    if (req.method === "POST" && req.url === "/draft" && req.headers.origin === home &&
        req.headers["content-type"] === "application/json") {
      let body = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4000000) return send(413, {});
      }
      const revision = save(JSON.parse(body));
      return send(revision ? 200 : 409, { revision });
    }
    if (req.method !== "GET") return send(405, {});
    if (req.url === "/draft") return send(200, load());
    if (ui.has(req.url)) {
      const [file, type] = ui.get(req.url);
      return send(200, readFileSync(join(import.meta.dirname, file)), type);
    }
    const [path, size] = req.url.split("?");
    const source = assets.get(path);
    if (source) {
      if (path.startsWith("/spread/")) return send(200, readFileSync(source), "image/webp");
      const pixels = size === "thumb" ? 144 : 1600;
      const preview = join(out, path.slice(7) + "-" + pixels + ".webp");
      if (!existsSync(preview)) {
        const image = await sharp(source).autoOrient().resize(pixels, pixels,
          { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
        writeFileSync(preview, image);
      }
      return send(200, readFileSync(preview), "image/webp");
    }
    send(404, {});
  } catch (error) {
    console.error(error.message);
    send(500, {});
  }
}).listen(port, "127.0.0.1", () => console.log(home + " · " + catalog.entries.length + " 项"));
