import { editions as books } from "./editions.js";
import { enableShelfOrdering } from "./shelf-order.js";
import { spreadStart, spreadPages, spreadOffset } from "./spreads.js";

gsap.registerPlugin(Flip);
const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const pointer = matchMedia("(hover: hover) and (pointer: fine)");
const byId = id => books.find(book => book.id === id);
const home = $("#home");
const reader = $("#reader");
const paper = $("#paper");
const shelf = $(".shelf");
const seek = $("#seek");
const previous = $("#prev");
const next = $("#next");
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
const url = (book, index) => book.pages[index].file;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const titleButton = (button, name, label) => {
  button.innerHTML = icon(name);
  button.title = label;
  button.setAttribute("aria-label", label);
};
const store = (key, value) => {
  try { localStorage.setItem("mocha-photo-library:" + key, value); } catch {}
};
const recall = key => {
  try { return localStorage.getItem("mocha-photo-library:" + key); } catch { return null; }
};
const bookmark = i => (i + 1) + "–" + (i + 2);
const positions = new Map(books.map(book => {
  const pos = Number(recall(book.id));
  return [book.id, Number.isInteger(pos) && pos > 0 && pos < book.pages.length - 1 ? spreadStart(pos) : 0];
}));
const pageInfo = book => positions.get(book.id) > 0
  ? '<span class="resume">' + icon("mark") + '读到 ' + bookmark(positions.get(book.id)) + ' 页</span>'
  : book.pages.length + " 页";
let mode = "faces";
let selected = books[0];
let current = null;
let position = 0;
let pending = null;
let origin;
let opening;
let turn;
let switching;
let touch;
let shelfScroll = 0;
const warmed = new Map();

function syncTheme() {
  const night = document.documentElement.dataset.theme === "night";
  for (const el of all(".theme")) titleButton(el, night ? "sun" : "moon", night ? "切换到日间" : "切换到夜间");
  $("meta[name=theme-color]").content = night ? "#161716" : "#eeeae2";
}
for (const button of all(".theme")) button.onclick = () => {
  const value = document.documentElement.dataset.theme === "night" ? "day" : "night";
  document.documentElement.dataset.theme = value;
  store("theme", value);
  syncTheme();
};
syncTheme();

function edition(book) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "edition";
  el.dataset.no = book.number;
  el.dataset.id = book.id;
  el.style.setProperty("--cover", book.paper);
  el.setAttribute("aria-label", "翻阅 " + book.title + "，" + book.place + "，" + book.pages.length + " 页");
  el.innerHTML = '<span class="board-anchor"><span class="board"><span class="jacket"><img alt="" draggable="false"></span></span></span>' +
    '<span class="caption"><span><span class="book-name" lang="en"></span><span class="meta"><span class="place"></span><i></i><span class="date"></span><i></i><span class="extent"></span></span></span>' +
    '<span class="go">' + icon("arrow") + '</span></span>';
  $(".jacket img", el).src = url(book, 0);
  $(".book-name", el).textContent = book.title;
  $(".date", el).textContent = book.date;
  $(".place", el).textContent = book.place;
  $(".extent", el).innerHTML = pageInfo(book);
  const board = $(".board", el);
  // Only the printed board tilts. The hit area, title and focus ring stay fixed.
  el.addEventListener("pointermove", event => {
    if (!pointer.matches || motion.matches || current) return;
    const r = el.getBoundingClientRect();
    gsap.to(board, {
      y: -8, rotationX: (0.5 - (event.clientY - r.top) / r.height) * 5,
      rotationY: ((event.clientX - r.left) / r.width - 0.5) * 7,
      duration: .26, ease: "power2.out", overwrite: "auto", transformPerspective: 1350,
    });
  });
  el.addEventListener("pointerleave", () => {
    gsap.to(board, { y: 0, rotationX: 0, rotationY: 0, duration: motion.matches ? 0 : .32, ease: "power3.out", overwrite: true, clearProps: "transform" });
  });
  el.addEventListener("click", () => openBook(book, el));
  return el;
}

function selectPreview(book, animate = true) {
  if (selected === book && $("#selected .edition")) return;
  selected = book;
  for (const a of all(".volume__link")) a.setAttribute("aria-current", String(a.dataset.id === book.id));
  const preview = edition(book);
  $("#selected").replaceChildren(preview);
  if (animate && !motion.matches) gsap.from(preview, { opacity: .4, x: 8, duration: .18, ease: "power2.out", clearProps: "opacity,transform" });
}

