const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const doc = await fetch("/draft").then(r => r.json());
const entries = doc.entries;
const photos = entries.filter(e => e.type === "photo");
const original = photos.map(e => e.id);
const find = id => entries.find(e => e.id === id);
const done = e => e.blank || !!e.text.trim();
const photoUrl = e => "/photo/" + e.hash;
const area = $("copy");
const status = $("state");
const pending = new Set();
let current = find(localStorage.getItem("scu-writing-current")) || entries[0];
let timer, saving, conflicted = false, sorting = [], selected;
let orderChanged = false;
let spreadMode = false;

function state(label, warning = false) {
  status.textContent = label;
  status.classList.toggle("warn", warning);
}

function schedule() {
  clearTimeout(timer);
  if (conflicted) return;
  state("待保存");
  timer = setTimeout(save, 450);
}

async function save() {
  clearTimeout(timer);
  if (conflicted) return;
  if (saving) return saving;
  if (!pending.size && !orderChanged) return;
  const changes = [...pending].map(({ id, text, blank }) => ({ id, text, blank }));
  const order = [...doc.order];
  const body = JSON.stringify({ version: doc.version, revision: doc.revision, changes, order });
  state("正在保存…");
  saving = fetch("/draft", { method: "POST", headers: { "Content-Type": "application/json" },
    body, keepalive: body.length < 19000 }).then(async response => {
    if (response.status === 409) {
      conflicted = true;
      state("版本冲突，请先导出备份", true);
      return;
    }
    if (!response.ok) throw Error();
    doc.revision = (await response.json()).revision;
    doc.updated = new Date().toISOString();
    for (const value of changes) {
      const entry = find(value.id);
      if (entry.text === value.text && entry.blank === value.blank) pending.delete(entry);
    }
    if (JSON.stringify(order) === JSON.stringify(doc.order)) orderChanged = false;
    if (pending.size || orderChanged) schedule();
    else state("✓ 已存到本机");
  }).catch(() => state("保存失败，点此重试", true)).finally(() => { saving = null; });
  return saving;
}

status.onclick = save;
window.addEventListener("beforeunload", e => {
  if (pending.size || orderChanged) {
    save();
    e.preventDefault();
    e.returnValue = "";
  }
});
document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
$("download").onclick = () => {
  save();
  const file = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = "川大路二段-文稿.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
};

function ordered() {
  if (!doc.order.length) return entries;
  let i = 0;
  return entries.map(e => e.type === "text" ? e : find(doc.order[i++]));
}

