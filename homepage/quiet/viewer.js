import {
  $, app, arrow, compactMedia, constrainedNetwork, contents, expandIcon, getDecodedClone,
  gridIcon, isMobileMedia, mediaSrc, pad, predecode, reduced, saved, saveReading, spring, volume,
} from "./shared.js";
import { gestures } from "./gestures.js";

const normalizePath = pathname => {
  const stripped = pathname.replace(/index\.html$/, "");
  return stripped.endsWith("/") ? stripped : stripped + "/";
};

// Follow the published section breaks by ID, independent of spread numbering.
function chapterIndex(book) {
  const chapters = [];
  const special = book.pages.find(p => p.id === "yn01")?.title;
  const singaporeStarts = ["s02", "s06", "s08a", "s09", "s13"];
  for (let n = 1; n <= book.count; n++) {
    const { id, title } = book.pages[n];
    let name;
    if (book.slug === "japan") {
      name = special && /^yn\d+$/.test(id) ? special : book.subtitle;
      if (name === chapters.at(-1)?.name) continue;
    } else if ((book.slug === "singapore" && singaporeStarts.includes(id))
      || / · /.test(title) || ["dedication", "introduction", "closing"].includes(id)) {
      name = title;
    } else if (n > 1) continue;
    if (chapters.length) chapters.at(-1).end = n - 1;
    chapters.push({ name: name || book.subtitle || book.title, start: n, end: book.count });
  }
  return chapters;
}

// Three copies let each reel cross 9/0 in the direction of the whole number.
function pageReels(counter, count, signal) {
  const column = "0123456789".repeat(3).split("").join("\n");
  const digits = Array.from(pad(count), () => `<i><b>${column}</b></i>`).join("");
  const transform = position => `translateY(${-position}em)`;
  let previous;
  const stop = () => counter.getAnimations({ subtree: true }).forEach(a => a.cancel());
  reduced.addEventListener("change", stop, { signal });
  return (n, title) => {
    const printed = n > 0 && n <= count;
    counter.setAttribute("aria-label", printed ? `第 ${n} 跨，共 ${count} 跨` : title);
    if (!printed) {
      previous = undefined;
      counter.textContent = title;
      return;
    }
    if (n === previous) return;
    if (previous === undefined) counter.innerHTML = `<span aria-hidden="true">${digits} / ${count}</span>`;
    const value = String(n).padStart(pad(count).length, "0");
    for (const [i, reel] of counter.querySelectorAll("b").entries()) {
      const target = 10 + Number(value[i]);
      const start = Number(reel.dataset.position);
      if (target === start) continue;
      reel.dataset.position = target;
      reel.style.transform = transform(target);
      if (previous === undefined || reduced.matches) continue;
      const direction = Math.sign(n - previous);
      const steps = ((target - start) * direction + 10) % 10;
      reel.getAnimations().forEach(a => a.cancel());
      reel.animate([{ transform: transform(target - direction * steps) }, { transform: transform(target) }],
        { duration: 650, easing: "cubic-bezier(.22,1.2,.36,1)" });
    }
    previous = n;
  };
}