for (const book of books) {
  const li = document.createElement("li");
  li.className = "volume";
  li.dataset.bookId = book.id;
  li.style.cssText = "--ink-spine:" + (book.number === 2 ? "#f1e8da" : book.ink) + ";--paper:" + book.paper +
    ";--thickness:" + book.thickness + ";--height:" + book.height;
  li.innerHTML = '<a class="volume__link" draggable="false"><span class="binding"><strong></strong><b></b></span></a>';
  const a = $("a", li);
  a.href = "#" + book.id;
  a.dataset.title = book.title;
  a.dataset.id = book.id;
  a.setAttribute("aria-label", "预览 " + book.title);
  a.setAttribute("aria-keyshortcuts", "Shift+ArrowLeft Shift+ArrowRight");
  $("strong", a).textContent = book.city;
  $("b", a).textContent = "0" + book.number;
  a.addEventListener("pointerenter", () => { if (pointer.matches && !ordering.busy) selectPreview(book); });
  a.addEventListener("focus", () => { if (!ordering.busy) selectPreview(book); });
  a.addEventListener("click", event => {
    event.preventDefault();
    if (event.detail === 0 || (pointer.matches && selected === book)) openBook(book, a);
    else selectPreview(book);
  });
  shelf.append(li);
}
const faces = new Map(books.map(book => [book.id, edition(book)]));
function arrangeFaces() {
  for (const li of all(".volume[data-book-id]", shelf)) $("#faces").append(faces.get(li.dataset.bookId));
}
const ordering = enableShelfOrdering({
  shelf, viewport: $(".viewport"),
  onStart: () => switching?.progress(1),
  onChange: arrangeFaces,
});
arrangeFaces();
selectPreview(byId(shelf.firstElementChild.dataset.bookId), false);
$("#count").textContent = books.length + " 本 · " + books.reduce((n, book) => n + book.pages.length, 0) + " 页";
function switchMode(value) {
  if (mode === value || ordering.busy) return;
  switching?.progress(1);
  const prev = $("#" + mode);
  const dest = $("#" + value);
  mode = value;
  for (const b of all("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === value));
  prev.hidden = true;
  dest.hidden = false;
  if (motion.matches) return;
  switching = gsap.timeline({ defaults: { ease: "power3.out" } })
    .from(dest.children, { autoAlpha: 0, y: 14, stagger: .045, duration: .31, clearProps: "opacity,visibility,transform" });
}
for (const b of all("[data-mode]")) b.onclick = () => switchMode(b.dataset.mode);

function show(dialog) {
  dialog.showModal();
  if (!motion.matches) gsap.fromTo(dialog, { opacity: .35, y: 10 }, { opacity: 1, y: 0, duration: .2, ease: "power2.out", clearProps: "transform,opacity", overwrite: true });
}
for (const dialog of all("dialog")) {
  $("[data-close]", dialog).onclick = () => dialog.close();
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
}
for (const key of ["about", "help"]) {
  $("#" + key + "-trigger").onclick = () => {
    $("#intro").hidden = key !== "about";
    $("#help").hidden = key !== "help";
    $("#info-title").textContent = key === "about" ? "关于书架" : "操作指南";
    show($("#info"));
  };
}

// Only the two outside covers stand alone. All other views use the same pair.
const end = () => current.pages.length - 1;
const align = n => spreadStart(clamp(n, 0, end()));
const pair = i => spreadPages(i, current.pages.length);
const chapter = i => i === 0 ? "封面" : i === end() ? "封底" : current.titles[Math.floor((i - 1) / 2)];
const rangeText = pages => pages.length > 1 ? (pages[0] + 1) + "–" + (pages[1] + 1) : String(pages[0] + 1);
const advance = () => position + pair(position).length;
function picture(i) {
  const img = new Image();
  img.draggable = false;
  img.alt = current.pages[i].alt;
  img.src = url(current, i);
  return img;
}
function makeFrame(n) {
  const frame = document.createElement("div");
  frame.className = pair(n).length === 1 ? "frame cover" : "frame";
  for (const i of pair(n)) {
    const leaf = document.createElement("div");
    leaf.className = "leaf" + (i % 2 === 0 ? " right-page" : "") + (!i || i === end() ? " outside" : "");
    leaf.dataset.page = String(i + 1);
    leaf.append(picture(i));
    frame.append(leaf);
  }
  return frame;
}
function warmNeighbors() {
  const low = Math.max(0, position - 2);
  const high = Math.min(end(), advance() + 1);
  for (const i of warmed.keys()) if (i < low || i > high) warmed.delete(i);
  for (let i = low; i <= high; i++) {
    if (warmed.has(i)) continue;
    const img = new Image();
    img.src = url(current, i);
    warmed.set(i, img);
  }
}
function updateControls() {
  const visible = pair(position);
  const label = rangeText(visible);
  previous.disabled = position === 0;
  next.disabled = position === end();
  $("#where").innerHTML = label + ' <span>/ ' + current.pages.length + "</span>";
  $("#chapter").textContent = chapter(position);
  seek.max = String(current.titles.length + 1);
  seek.value = String(Math.ceil(position / 2));
  seek.setAttribute("aria-valuetext", "第 " + label + " 页");
  seek.style.setProperty("--at", 100 * seek.valueAsNumber / Number(seek.max) + "%");
  paper.dataset.position = position;
  warmNeighbors();
}
function settle() {
  opening?.progress(1);
  turn?.progress(1);
}
function go(value, effect = true) {
  if (!current) return;
  settle();
  const n = align(value);
  const old = position;
  if (n === old && effect) return;
  const was = $(".frame", paper);
  const frame = makeFrame(n);
  position = n;
  $("#failure").hidden = true;
  updateControls();

  // Commit both images at once. A slow response for an earlier request must
  // never replace the active spread or reveal just one of its two pages.
  pending = frame;
  paper.setAttribute("aria-busy", "true");
  if (!was) {
    frame.style.opacity = "0";
    paper.append(frame);
  }
  Promise.all(all("img", frame).map(img => img.decode())).then(() => {
    if (pending !== frame) return;
    pending = null;
    paper.setAttribute("aria-busy", "false");
    // Save only the last fully decoded spread, never a failed or superseded request.
    const mark = n === end() ? 0 : n;
    positions.set(current.id, mark);
    store(current.id, mark);
    frame.style.opacity = "";
    const done = () => {
      paper.replaceChildren(frame);
      gsap.set(frame, { clearProps: "transform,opacity" });
      turn = null;
    };
    if (!effect || motion.matches || !was) return done();
    paper.append(frame);
    // The entire composition moves together, including during a turn.
    const direction = n > old ? 1 : -1;
    const duration = old === 0 || n === end() ? .54 : .39;
    turn = gsap.timeline({ onComplete: done })
      .to(was, { opacity: 0, xPercent: -1.5 * direction, duration: duration * .65, ease: "power2.out" }, 0)
      .from(frame, { opacity: 0, xPercent: 2 * direction, rotationY: 6 * direction, duration, ease: "power3.out" }, 0);
  }).catch(() => {
    if (pending !== frame) return;
    pending = null;
    paper.setAttribute("aria-busy", "false");
    $("#failure").hidden = false;
  });
}

function openBook(book, trigger, record = true) {
  if (current || ordering.busy) return;
  switching?.progress(1);
  current = book;
  origin = trigger;
  const board = $(".board", trigger) || $("#selected .board");
  const source = board.getBoundingClientRect();
  const start = positions.get(book.id) || 1;
  const animate = !motion.matches && !positions.get(book.id) && source.width > 0;
  shelfScroll = window.scrollY;
  if (record) history.pushState({ book: book.id }, "", "#" + book.id);
  document.title = book.title + " · On the Shelf";
  $("#reader-title").textContent = book.title;
  home.hidden = true;
  reader.hidden = false;
  document.body.classList.add("reading");
  $("#back").focus({ preventScroll: true });
  go(animate ? 0 : start, false);
  if (!animate) return;
  // The same printed cover moves from its shelf position to the reading position.
  const target = $(".leaf", paper).getBoundingClientRect();
  const floating = board.cloneNode(true);
  floating.setAttribute("aria-hidden", "true");
  const place = box => Object.assign(floating.style, {
    top: box.top + "px", left: box.left + "px", width: box.width + "px", height: box.height + "px",
  });
  floating.removeAttribute("style");
  floating.style.cssText = "position:fixed;pointer-events:none;z-index:3;--cover:" + book.paper + ";--depth:5px";
  place(source);
  document.body.append(floating);
  paper.style.visibility = "hidden";
  const state = Flip.getState(floating);
  place(target);
  opening = Flip.from(state, {
    scale: true, duration: .36, ease: "power3.inOut",
    onComplete() {
      opening = null;
      floating.remove();
      paper.style.visibility = "";
      go(start);
    },
  });
}
function closeBook() {
  if (!current) return;
  settle();
  for (const dialog of all("dialog[open]")) dialog.close();
  for (const el of all(".edition")) {
    const book = byId(el.dataset.id);
    $(".extent", el).innerHTML = pageInfo(book);
    const mark = positions.get(book.id);
    el.setAttribute("aria-label", (mark ? "从第 " + bookmark(mark) + " 页继续读 " : "翻阅 ") + book.title);
  }
  reader.hidden = true;
  home.hidden = false;
  document.body.classList.remove("reading");
  document.title = "On the Shelf · 私人摄影书架";
  pending = null;
  paper.replaceChildren();
  warmed.clear();
  current = null;
  touch = null;
  window.scrollTo(0, shelfScroll);
  origin?.focus({ preventScroll: true });
  if (!motion.matches) gsap.from($("#" + mode), { opacity: .5, duration: .22, clearProps: "opacity" });
}
function backHome() {
  if (history.state?.book) history.back();
  else {
    history.replaceState(null, "", location.pathname + location.search);
    closeBook();
  }
}
function route() {
  const book = byId(location.hash.slice(1));
  if (current && book !== current) closeBook();
  if (book && !current) openBook(book, mode === "faces" ? faces.get(book.id) : $("#selected .edition"), false);
}
window.addEventListener("popstate", route);
$("#back").onclick = backHome;
previous.onclick = () => go(position - 1);
next.onclick = () => go(advance());
$("#retry").onclick = () => go(position, false);
seek.oninput = () => go(spreadOffset(seek.valueAsNumber), false);
motion.addEventListener("change", () => {
  settle();
  switching?.progress(1);
  const boards = all(".board");
  gsap.killTweensOf(boards);
  gsap.set(boards, { clearProps: "transform" });
});
window.addEventListener("resize", settle);

paper.addEventListener("pointerdown", event => {
  if (event.button !== 0 || !event.isPrimary || !event.target.closest(".leaf")) return;
  touch = { x: event.clientX, y: event.clientY, id: event.pointerId };
  paper.setPointerCapture(event.pointerId);
});
paper.addEventListener("pointercancel", () => { touch = null; });
paper.addEventListener("pointerup", event => {
  if (event.pointerId !== touch?.id) return;
  const x = event.clientX - touch.x;
  const y = event.clientY - touch.y;
  touch = null;
  if (Math.abs(y) > Math.max(14, Math.abs(x))) return;
  const bounds = paper.getBoundingClientRect();
  let ahead = event.clientX >= bounds.left + bounds.width / 2;
  if (Math.abs(x) >= 26) ahead = x < 0;
  else if (Math.abs(x) > 9) return;
  else if (position === 0 || position === end()) ahead = position === 0;
  go(ahead ? advance() : position - 1);
});

$("#contents").onclick = () => {
  settle();
  const list = $("#grid-list");
  list.replaceChildren();
  $("#index-title").textContent = current.title + " · 目录";
  for (let i = 0; i <= end(); i += pair(i).length) {
    const target = i;
    const item = document.createElement("button");
    item.type = "button";
    item.className = "thumb";
    const mini = document.createElement("span");
    mini.className = "mini";
    const pages = pair(i);
    for (const n of pages) {
      const img = new Image();
      img.loading = "lazy";
      img.alt = "";
      img.src = url(current, n);
      mini.append(img);
    }
    // A thumbnail remains a neutral placeholder until both halves load.
    mini.classList.add("waiting");
    const reveal = () => {
      if (all("img", mini).every(img => img.complete && img.naturalWidth)) mini.classList.remove("waiting");
    };
    for (const img of mini.children) img.addEventListener("load", reveal, { once: true });
    reveal();
    const number = document.createElement("span");
    number.textContent = rangeText(pages);
    const label = document.createElement("strong");
    label.textContent = chapter(i);
    if (i === position) item.setAttribute("aria-current", "page");
    item.append(mini, number, label);
    item.onclick = () => {
      $("#index").close();
      go(target);
    };
    list.append(item);
  }
  show($("#index"));
  const active = $(".thumb[aria-current]");
  active.focus({ preventScroll: true });
  active.scrollIntoView({ block: "center" });
};
$("#index").addEventListener("close", () => $("#grid-list").replaceChildren());

const pan = $("#pan");
const glass = $("#glass");
let power = 1;
let scroll;
function magnify(amount, reset = false) {
  const center = (axis, size, extent) => reset ? .5 : (pan[axis] + pan[size] / 2) / pan[extent];
  const x = center("scrollLeft", "clientWidth", "scrollWidth");
  const y = center("scrollTop", "clientHeight", "scrollHeight");
  power = clamp(amount, 1, 4);
  const fit = Math.min(pan.clientWidth, pan.clientHeight * pair(position).length * .75);
  glass.style.width = Math.floor(fit * power) + "px";
  glass.style.height = Math.floor(fit * power / pair(position).length / .75) + "px";
  $("#mag").textContent = Math.round(power * 100) + "%";
  $("#less").disabled = power === 1;
  $("#more").disabled = power === 4;
  pan.scrollLeft = x * pan.scrollWidth - pan.clientWidth / 2;
  pan.scrollTop = y * pan.scrollHeight - pan.clientHeight / 2;
}
function refreshDetail() {
  $("#detail-label").textContent = rangeText(pair(position)) + " / " + current.pages.length;
  $("#zoom-prev").disabled = position === 0;
  $("#zoom-next").disabled = position === end();
  const images = pair(position).map(picture);
  glass.classList.add("waiting");
  glass.replaceChildren(...images);
  magnify(1, true);
  Promise.all(images.map(img => img.decode())).then(() => {
    if (glass.firstChild === images[0]) glass.classList.remove("waiting");
  }).catch(() => {
    if (glass.firstChild === images[0]) $("#loupe").close();
  });
}
function detailStep(ahead) {
  go(ahead ? advance() : position - 1, false);
  refreshDetail();
}
$("#zoom-prev").onclick = () => detailStep(false);
$("#zoom-next").onclick = () => detailStep(true);
$("#zoom-trigger").onclick = () => {
  settle();
  show($("#loupe"));
  refreshDetail();
};
$("#mag").onclick = () => magnify(1, true);
$("#more").onclick = () => magnify(power + .5);
$("#less").onclick = () => magnify(power - .5);
pan.onpointerdown = event => {
  if (event.pointerType !== "mouse" || event.button !== 0) return;
  scroll = [event.clientX + pan.scrollLeft, event.clientY + pan.scrollTop];
  pan.setPointerCapture(event.pointerId);
};
pan.onpointermove = event => {
  if (!scroll) return;
  pan.scrollLeft = scroll[0] - event.clientX;
  pan.scrollTop = scroll[1] - event.clientY;
};
pan.onlostpointercapture = () => { scroll = null; };
$("#loupe").addEventListener("close", () => glass.replaceChildren());
window.addEventListener("resize", () => { if ($("#loupe").open) magnify(1, true); });

document.addEventListener("keydown", event => {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || ordering.busy) return;
  const key = event.key;
  if ($("#loupe").open && ["ArrowRight", "ArrowLeft"].includes(key)) {
    event.preventDefault();
    return detailStep(key === "ArrowRight");
  }
  if ($("dialog[open]")) return;
  if (current) {
    if (key === "Escape") return backHome();
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    go(key === "Home" ? 0 : key === "End" ? end() : key === "ArrowLeft" ? position - 1 : advance());
  } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) {
    event.preventDefault();
    const links = all(mode === "spines" ? ".shelf .volume__link" : "#faces .edition");
    const here = links.indexOf(document.activeElement);
    const i = key === "Home" ? 0 : key === "End" ? links.length - 1 : here < 0 ? 0 : here + (key === "ArrowRight" ? 1 : -1);
    links[clamp(i, 0, links.length - 1)].focus();
  }
});
route();