function visible() {
  return ordered().filter(e => {
    const f = $("filter").value;
    return !f || (f === "text" && e.type === "text") ||
      (f === "pending" && (!done(e) || e === current)) || f === e.chapter;
  });
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function thumb(entry) {
  const img = element("img");
  img.src = photoUrl(entry) + "?thumb";
  img.alt = "";
  img.loading = "lazy";
  return img;
}

function list() {
  const nav = $("list");
  nav.replaceChildren();
  let group;
  const items = visible();
  for (const entry of items) {
    const section = doc.order.length ? "建议顺序" : entry.chapter;
    if (group !== section) nav.append(element("h3", group = section));
    const button = element("button");
    button.className = "entry";
    button.setAttribute("aria-current", entry === current);
    const icon = entry.type === "photo" ? thumb(entry) : element("span", "T");
    if (entry.type === "text") icon.className = "glyph";
    const label = element("span", entry.title);
    label.append(element("em", entry.page));
    const mark = element("i", entry.blank ? "—" : done(entry) ? "✓" : "");
    if (entry === current) mark.id = "mark";
    button.append(icon, label, mark);
    button.onclick = () => choose(entry);
    nav.append(button);
  }
  $("prev").disabled = items.indexOf(current) < 1;
  $("next").disabled = items.indexOf(current) === items.length - 1;
  $("number").textContent = pad(ordered().indexOf(current) + 1) + " / " + entries.length;
  nav.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
}

function counts() {
  const count = entries.filter(done).length;
  $("meter").max = entries.length;
  $("meter").value = count;
  $("progress").textContent = count + " / " + entries.length;
  $("length").textContent = Array.from(current.text.replace(/\s/g, "")).length + " 字";
  $("blank").disabled = !!current.text.trim();
  $("blank").checked = current.blank;
  area.disabled = current.blank;
  $("mark").textContent = current.blank ? "—" : done(current) ? "✓" : "";
}

function picture() {
  $("picture").src = spreadMode ? "/spread/" + current.spread : photoUrl(current);
  $("picture").alt = current.title;
  $("switch").hidden = current.type === "text";
  $("switch").textContent = spreadMode ? "看照片" : "看跨页";
  $("filename").textContent = spreadMode ? "当前成品　/　" + current.page : current.file;
}

function choose(entry) {
  current = entry;
  localStorage.setItem("scu-writing-current", current.id);
  document.body.classList.remove("open");
  const isText = entry.type === "text";
  spreadMode = isText;
  picture();
  $("location").textContent = entry.chapter + "　 /　 " + entry.page;
  $("category").textContent = entry.page + "　 /　 " + (isText ? "独立文案" : "照片文案");
  $("title").textContent = entry.title;
  area.value = entry.text;
  area.placeholder = isText ? "在这里写" + entry.title + "…" : "为这张照片写点什么…";
  $("note").textContent = entry.id === "text:introduction"
    ? "落款在下一项单独填写。修改会自动保存到本机草稿。"
    : "自动保存到本机草稿，成品预览保持原样。按 ⌘ + 回车写下一项。";
  list();
  counts();
}

function step(n) {
  const items = visible();
  const target = items[items.indexOf(current) + n];
  if (target) choose(target);
}

for (const chapter of new Set(entries.map(e => e.chapter))) {
  $("filter").add(new Option(chapter, chapter));
}
$("filter").onchange = () => {
  if ($("filter").value === "pending" && entries.every(done)) {
    $("filter").value = "";
    state("全部已填写");
  }
  const items = visible();
  choose(items.find(e => e === current && !done(e)) || items.find(e => !done(e)) || items[0]);
};
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
$("menu").onclick = () => {
  document.body.classList.add("open");
  list();
};
$("shade").onclick = () => document.body.classList.remove("open");
$("switch").onclick = () => { spreadMode = !spreadMode; picture(); };
$("zoom").onclick = () => {
  $("light").querySelector("img").src = $("picture").src;
  $("light").showModal();
};
$("light").onclick = () => $("light").close();
area.oninput = () => {
  current.text = area.value;
  pending.add(current);
  counts();
  schedule();
};
$("blank").onchange = () => {
  current.blank = $("blank").checked;
  pending.add(current);
  counts();
  schedule();
};
document.addEventListener("keydown", e => {
  if (e.isComposing || document.querySelector("dialog[open]")) return;
  if (e.key === "Escape") document.body.classList.remove("open");
  if (e.metaKey || e.ctrlKey) {
    if (e.key === "Enter") { e.preventDefault(); step(1); area.focus(); }
    if (e.key === "s") { e.preventDefault(); save(); }
  }
});

function move(target) {
  if (target < 0 || target >= sorting.length) return;
  sorting.splice(sorting.indexOf(selected), 1);
  sorting.splice(target, 0, selected);
  grid();
}

function grid() {
  const parent = $("grid");
  parent.replaceChildren();
  sorting.forEach((id, index) => {
    const button = element("button");
    button.title = find(id).title;
    button.draggable = true;
    button.setAttribute("aria-current", id === selected);
    button.append(thumb(find(id)), pad(index + 1));
    button.onclick = () => { selected = id; grid(); };
    button.ondragstart = e => {
      selected = id;
      e.dataTransfer.setData("text/plain", id);
    };
    button.ondragover = e => { e.preventDefault(); button.classList.add("over"); };
    button.ondragleave = () => button.classList.remove("over");
    button.ondrop = e => {
      e.preventDefault();
      if (e.dataTransfer.getData("text/plain") === selected) move(index);
    };
    parent.append(button);
  });
  $("before").disabled = sorting.indexOf(selected) === 0;
  $("after").disabled = sorting.indexOf(selected) === sorting.length - 1;
  parent.querySelector("[aria-current=true]").scrollIntoView({ block: "nearest" });
}
$("sort").onclick = () => {
  sorting = [...(doc.order.length ? doc.order : original)];
  selected = current.type === "photo" ? current.id : sorting[0];
  $("sorter").showModal();
  grid();
};
$("before").onclick = () => move(sorting.indexOf(selected) - 1);
$("after").onclick = () => move(sorting.indexOf(selected) + 1);
$("reset").onclick = () => { sorting = [...original]; grid(); };
$("cancel").onclick = () => $("sorter").close();
$("apply").onclick = () => {
  doc.order = sorting.every((id, i) => id === original[i]) ? [] : [...sorting];
  orderChanged = true;
  $("sorter").close();
  $("filter").value = "";
  choose(find(selected));
  save();
};
state(doc.updated ? "✓ 已存到本机" : "自动保存到本机");
choose(current);
