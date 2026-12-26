import { $, app, arrow, contents, expandIcon, gridIcon, pad, reduced, saved, volume } from "./shared.js";
import { gestures } from "./gestures.js";

export function viewer(book, next) {
  const count = book.count;
  const back = count + 1;
  const record = saved(book);
  const seen = new Set(record.seen);
  const nextPath = next?.path || "/";
  const destination = next?.title || "Home";
  const numbers = book.pages.slice(1, -1).map((item, i) =>
    `<button data-to="${i + 1}" title="${item.title}">${pad(i + 1)}</button>`).join("");
  const indexLink = `<a class="return label" href="${book.path}#contents" aria-label="返回目录">${arrow("left")}<span>Index</span></a>`;
  const gallery = `<button class="grid-open" aria-label="全部跨页 (G)">${gridIcon}</button>`;
  const expand = `<button class="expand" aria-label="沉浸模式 (F)">${expandIcon}</button>`;
  const menu = '<button class="menu" aria-label="打开侧栏 (I)">☰</button>';
  document.title = book.title + " · " + book.subtitle;
  document.body.classList.add("reading");
  app.innerHTML = `<div class="glow"></div>
    <div class="rail">${indexLink}<span>${book.title}</span>${menu}</div>
    <aside class="panel">
      <div class="tools">${indexLink}${gallery}${expand}<button class="close" aria-label="关闭侧栏">×</button></div>
      <div class="identity">
        <small>${volume(book)} &nbsp; / &nbsp; 2026</small>
        <h1>${book.title}</h1><i class="rule"></i>
        <div>${book.zh}</div><em>${book.subtitle}</em>
      </div>
      <div class="current" aria-live="polite"></div>
      <div class="numbers">${numbers}</div>
      <div class="covers"><button data-to="0">封面</button><button data-to="${back}">封底</button></div>
      <a href="${nextPath}" class="following label">${destination} ${arrow()}</a>
    </aside>
    <section class="stage" aria-label="翻阅画册">
      <div class="canvas"></div>
      <div class="mobile-bar">${indexLink}${gallery}${expand}${menu}</div>
      <div class="hud">
        <div class="status"><span></span><em></em>${gallery}${expand}</div>
        <div class="progress">
          <div class="track ${count <= 30 ? "segments" : "ticks"}" style="--count:${count}"><i></i></div>
          <input type="range" min="1" max="${count}" value="1" aria-label="跳到跨页">
          <div class="preview"><img alt=""><small></small></div>
        </div>
      </div>
      <div class="rotate">横屏观看更佳 &nbsp; ⟳</div>
    </section>
    <dialog class="sheet"><div class="sheet-head"><h2>${book.title}</h2><button class="close" aria-label="关闭目录">×</button></div></dialog>`;

  const stage = $(".stage");
  const canvas = $(".canvas");
  const sheet = $(".sheet");
  const slider = $(".progress input");
  let page;
  let lastTurn = 0;
  let idle;
  let preloads = [];
  const max = next ? back + 1 : back;
  const readHash = () => /^#\d+$/.test(location.hash) ? Math.min(back, Number(location.hash.slice(1))) : 0;
  const inDrawer = () => app.classList.contains("drawer");
  const inFocus = () => app.classList.contains("immersive");
  const returnUrl = () => book.path + (page > 0 && page < back ? "#spread-" + page : "#contents");

  function wake() {
    app.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => {
      app.classList.add("idle");
      app.classList.remove("controls");
    }, 3000);
  }

  function closeOverlays() {
    sheet.close();
    app.classList.remove("drawer");
    $(".stage").removeAttribute("inert");
    wake();
  }

  function toggleMenu() {
    if (inDrawer()) return closeOverlays();
    if (!inFocus() && $(".panel").offsetWidth && getComputedStyle($(".panel")).position !== "absolute") return toggleGrid();
    app.classList.add("drawer");
    $(".stage").inert = true;
    $(".panel .close").focus({ preventScroll: true });
  }

  function toggleGrid() {
    if (sheet.open) return sheet.close();
    closeOverlays();
    if (!sheet.querySelector(".tiles")) sheet.insertAdjacentHTML("beforeend", contents(book, true));
    sheet.showModal();
    sheet.querySelector(".active")?.classList.remove("active");
    const selected = sheet.querySelector(`[data-to="${page}"]`);
    selected?.classList.add("active");
    selected?.scrollIntoView({ block: "center", behavior: "instant" });
  }

  function immersive() {
    closeOverlays();
    app.classList.toggle("immersive");
    for (const button of app.querySelectorAll(".expand")) button.setAttribute("aria-pressed", inFocus());
    wake();
  }

  function renderInfo(item) {
    const printed = page > 0 && page <= count;
    const label = printed ? pad(page) : "";
    $(".current").innerHTML = `<span>${label}</span><em>${item.title}</em>`;
    $(".status span").textContent = printed ? label + " / " + count : item.title;
    $(".status em").textContent = printed ? item.title : "";
    $(".track i").style.width = Math.min(100, 100 * page / count) + "%";
    slider.value = Math.max(1, Math.min(page, count));
    slider.setAttribute("aria-valuetext", item.title);
    for (const link of app.querySelectorAll(".return")) link.href = returnUrl();
    for (const el of app.querySelectorAll(".panel [data-to]")) {
      const n = Number(el.dataset.to);
      el.setAttribute("aria-current", n === page ? "page" : "false");
      el.classList.toggle("seen", seen.has(n));
    }
  }

  function artwork(item) {
    const frame = document.createElement("div");
    frame.className = "frame";
    if (!item) {
      frame.classList.add("handoff");
      frame.style.backgroundImage = `linear-gradient(#08080888,#08080888),url("${next.featureImage}")`;
      frame.innerHTML = `<a href="${next.path}view/"><small>Next journey</small>
        <strong>${destination} ${arrow()}</strong>继续翻页进入</a>`;
      return frame;
    }
    if (!item.id) frame.classList.add("single");
    const preview = new Image();
    preview.alt = "";
    preview.src = item.thumb;
    preview.className = "placeholder";
    const image = new Image();
    image.alt = item.title;
    image.className = "full";
    image.onload = () => frame.classList.add("loaded");
    image.onerror = () => {
      const retry = document.createElement("button");
      retry.textContent = "重新加载";
      retry.onclick = () => { retry.remove(); image.src = item.src; };
      frame.append(retry);
    };
    image.fetchPriority = "high";
    image.src = item.src;
    frame.append(preview, image);
    return frame;
  }

  function draw(n, quick = false) {
    if (n === page || n < 0 || n > max) return;
    const previous = page;
    page = n;
    const item = book.pages[n];
    const old = canvas.lastElementChild;
    const frame = artwork(item);
    const now = performance.now();
    const duration = reduced.matches ? 200 : quick || now - lastTurn < 740 ? 380 : 750;
    lastTurn = now;
    closeOverlays();
    touch.reset();
    app.classList.remove("controls");
    app.classList.toggle("ending", !item);
    $(".glow").style.backgroundImage = `url("${item?.thumb || next.featureImage}")`;
    canvas.replaceChildren(frame);
    if (old) {
      old.getAnimations().forEach(animation => animation.cancel());
      canvas.prepend(old);
      const dir = page > previous ? 1 : -1;
      const options = { duration, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" };
      const outgoing = old.animate(reduced.matches ? [{ opacity: 1 }, { opacity: 0 }] :
        [{ transform: "none" }, { transform: `translateX(${-dir * 30}%)`, filter: "brightness(.4)" }], options);
      outgoing.onfinish = () => old.remove();
      frame.animate(reduced.matches ? [{ opacity: 0 }, { opacity: 1 }] :
        [{ transform: `translateX(${dir * 100}%)` }, { transform: "none" }], options);
    }
    if (!item) {
      $(".current").innerHTML = "<em>下一段旅程</em>";
      $(".covers [aria-current=page]")?.removeAttribute("aria-current");
    } else {
      if (n > 0 && n <= count) seen.add(n);
      if (n > 0) {
        try {
          localStorage.setItem(book.slug + "-reading", JSON.stringify({ position: n, seen: [...seen] }));
        } catch {}
      }
      history.replaceState(null, "", n ? "#" + n : location.pathname);
      renderInfo(item);
    }
    preloads = preloads.filter(img => Math.abs(img.index - n) <= 2);
    for (const index of [n + 1, n - 1, n + 2, n - 2]) {
      if (!book.pages[index] || preloads.some(img => img.index === index)) continue;
      const img = new Image();
      img.index = index;
      img.fetchPriority = "low";
      img.src = book.pages[index].src;
      preloads.push(img);
    }
  }

  function step(direction, quick) {
    if (direction > 0 && page === max) {
      location.assign(next ? next.path + "view/" : "/");
    } else draw(page + direction, quick);
  }

  const touch = gestures(canvas, {
    step, wake, immersive, exit: () => location.assign(returnUrl()),
    toggle: () => {
      wake();
      app.classList.toggle("controls");
    },
  });
  app.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (inDrawer() && !event.target.closest(".panel")) {
      event.preventDefault();
      return closeOverlays();
    }
    if (!button) return;
    if (button.dataset.to !== undefined) {
      closeOverlays();
      draw(Number(button.dataset.to));
    } else if (button.matches(".close")) closeOverlays();
    else if (button.matches(".grid-open")) toggleGrid();
    else if (button.matches(".menu")) toggleMenu();
    else if (button.matches(".expand")) immersive();
  });
  addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key.toLowerCase();
    if (key === "escape") {
      event.preventDefault();
      if (sheet.open || inDrawer()) closeOverlays();
      else if (touch.zoomed()) touch.reset();
      else if (inFocus()) immersive();
      else location.assign(returnUrl());
      return;
    }
    if (inDrawer() && key === "i") return closeOverlays();
    if (sheet.open && key === "g") return toggleGrid();
    if (sheet.open || inDrawer()) return;
    if (key === "i") toggleMenu();
    if (key === "f") immersive();
    if (key === "g") toggleGrid();
    if (key === "arrowright" || key === "arrowleft") {
      event.preventDefault();
      const forward = key === "arrowright";
      if (!event.repeat || ((!forward || page < back) && performance.now() - lastTurn > 290)) {
        step(forward ? 1 : -1, event.repeat);
      }
    }
  });
  addEventListener("hashchange", () => draw(readHash()));
  addEventListener("pointermove", wake, { passive: true });
  slider.oninput = () => draw(Number(slider.value), true);
  slider.onpointermove = event => {
    if (event.pointerType === "touch") return;
    const bounds = slider.getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const n = Math.round(fraction * (count - 1)) + 1;
    $(".preview img").src = book.pages[n].thumb;
    $(".preview small").textContent = pad(n);
    $(".preview").style.left = `clamp(78px, ${fraction * 100}%, 100% - 78px)`;
  };
  draw(readHash());
}