export function viewer(book, { signal, navigate = url => location.assign(url) } = {}) {
  const count = book.count;
  const chapters = chapterIndex(book);
  const chapterAt = n => chapters.find(c => n <= c.end) || chapters.at(-1);
  const last = book.pages.length - 1;
  const hasBackCover = last > count;
  const viewerPath = book.path + "view/";
  const record = saved(book);
  const seen = new Set(record.seen);
  const numbers = book.pages.slice(1, count + 1).map((item, i) =>
    `<button data-to="${i + 1}" title="${item.title}">${pad(i + 1)}</button>`).join("");
  const albumLink = `<a class="return label" href="${book.path}" aria-label="返回相册首页">${arrow("left")}<span>Back</span></a>`;
  const gallery = `<button class="grid-open" aria-label="索引 (G)" aria-haspopup="dialog">${gridIcon}</button>`;
  const expand = `<button class="expand" aria-label="沉浸模式 (F)">${expandIcon}</button>`;
  const menu = '<button class="menu" aria-label="打开侧栏 (I)">☰</button>';
  document.title = book.title + " · " + book.subtitle;
  document.body.classList.add("reading");
  app.innerHTML = `<div class="glow" aria-hidden="true"><div></div><div></div></div>
    <div class="rail">${albumLink}<span>${book.title}</span>${menu}</div>
    <div class="page-count" role="img"></div>
    <aside class="panel">
      <div class="tools">${albumLink}${gallery}${expand}<button class="close" aria-label="关闭侧栏">×</button></div>
      <div class="identity">
        <small>${volume(book)} &nbsp; / &nbsp; ${book.year ?? 2026}</small>
        <h1>${book.title}</h1><i class="rule"></i>
        <div>${book.zh}</div><em>${book.subtitle}</em>
      </div>
      <div class="current" aria-live="polite"></div>
      <div class="numbers">${numbers}</div>
      <div class="covers"><button data-to="0">封面</button>${hasBackCover ? `<button data-to="${last}">封底</button>` : ""}</div>
      <a href="/#journeys" class="following label">Journeys ${arrow()}</a>
    </aside>
    <section class="stage" aria-label="翻阅画册">
      <div class="canvas"></div>
      <div class="mobile-bar">${albumLink}${gallery}${expand}${menu}</div>
      <div class="hud">
        ${gallery}${expand}
        <small class="percent"></small>
        <div class="progress">
          <div class="track ${count <= 30 ? "segments" : "ticks"}" style="--count:${count}"><i></i></div>
          <input type="range" min="1" max="${count}" value="1" aria-label="跳到跨页">
          <div class="preview"><img alt=""><small></small></div>
        </div>
      </div>
      <div class="rotate">横屏观看更佳 &nbsp; ⟳</div>
    </section>
    <dialog class="sheet" role="dialog" aria-label="索引">
      <div class="sheet-head"><h2>索引</h2><em>${book.title}</em><button class="close" aria-label="关闭索引">×</button></div>
      <div class="chapters">${chapters.map(({ name, start, end }, i) =>
        `<button data-chapter="${i}">${name}<small>${pad(start)}${end > start ? "–" + pad(end) : ""}</small></button>`).join("")}</div>
      <div class="chapter-grid"></div>
    </dialog>`;

  const stage = $(".stage");
  const canvas = $(".canvas");
  const sheet = $(".sheet");
  const slider = $(".progress input");
  const hud = $(".hud");
  const roll = pageReels($(".page-count"), count, signal);
  let indexButton;
  const progress = spring(120, 20, x => hud.style.setProperty("--progress", x / 100), signal);

  function showPageNumber(n) {
    const percent = Math.min(100, 100 * n / count);
    $(".percent").textContent = Math.round(percent) + "%";
    roll(n, book.pages[n].title);
    progress(percent);
  }

  const glowLayers = [...app.querySelectorAll(".glow > div")];
  const isActiveView = () => !signal?.aborted && canvas.isConnected;
  let glowSlot = 0;
  let currentGlow = "";
  let page;
  let lastTurn = 0;
  let lastDirection = 1;
  let pageReady;
  let idle;
  let scrubTimer;
  let preloadToken = 0;
  let closingToJourneys = false;
  const max = last;
  const listenOpts = signal ? { signal } : undefined;
  const readHash = () => /^#\d+$/.test(location.hash) ? Math.min(last, Number(location.hash.slice(1))) : 0;
  const inDrawer = () => app.classList.contains("drawer");
  const inFocus = () => app.classList.contains("immersive");
  const contentsUrl = () => book.path + (page > 0 && page <= count ? "#spread-" + page : "#contents");

  signal?.addEventListener("abort", () => {
    preloadToken++;
    clearTimeout(idle);
    clearTimeout(scrubTimer);
    if (sheet.open) sheet.close();
    document.body.classList.remove("reading");
    delete app.dataset.viewerPage;
    app.className = "";
  });

  function wake() {
    if (!isActiveView()) return;
    app.classList.remove("idle");
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (!isActiveView() || sheet.open || hud.contains(document.activeElement) || hovering) return;
      app.classList.add("idle");
      app.classList.remove("controls");
    }, 2500);
  }

  let hovering = false;
  hud.onpointerenter = event => { hovering = event.pointerType === "mouse"; wake(); };
  hud.onpointerleave = () => { hovering = false; wake(); };
  hud.addEventListener("focusin", wake, listenOpts);
  hud.addEventListener("focusout", wake, listenOpts);

  function closeOverlays() {
    if (!isActiveView()) return;
    if (sheet.open) {
      sheet.close();
      indexButton?.focus({ preventScroll: true });
    }
    app.classList.remove("drawer");
    stage.removeAttribute("inert");
    wake();
  }

  function toggleMenu() {
    if (!isActiveView()) return;
    if (inDrawer()) return closeOverlays();
    app.classList.add("drawer");
    stage.inert = true;
    $(".panel .close").focus({ preventScroll: true });
  }

  function selectChapter(chapter) {
    const grid = $(".chapter-grid");
    for (const button of sheet.querySelectorAll("[data-chapter]")) {
      button.setAttribute("aria-pressed", chapters[button.dataset.chapter] === chapter);
    }
    grid.innerHTML = contents(book, chapter);
    grid.scrollTop = 0;
    const selected = grid.querySelector(`[data-to="${page}"]`);
    selected?.setAttribute("aria-current", "page");
    selected?.scrollIntoView({ block: "nearest", behavior: "instant" });
    // Start the stagger in the visible rows when opening far into a chapter.
    const top = grid.getBoundingClientRect().top;
    const skip = [...grid.querySelectorAll(".tile")].findIndex(el => el.getBoundingClientRect().bottom > top);
    grid.style.setProperty("--skip", Math.max(0, skip));
  }

  function toggleGrid(opener) {
    if (!isActiveView()) return;
    if (sheet.open) return closeOverlays();
    indexButton = inDrawer() ? $(isMobileMedia() ? ".mobile-bar .menu" : ".rail .menu") : opener;
    closeOverlays();
    sheet.showModal();
    selectChapter(chapterAt(page));
    const selected = sheet.querySelector('[aria-pressed="true"]');
    selected.focus({ preventScroll: true });
    selected.scrollIntoView({ block: "nearest", behavior: "instant" });
  }

  sheet.oncancel = event => {
    event.preventDefault();
    closeOverlays();
  };

  function immersive() {
    if (!isActiveView()) return;
    closeOverlays();
    app.classList.toggle("immersive");
    app.classList.remove("controls");
    for (const button of app.querySelectorAll(".expand")) button.setAttribute("aria-pressed", inFocus());
    wake();
  }

  function updateGlow(url) {
    if (!isActiveView() || !url || url === currentGlow) return;
    currentGlow = url;
    glowSlot = 1 - glowSlot;
    glowLayers[glowSlot].style.backgroundImage = `url("${url}")`;
    glowLayers[glowSlot].classList.add("active");
    glowLayers[1 - glowSlot].classList.remove("active");
  }

  function renderInfo(item) {
    if (!isActiveView()) return;
    const printed = page > 0 && page <= count;
    const label = printed ? pad(page) : "";
    const currentEl = $(".current");
    currentEl.innerHTML = `<span>${label}</span><em>${item.title}</em>`;
    showPageNumber(page);
    slider.value = Math.max(1, Math.min(page, count));
    slider.setAttribute("aria-valuetext", item.title);
    for (const el of app.querySelectorAll(".panel [data-to]")) {
      const n = Number(el.dataset.to);
      el.setAttribute("aria-current", n === page ? "page" : "false");
      el.classList.toggle("seen", seen.has(n));
    }
  }

  function artwork(item) {
    const frame = document.createElement("div");
    frame.className = "frame";
    if (!item.id) frame.classList.add("single");
    const targetUrl = mediaSrc(item);
    frame.dataset.activeSrc = targetUrl;
    frame.dataset.fullSrc = item.src;

    const cached = getDecodedClone(targetUrl);
    if (cached) {
      cached.alt = item.title;
      cached.className = "full";
      frame.classList.add("loaded");
      if (targetUrl === item.src) frame.dataset.upgraded = "1";
      frame.append(cached);
      return { frame, ready: Promise.resolve() };
    }

    const preview = new Image();
    preview.alt = "";
    preview.decoding = "async";
    preview.src = item.thumb;
    preview.className = "placeholder";

    const image = new Image();
    image.alt = item.title;
    image.decoding = "async";
    image.className = "full";
    image.fetchPriority = "high";
    if (targetUrl === item.src) frame.dataset.upgraded = "1";

    const loadCurrent = () => new Promise(resolve => {
      frame.querySelector(".retry")?.remove();
      image.src = targetUrl;
      predecode(targetUrl, "high").then(entry => {
        if (!frame.isConnected) return resolve();
        if (entry?.ready || (image.complete && image.naturalWidth > 0)) {
          frame.classList.add("loaded");
          resolve();
        } else {
          const retry = document.createElement("button");
          retry.className = "retry";
          retry.textContent = "重新加载";
          retry.onclick = () => loadCurrent();
          frame.append(retry);
          resolve();
        }
      });
    });

    frame.append(preview, image);
    return { frame, ready: loadCurrent() };
  }

  function upgradeZoomedFrame() {
    if (!isActiveView()) return;
    const item = book.pages[page];
    const frame = canvas.lastElementChild;
    if (!item || !frame || frame.dataset.upgraded === "1") return;
    const img = frame.querySelector(".full");
    if (!img) return;
    frame.dataset.upgraded = "1";
    predecode(item.src, "high").then(entry => {
      if (entry?.ready && isActiveView() && frame.isConnected) img.src = item.src;
      else frame.dataset.upgraded = "";
    });
  }

  async function schedulePreloads(n, dir, sequential = false) {
    const token = ++preloadToken;
    await pageReady;
    if (token !== preloadToken || !isActiveView() || document.hidden) return;

    // A direct link or a jump may be a single-page visit. Expand only on a turn.
    if (!sequential || constrainedNetwork()) {
      const next = book.pages[n + dir];
      if (next) predecode(mediaSrc(next), "low");
      return;
    }

    const indices = isMobileMedia()
      ? (dir >= 0 ? [n + 1, n + 2, n - 1] : [n - 1, n - 2, n + 1])
      : (dir >= 0 ? [n + 1, n + 2, n - 1, n + 3, n + 4, n - 2] : [n - 1, n - 2, n + 1, n - 3, n - 4, n + 2]);

    const tasks = [];
    for (const idx of indices) {
      if (!book.pages[idx]) continue;
      tasks.push({
        url: mediaSrc(book.pages[idx]),
        priority: idx === n + dir ? "" : "low",
      });
    }

    let cursor = 0;
    const worker = async () => {
      while (cursor < tasks.length) {
        if (token !== preloadToken || !isActiveView() || document.hidden || constrainedNetwork()) return;
        const job = tasks[cursor++];
        await predecode(job.url, job.priority);
      }
    };
    await Promise.all([worker(), worker()]);
  }

  function draw(n, quick = false, directionHint = 0) {
    if (!isActiveView() || n === page || n < 0 || n > max) return;
    clearTimeout(scrubTimer);
    const previous = page;
    const dir = directionHint || (previous === undefined || n > previous ? 1 : -1);
    lastDirection = dir;
    page = n;
    app.dataset.viewerPage = String(n);
    const item = book.pages[n];
    const old = canvas.lastElementChild;
    const { frame, ready } = artwork(item);
    const now = performance.now();
    const duration = reduced.matches ? 200 : quick || now - lastTurn < 740 ? 360 : 680;
    lastTurn = now;
    closeOverlays();
    touch.reset();
    app.classList.remove("controls");
    updateGlow(item?.thumb);
    canvas.replaceChildren(frame);
    if (old) {
      old.getAnimations().forEach(animation => animation.cancel());
      canvas.prepend(old);
      const options = { duration, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" };
      const outgoing = old.animate(reduced.matches
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [{ transform: "translate3d(0,0,0)", opacity: 1 }, { transform: `translate3d(${-dir * 28}%,0,0)`, opacity: .34 }],
      options);
      outgoing.onfinish = () => old.remove();
      frame.animate(reduced.matches
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ transform: `translate3d(${dir * 100}%,0,0)` }, { transform: "translate3d(0,0,0)" }],
      options);
    }
    if (isActiveView()) {
      if (n > 0 && n <= count) seen.add(n);
      if (n > 0) saveReading(book, n, seen);
      if (normalizePath(location.pathname) === viewerPath) {
        history.replaceState(history.state, "", n ? "#" + n : viewerPath);
      }
      renderInfo(item);
    }
    pageReady = ready;
    schedulePreloads(n, dir, Math.abs(n - previous) === 1);
  }

  function closeToJourneys() {
    if (!isActiveView() || closingToJourneys) return;
    closingToJourneys = true;
    clearTimeout(scrubTimer);
    closeOverlays();
    touch.reset();
    app.classList.remove("controls");
    // Finish any in-flight spread slide so the book-close transition captures a centered page.
    for (const child of [...canvas.children]) {
      for (const animation of child.getAnimations()) {
        if (typeof animation.finish === "function") animation.finish();
        else animation.cancel();
      }
    }
    Promise.resolve(navigate("/#journeys")).finally(() => {
      if (isActiveView()) closingToJourneys = false;
    });
  }

  function step(direction, quick) {
    if (!isActiveView() || closingToJourneys) return;
    if (direction > 0 && page === max) {
      closeToJourneys();
    } else {
      draw(page + direction, quick, direction);
    }
  }

  const touch = gestures(canvas, {
    step, wake, immersive,
    onZoom: upgradeZoomedFrame,
    exit: () => { if (isActiveView()) navigate(contentsUrl()); },
    toggle: () => {
      if (!isActiveView()) return;
      wake();
      app.classList.toggle("controls");
    },
  }, signal);

  app.addEventListener("click", event => {
    if (!isActiveView()) return;
    const following = event.target.closest("a.following");
    if (following && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      closeToJourneys();
      return;
    }
    const button = event.target.closest("button");
    if (inDrawer() && !event.target.closest(".panel")) {
      event.preventDefault();
      return closeOverlays();
    }
    if (!button) {
      if (sheet.open) closeOverlays();
      return;
    }
    if (button.dataset.chapter !== undefined) selectChapter(chapters[button.dataset.chapter]);
    else if (button.dataset.to !== undefined) {
      closeOverlays();
      draw(Number(button.dataset.to));
    } else if (button.matches(".close")) closeOverlays();
    else if (button.matches(".grid-open")) toggleGrid(button);
    else if (button.matches(".menu")) toggleMenu();
    else if (button.matches(".expand")) immersive();
  }, listenOpts);

  addEventListener("keydown", event => {
    if (!isActiveView() || event.altKey || event.metaKey || event.ctrlKey) return;
    wake();
    const key = event.key.toLowerCase();
    if (key === "escape") {
      event.preventDefault();
      if (sheet.open || inDrawer()) closeOverlays();
      else if (touch.zoomed()) touch.reset();
      else if (inFocus()) immersive();
      else navigate(contentsUrl());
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
      if (!event.repeat || ((!forward || page < max) && performance.now() - lastTurn > 260)) {
        step(forward ? 1 : -1, event.repeat);
      }
    }
  }, listenOpts);

  addEventListener("hashchange", () => {
    if (isActiveView() && normalizePath(location.pathname) === viewerPath) draw(readHash());
  }, listenOpts);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) preloadToken++;
    else if (isActiveView()) schedulePreloads(page, lastDirection);
  }, listenOpts);
  addEventListener("pointerdown", wake, { passive: true, ...listenOpts });
  addEventListener("pointermove", wake, { passive: true, ...listenOpts });
  compactMedia.addEventListener("change", () => {
    if (isActiveView() && !isMobileMedia()) upgradeZoomedFrame();
  }, listenOpts);

  function showSliderPreview(n, fraction) {
    if (!isActiveView()) return;
    const item = book.pages[n];
    const previewEl = $(".preview");
    if (!item || !previewEl) return;
    previewEl.querySelector("img").src = item.thumb;
    previewEl.querySelector("small").textContent = pad(n);
    previewEl.style.left = `clamp(78px, ${fraction * 100}%, 100% - 78px)`;
  }

  // Debounce full spread rendering while scrubbing so rapid drags never flood image requests.
  slider.oninput = () => {
    if (!isActiveView()) return;
    wake();
    const target = Number(slider.value);
    const item = book.pages[target];
    if (item) {
      showPageNumber(target);
      showSliderPreview(target, count > 1 ? (target - 1) / (count - 1) : 0);
    }
    clearTimeout(scrubTimer);
    scrubTimer = setTimeout(() => {
      if (isActiveView()) draw(target, true);
    }, 110);
  };
  slider.onchange = () => {
    if (!isActiveView()) return;
    clearTimeout(scrubTimer);
    draw(Number(slider.value), true);
  };
  // A clicked slider must not regain a visible focus ring on the next keyboard turn.
  slider.onpointerup = () => slider.blur();
  slider.onpointermove = event => {
    if (!isActiveView() || event.pointerType === "touch") return;
    const bounds = slider.getBoundingClientRect();
    const position = bounds.height > bounds.width
      ? (bounds.bottom - event.clientY) / bounds.height
      : (event.clientX - bounds.left) / bounds.width;
    const fraction = Math.max(0, Math.min(1, position));
    const n = Math.round(fraction * (count - 1)) + 1;
    showSliderPreview(n, fraction);
  };

  draw(readHash());
}
