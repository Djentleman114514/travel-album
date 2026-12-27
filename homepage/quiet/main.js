import { albums } from "./catalog.js";
import {
  $, app, arrow, compactMedia, contents, isDecoded, isMobileMedia,
  mediaSrc, pad, predecode, reduced, saved, volume,
} from "./shared.js";
import { viewer } from "./viewer.js";

albums.forEach((book, i) => {
  book.number = i + 1;
  book.featurePage = book.pages[book.feature];
  book.featureImage = book.featurePage?.src || "";
});

// Stable slug + spread-ID references so reordering albums never breaks hero rotation or about backdrop.
const HERO_SLIDES = [
  ["japan", "new-31-coastal-crossing"],
  ["singapore", "s07b"],
  ["japan", "new-45-crossing-at-night-wide"],
  ["singapore", "s10"],
  ["japan", "new-46-coastal-tram-wide"],
];
const ABOUT_SPREAD = ["japan", "new-33-shoreline"];

function findSpread(slug, id) {
  const album = albums.find(item => item.slug === slug);
  if (!album) return null;
  const n = album.pages.findIndex(page => page.id === id);
  if (n < 1) return null;
  return { album, page: album.pages[n], n };
}

const journeysHref = "/#journeys";
const scrollCue = target => `<a class="scroll label" href="${target}">Scroll<i></i></a>`;
const nav = `<nav aria-label="网站导航">
  <a href="/">首页<small>Home</small></a>
  <a href="${journeysHref}">旅程<small>Journeys</small></a>
  <a href="/about/">关于<small>About</small></a>
</nav>`;
const header = `<header class="topbar"><a class="mark" href="/" aria-label="首页"></a>${nav}</header>`;
const footer = `<footer>${nav}<small>© 2026</small></footer>`;
const info = album => `<h2>${album.title}</h2>
  <i class="rule"></i>
  <div class="subtitle">${album.zh} <b>·</b> <em>${album.subtitle}</em></div>
  <p>${album.intro}</p>
  <small>2026 &nbsp; · &nbsp; ${album.count} Spreads</small>`;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const normalizePath = pathname => {
  const stripped = pathname.replace(/index\.html$/, "");
  return stripped.endsWith("/") ? stripped : stripped + "/";
};

function parseRoute(urlLike) {
  const url = new URL(urlLike, location.origin);
  if (url.origin !== location.origin) return null;
  const path = normalizePath(url.pathname);
  const book = albums.find(item => path === item.path || path === item.path + "view/");
  if (book) {
    const isViewer = path === book.path + "view/";
    return { kind: isViewer ? "viewer" : "album", book, next: albums[book.number], path, hash: url.hash, url };
  }
  if (path === "/about/") return { kind: "about", path, hash: url.hash, url };
  if (path === "/" || path === "/journeys/") return { kind: "home", path, hash: url.hash, url };
  return null;
}

if ("scrollRestoration" in history) history.scrollRestoration = "manual";

let activeController = null;
let currentRoute = parseRoute(location.href);
let currentStageSlug = albums[0]?.slug || "";
let navToken = 0;
let activeVT = null;
let scrollSaveTimer;

function saveHistorySnapshot(extra = {}) {
  try {
    history.replaceState({
      ...(history.state || {}),
      scrollY: window.scrollY,
      activeSlug: currentStageSlug,
      ...extra,
    }, "");
  } catch {}
}

function clearTransitionNames() {
  for (const el of document.querySelectorAll("[style*='view-transition-name']")) {
    el.style.viewTransitionName = "";
  }
}

function cancelActiveTransition(openingBook = null) {
  if (activeVT) {
    const vt = activeVT;
    activeVT = null;
    try { vt.skipTransition(); } catch {}
  }
  clearTransitionNames();
  delete document.documentElement.dataset.vt;
  for (const el of document.querySelectorAll(".open-book.opening, .open-book.closing")) {
    // Keep the current book unfolded until the browser captures its interior.
    if (el !== openingBook) el.classList.remove("opening", "closing");
  }
}

function observeNav(signal) {
  const update = () => $(".topbar")?.classList.toggle("solid", scrollY > innerHeight * 0.72);
  update();
  addEventListener("scroll", update, { passive: true, signal });
}

function home(route, { signal, restoredState, closingSlug } = {}) {
  document.title = "Photographs · 摄影";
  document.documentElement.style.removeProperty("--accent");

  const hashIndex = albums.findIndex(album => route.hash === "#" + album.slug);
  const closingIndex = closingSlug ? albums.findIndex(album => album.slug === closingSlug) : -1;
  const restoredIndex = restoredState?.activeSlug
    ? albums.findIndex(album => album.slug === restoredState.activeSlug)
    : -1;
  let active = closingIndex >= 0
    ? closingIndex
    : restoredIndex >= 0
      ? restoredIndex
      : hashIndex >= 0
        ? hashIndex
        : 0;
  const initialAlbum = albums[active];
  currentStageSlug = initialAlbum.slug;

  const matchedSlides = HERO_SLIDES.map(([slug, id]) => findSpread(slug, id)).filter(Boolean);
  const slides = matchedSlides.length
    ? matchedSlides
    : albums.filter(a => a.featurePage).map(album => ({ album, page: album.featurePage, n: album.feature }));

  app.innerHTML = `${header}<section class="hero">
    <div class="slides"></div>
    <div class="signature">
      <div>摄影</div>
      <h1>Photographs</h1>
      <p>城市 <b>·</b> 旅行 <b>·</b> 夜色</p>
    </div>
    <div class="hero-bottom">
      <a class="caption"></a>
      ${scrollCue(journeysHref)}
      <div class="cycle">
        <button class="prev" aria-label="上一张">${arrow("left")}</button>
        <span class="counter"></span><button class="timer" aria-label="暂停轮换"><i></i></button>
        <span>${pad(slides.length)}</span>
        <button class="next" aria-label="下一张">${arrow()}</button>
      </div>
    </div>
  </section>
  <section id="journeys" class="journeys-stage" style="--accent:${initialAlbum.accent}" aria-label="旅程画册">
    <div class="stage-bgs" aria-hidden="true">
      ${albums.map((album, i) => `<div class="stage-bg${i === active ? " active" : ""}" data-index="${i}" data-bg="${album.featurePage.thumb}"></div>`).join("")}
    </div>
    <div class="stage-directory">
      <small class="stage-eyebrow">Journeys &nbsp; · &nbsp; 01 — ${pad(albums.length)}</small>
      <div class="catalog-list" role="tablist" aria-label="选择旅程">
        ${albums.map((album, i) => `<button type="button" role="tab" class="catalog-item${i === active ? " active" : ""}" data-index="${i}" data-slug="${album.slug}" aria-selected="${i === active}" aria-controls="${album.slug}">
          <span class="index-num">${pad(album.number)}</span>
          <span class="index-title">${album.title}</span>
        </button>`).join("")}
      </div>
      <div class="stage-detail" aria-live="polite">
        <i class="rule"></i>
        <div class="subtitle"><span class="detail-zh">${initialAlbum.zh}</span> <b>·</b> <em class="detail-sub">${initialAlbum.subtitle}</em></div>
        <p class="detail-intro">${initialAlbum.intro}</p>
        <small class="detail-meta">2026 &nbsp; · &nbsp; ${initialAlbum.count} Spreads</small>
      </div>
    </div>
    <div class="stage-showcase">
      ${albums.map((album, i) => `<div class="stage-book${i === active ? " active" : ""}" id="${album.slug}" data-index="${i}"${i === active ? "" : " inert"}>
        <a class="open-book${closingSlug === album.slug ? " closing" : ""}" href="${album.path}" data-slug="${album.slug}" aria-label="翻开${album.zh}相册">
          <div class="binding">
            <img class="interior" data-role="interior" alt="" decoding="async">
            <img class="cover" data-role="cover" alt="${album.subtitle}" decoding="async">
          </div>
          <span>翻开 ${arrow()}</span>
        </a>
      </div>`).join("")}
    </div>
    <div class="stage-footer">
      <div class="stage-dots" aria-hidden="true">
        ${albums.map((_, i) => `<i class="${i === active ? "active" : ""}"></i>`).join("")}
      </div>
      <div class="ordinal"><span class="ordinal-current">${pad(initialAlbum.number)}</span> <i></i> ${pad(albums.length)}</div>
    </div>
  </section>${footer}`;

  const journeysEl = $("#journeys");
  const catalogList = $(".catalog-list");
  const catalogButtons = [...journeysEl.querySelectorAll(".catalog-item")];
  const stageBgs = [...journeysEl.querySelectorAll(".stage-bg")];
  const stageBooks = [...journeysEl.querySelectorAll(".stage-book")];
  const stageDots = [...journeysEl.querySelectorAll(".stage-dots i")];
  const stageDetail = $(".stage-detail");

  function warmAlbum(album) {
    if (!album) return;
    predecode(mediaSrc(album.featurePage));
    predecode(mediaSrc(album.pages[0]));
  }

  // Defer loading non-selected albums until the user hovers, swipes, or opens that album.
  function hydrateAlbum(index, decode = false) {
    const album = albums[index];
    if (!album) return;
    const bg = stageBgs[index];
    if (bg && !bg.style.backgroundImage) {
      bg.style.backgroundImage = `url("${bg.dataset.bg}")`;
    }
    const bookWrap = stageBooks[index];
    if (bookWrap) {
      const interior = bookWrap.querySelector(".interior");
      const cover = bookWrap.querySelector(".cover");
      const interiorSrc = mediaSrc(album.featurePage);
      const coverSrc = mediaSrc(album.pages[0]);
      if (interior && interior.getAttribute("src") !== interiorSrc) interior.src = interiorSrc;
      if (cover && cover.getAttribute("src") !== coverSrc) cover.src = coverSrc;
      bookWrap.dataset.hydrated = "1";
    }
    if (decode) warmAlbum(album);
  }

  compactMedia.addEventListener("change", () => {
    for (const [i, bookWrap] of stageBooks.entries()) {
      if (bookWrap.dataset.hydrated === "1") hydrateAlbum(i, i === active);
    }
  }, { signal });

  function syncTabScroll(button) {
    if (!button || catalogList.scrollWidth <= catalogList.clientWidth) return;
    const left = button.offsetLeft - (catalogList.clientWidth - button.offsetWidth) / 2;
    catalogList.scrollTo({ left, behavior: reduced.matches ? "instant" : "smooth" });
  }

  function selectAlbum(nextIndex, direction = 0, persistHistory = true) {
    if (nextIndex < 0 || nextIndex >= albums.length || nextIndex === active) return;
    const dir = direction || (nextIndex > active ? 1 : -1);
    const prevIndex = active;
    active = nextIndex;
    const album = albums[active];
    currentStageSlug = album.slug;
    hydrateAlbum(active, true);

    journeysEl.style.setProperty("--accent", album.accent);
    stageBgs[prevIndex]?.classList.remove("active");
    stageBgs[active]?.classList.add("active");

    catalogButtons[prevIndex]?.classList.remove("active");
    catalogButtons[prevIndex]?.setAttribute("aria-selected", "false");
    catalogButtons[active]?.classList.add("active");
    catalogButtons[active]?.setAttribute("aria-selected", "true");
    syncTabScroll(catalogButtons[active]);

    stageDots[prevIndex]?.classList.remove("active");
    stageDots[active]?.classList.add("active");
    $(".ordinal-current").textContent = pad(album.number);

    $(".detail-zh").textContent = album.zh;
    $(".detail-sub").textContent = album.subtitle;
    $(".detail-intro").textContent = album.intro;
    $(".detail-meta").innerHTML = `2026 &nbsp; · &nbsp; ${album.count} Spreads`;
    if (!reduced.matches) {
      stageDetail.getAnimations().forEach(a => a.cancel());
      stageDetail.animate(
        [{ opacity: .28, transform: "translate3d(0, 6px, 0)" }, { opacity: 1, transform: "translate3d(0, 0, 0)" }],
        { duration: 280, easing: "cubic-bezier(.22, 1, .36, 1)" },
      );
    }

    const prevBook = stageBooks[prevIndex];
    const nextBook = stageBooks[active];
    prevBook.classList.remove("active");
    prevBook.inert = true;
    nextBook.classList.add("active");
    nextBook.inert = false;
    if (!reduced.matches) {
      nextBook.getAnimations().forEach(a => a.cancel());
      nextBook.animate(
        [
          { opacity: 0, transform: `translate3d(${dir * 26}px, 10px, 0) scale(.965)` },
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
        ],
        { duration: 460, easing: "cubic-bezier(.22, 1, .36, 1)" },
      );
    }

    if (persistHistory) {
      const nextHash = albums.some(a => location.hash === "#" + a.slug) ? "#" + album.slug : location.hash;
      try {
        history.replaceState({ ...(history.state || {}), activeSlug: album.slug }, "", location.pathname + nextHash);
      } catch {}
    }
  }

  let hoverTimer;
  signal.addEventListener("abort", () => clearTimeout(hoverTimer));

  for (const [i, button] of catalogButtons.entries()) {
    button.addEventListener("pointerenter", event => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => selectAlbum(i), 150);
    });
    button.addEventListener("pointerleave", event => {
      if (event.pointerType !== "mouse") return;
      clearTimeout(hoverTimer);
    });
    button.addEventListener("click", () => {
      clearTimeout(hoverTimer);
      selectAlbum(i);
    });
  }

  catalogList.addEventListener("keydown", event => {
    const key = event.key;
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
    event.preventDefault();
    const step = key === "ArrowDown" || key === "ArrowRight" ? 1 : -1;
    const nextIndex = Math.max(0, Math.min(albums.length - 1, active + step));
    selectAlbum(nextIndex, step);
    catalogButtons[nextIndex]?.focus({ preventScroll: true });
  });

  // Mobile horizontal swipe on the showcase stage without blocking vertical page snap.
  let touchStart = null;
  let blockBookClickUntil = 0;
  journeysEl.addEventListener("pointerdown", event => {
    if (event.pointerType === "mouse" || !event.isPrimary) return;
    touchStart = { id: event.pointerId, x: event.clientX, y: event.clientY, swiped: false };
  });
  journeysEl.addEventListener("pointermove", event => {
    if (!touchStart || event.pointerId !== touchStart.id) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    if (!touchStart.swiped && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      touchStart.swiped = true;
    }
  });
  journeysEl.addEventListener("pointerup", event => {
    if (!touchStart || event.pointerId !== touchStart.id) return;
    const dx = event.clientX - touchStart.x;
    const dy = event.clientY - touchStart.y;
    if (touchStart.swiped) blockBookClickUntil = performance.now() + 320;
    touchStart = null;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.15) {
      const dir = dx < 0 ? 1 : -1;
      selectAlbum(active + dir, dir);
    }
  });
  journeysEl.addEventListener("pointercancel", () => { touchStart = null; });

  for (const link of journeysEl.querySelectorAll(".open-book")) {
    link.addEventListener("click", async event => {
      if (performance.now() < blockBookClickUntil) {
        event.preventDefault();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (link.classList.contains("opening")) return;
      const targetIndex = albums.findIndex(a => a.slug === link.dataset.slug);
      const resolvedIndex = targetIndex >= 0 ? targetIndex : active;
      const targetAlbum = albums[resolvedIndex];
      hydrateAlbum(resolvedIndex, false);
      if (reduced.matches || !document.startViewTransition) {
        navigate(link.href);
        return;
      }
      saveHistorySnapshot();
      const flipToken = ++navToken;
      cancelActiveTransition();
      const decodePromise = predecode(mediaSrc(targetAlbum.featurePage), "high");
      link.classList.add("opening");
      const flipLeadMs = isMobileMedia() ? 225 : 295;
      await Promise.all([sleep(flipLeadMs), Promise.race([decodePromise, sleep(flipLeadMs + 90)])]);
      if (flipToken !== navToken || signal.aborted) {
        link.classList.remove("opening");
        return;
      }
      navigate(link.href, { sourceBookLink: link, snapshotSaved: true });
    });
  }

  // Hero slideshow
  let current = 0;
  let paused = reduced.matches;
  let timer;
  let warmTimer;
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    clearTimeout(warmTimer);
  });

  function schedule() {
    clearTimeout(timer);
    if (signal.aborted || !$(".timer") || slides.length < 2) return;
    const running = !paused && !document.hidden && scrollY < innerHeight;
    $(".timer").setAttribute("aria-label", paused ? "继续轮换" : "暂停轮换");
    $(".timer").classList.toggle("paused", paused);
    $(".timer").innerHTML = running ? '<i class="running"></i>' : "<i></i>";
    if (running) timer = setTimeout(() => show(current + 1), 8000);
  }

  let pending;
  async function show(index) {
    if (signal.aborted || !slides.length) return;
    current = (index + slides.length) % slides.length;
    const { album, page, n } = slides[current];
    const src = mediaSrc(page);
    const firstSlide = !$(".slides img");
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    if (firstSlide) img.fetchPriority = "high";
    pending = img;
    img.src = src;
    if (!firstSlide) {
      await predecode(src);
      if (pending !== img || signal.aborted) return;
    } else {
      predecode(src, "high");
    }
    const previous = $(".slides img:last-child");
    $(".slides")?.append(img);
    if (previous) setTimeout(() => previous.remove(), 1700);
    $(".counter").textContent = pad(current + 1);
    $(".caption").innerHTML = `<em>${page.title}</em><i></i><span>${album.title}, 2026</span>`;
    $(".caption").href = album.path + "view/#" + n;
    schedule();
    clearTimeout(warmTimer);
    if (slides.length > 1) {
      warmTimer = setTimeout(() => {
        if (!signal.aborted) predecode(mediaSrc(slides[(current + 1) % slides.length].page), "low");
      }, 1200);
    }
  }

  $(".prev").onclick = () => show(current - 1);
  $(".next").onclick = () => show(current + 1);
  $(".timer").onclick = () => { paused = !paused; schedule(); };
  document.addEventListener("visibilitychange", schedule, { signal });

  const heroObserver = new IntersectionObserver(schedule);
  heroObserver.observe($(".hero"));
  const stageObserver = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) {
      hydrateAlbum(active, true);
      stageObserver.disconnect();
    }
  }, { threshold: 0.05 });
  stageObserver.observe(journeysEl);
  signal.addEventListener("abort", () => {
    heroObserver.disconnect();
    stageObserver.disconnect();
  });

  if (slides.length) show(0);
  observeNav(signal);

  const shouldShowStage = route.path === "/journeys/" || route.hash === "#journeys" || hashIndex >= 0 || Boolean(closingSlug);
  if (restoredState && typeof restoredState.scrollY === "number" && !closingSlug) {
    if (restoredState.scrollY > innerHeight * 0.2 || shouldShowStage) hydrateAlbum(active, true);
    window.scrollTo({ top: restoredState.scrollY, behavior: "instant" });
  } else if (shouldShowStage) {
    hydrateAlbum(active, true);
    journeysEl.scrollIntoView({ behavior: "instant" });
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  syncTabScroll(catalogButtons[active]);

  addEventListener("hashchange", () => {
    const idx = albums.findIndex(a => location.hash === "#" + a.slug);
    if (idx >= 0) {
      selectAlbum(idx);
      journeysEl.scrollIntoView({ behavior: reduced.matches ? "instant" : "smooth" });
    } else if (location.hash === "#journeys") {
      hydrateAlbum(active, true);
      journeysEl.scrollIntoView({ behavior: reduced.matches ? "instant" : "smooth" });
    }
  }, { signal });

  addEventListener("quiet:restore-stage", event => {
    const slug = event.detail?.activeSlug;
    const idx = slug ? albums.findIndex(a => a.slug === slug) : -1;
    if (idx >= 0) selectAlbum(idx, 0, false);
  }, { signal });
}

function albumPage(route, { signal, restoredState } = {}) {
  const { book, next } = route;
  document.title = book.title + " · " + book.subtitle;
  document.documentElement.style.setProperty("--accent", book.accent);
  currentStageSlug = book.slug;
  const { position } = saved(book);
  const resume = position > 0 && position <= book.count
    ? `<a class="resume" href="${book.path}view/#${position}">从第 ${position} 页继续</a>` : "";
  const fallbackNext = next || albums[0];
  const nextFeature = fallbackNext?.featurePage ? mediaSrc(fallbackNext.featurePage) : "";
  app.innerHTML = `<section class="album-hero" data-slug="${book.slug}">
    <img class="feature" src="${mediaSrc(book.featurePage)}" alt="${book.featurePage.title}" fetchpriority="high" decoding="async">
    <a class="back" href="/#${book.slug}">${arrow("left")} 旅程</a>
    <div class="description"><small>${volume(book)}</small>${info(book)}</div>
    <div class="start"><a href="${book.path}view/">开始观看 ${arrow()}</a>${resume}</div>
    ${scrollCue("#contents")}
  </section>
  <section id="contents"><div class="heading"><h1>Contents</h1><small>01 — ${pad(book.count)}</small></div>
    ${contents(book)}
  </section>
  <a class="next-journey" href="${next?.path || "/"}" style="background-image:url('${nextFeature}')">
    <small>${next ? "Next journey" : "Back home"}</small>
    <span>${next?.title || "Home"}</span> ${next?.zh || "首页"} ${arrow()}
  </a>${footer}`;

  function mark(tile) {
    document.querySelectorAll(".selected").forEach(el => el.classList.remove("selected"));
    tile?.classList.add("selected");
  }

  // Pre-warm cover, first spread, and resume target while user reads the album intro.
  const warmTimer = setTimeout(() => {
    if (signal.aborted) return;
    predecode(mediaSrc(book.pages[0]), "low");
    if (book.pages[1]) predecode(mediaSrc(book.pages[1]), "low");
    if (position > 0 && book.pages[position]) predecode(mediaSrc(book.pages[position]), "low");
  }, 140);
  let tileHoverTimer;
  signal.addEventListener("abort", () => {
    clearTimeout(warmTimer);
    clearTimeout(tileHoverTimer);
  });

  $("#contents").addEventListener("pointerover", event => {
    if (event.pointerType !== "mouse") return;
    const tile = event.target.closest(".tile");
    if (!tile) return;
    const match = tile.id?.match(/^spread-(\d+)$/);
    if (!match) return;
    const targetPage = book.pages[Number(match[1])];
    clearTimeout(tileHoverTimer);
    tileHoverTimer = setTimeout(() => {
      if (!signal.aborted && targetPage) predecode(mediaSrc(targetPage), "low");
    }, 85);
  });

  $("#contents").addEventListener("click", event => {
    const tile = event.target.closest(".tile");
    mark(tile);
    if (tile?.id) saveHistorySnapshot({ selectedTile: tile.id });
  });
  $(".back").addEventListener("click", () => mark(null));

  if (restoredState?.selectedTile) mark($("#" + restoredState.selectedTile));
  else if (/^#spread-\d+$/.test(route.hash)) mark($(route.hash));

  // Always prefer saved scrollY on history popstate, even when URL carries #contents or #spread-N.
  if (restoredState && typeof restoredState.scrollY === "number") {
    window.scrollTo({ top: restoredState.scrollY, behavior: "instant" });
  } else if (/^#spread-\d+$/.test(route.hash)) {
    $(route.hash)?.scrollIntoView({ block: "center", behavior: "instant" });
  } else if (route.hash === "#contents") {
    $("#contents")?.scrollIntoView({ behavior: "instant" });
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function about({ signal, restoredState } = {}) {
  document.title = "关于 · Photographs";
  document.documentElement.style.removeProperty("--accent");
  const aboutPage = findSpread(...ABOUT_SPREAD)?.page
    || albums.find(a => a.featurePage)?.featurePage
    || albums[0]?.pages?.[0];
  const aboutStyle = aboutPage ? ` style="background-image:url('${mediaSrc(aboutPage)}')"` : "";
  app.innerHTML = `${header}
    <section class="about-image"${aboutStyle}>
      <h1>从亮灯的街道，一路走到海边。</h1>
    </section>
    <section class="about">
      <div><small>About</small><h2>关于画册</h2>
        <p>两段旅程，两本画册。《After the Lights》沿着日本的铁路线，从城市走到海边。《Between facades》穿过新加坡的街巷，在海湾等天色暗下来。</p>
      </div>
      <div><small>Creative process</small><h2>AI 辅助创作声明</h2>
        <p>画册以旅行摄影作品为参考，使用 ImageGen 辅助创作。画面细节可能与原始照片有所不同。</p>
        <p lang="en">The designed pages use photographic references and ImageGen. Details may differ from their photographic references.</p>
      </div>
    </section>${footer}`;
  observeNav(signal);
  window.scrollTo({ top: restoredState?.scrollY ?? 0, behavior: "instant" });
}

function mountRoute(route, options = {}) {
  activeController?.abort();
  activeController = new AbortController();
  const { signal } = activeController;
  currentRoute = route;

  if (route.kind === "viewer") {
    document.documentElement.style.setProperty("--accent", route.book.accent);
    currentStageSlug = route.book.slug;
    viewer(route.book, route.next, { signal, navigate });
  } else if (route.kind === "album") {
    albumPage(route, { signal, restoredState: options.restoredState });
  } else if (route.kind === "about") {
    about({ signal, restoredState: options.restoredState });
  } else {
    home(route, { signal, restoredState: options.restoredState, closingSlug: options.closingSlug });
  }
}

function resolveTransitionPlan(fromRoute, toRoute, options = {}) {
  if (!fromRoute || reduced.matches || !document.startViewTransition) {
    return { mode: "none" };
  }
  // 1. Physical book flip-open -> Album Hero full bleed
  if (options.sourceBookLink && toRoute.kind === "album") {
    return {
      mode: "book-open",
      oldEl: options.sourceBookLink.querySelector(".interior"),
      findNewEl: () => $(".album-hero .feature"),
      prewarmUrl: mediaSrc(toRoute.book.featurePage),
    };
  }
  // 2. Album Hero -> Return to physical book on showcase stage
  if (fromRoute.kind === "album" && toRoute.kind === "home" && window.scrollY < innerHeight * 0.65) {
    const slug = fromRoute.book.slug;
    const returningToStage = toRoute.path === "/journeys/"
      || toRoute.hash === "#" + slug
      || toRoute.hash === "#journeys"
      || (options.restoredState && options.restoredState.scrollY >= innerHeight * 0.5);
    if (returningToStage) {
      return {
        mode: "book-close",
        closingSlug: slug,
        oldEl: $(".album-hero .feature"),
        findNewEl: () => $(`#${slug} .open-book .interior`),
        prewarmUrl: mediaSrc(fromRoute.book.featurePage),
      };
    }
  }
  // 3. Album Contents thumbnail -> Viewer spread
  if (fromRoute.kind === "album" && toRoute.kind === "viewer" && fromRoute.book === toRoute.book) {
    const n = /^#\d+$/.test(toRoute.hash) ? Number(toRoute.hash.slice(1)) : 0;
    const tileImg = n > 0 ? $(`#spread-${n} img`) : null;
    if (tileImg) {
      const rect = tileImg.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < innerHeight) {
        return {
          mode: "morph",
          oldEl: tileImg,
          findNewEl: () => $(".frame:last-child img:last-of-type"),
          prewarmUrl: mediaSrc(toRoute.book.pages[n]),
        };
      }
    }
    if (n === toRoute.book.feature && window.scrollY < innerHeight * 0.65) {
      return {
        mode: "morph",
        oldEl: $(".album-hero .feature"),
        findNewEl: () => $(".frame:last-child img:last-of-type"),
        prewarmUrl: mediaSrc(toRoute.book.featurePage),
      };
    }
  }
  // 4. Viewer spread -> Album Contents thumbnail (or Album Hero)
  if (fromRoute.kind === "viewer" && toRoute.kind === "album" && fromRoute.book === toRoute.book) {
    // A history entry's anchor can predate the user's last thumbnail selection.
    const n = Number(app.dataset.viewerPage) || 0;
    if (n > 0 && n <= toRoute.book.count) {
      const hasSavedTopHero = options.restoredState && options.restoredState.scrollY < innerHeight * 0.5;
      if (hasSavedTopHero && n === toRoute.book.feature) {
        return {
          mode: "morph",
          oldEl: $(".frame:last-child img:last-of-type"),
          findNewEl: () => $(".album-hero .feature"),
        };
      }
      return {
        mode: "morph",
        oldEl: $(".frame:last-child img:last-of-type"),
        findNewEl: () => {
          const img = $(`#spread-${n} img`);
          if (!img) return null;
          const rect = img.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < innerHeight ? img : null;
        },
      };
    }
  }
  // 5. Hero caption -> Viewer spread
  if (fromRoute.kind === "home" && toRoute.kind === "viewer" && options.fromCaption) {
    const n = /^#\d+$/.test(toRoute.hash) ? Number(toRoute.hash.slice(1)) : 0;
    return {
      mode: "morph",
      oldEl: $(".slides img:last-child"),
      findNewEl: () => $(".frame:last-child img:last-of-type"),
      prewarmUrl: mediaSrc(toRoute.book.pages[n]),
    };
  }
  return { mode: "fade" };
}

function routeFocusAfterNavigation() {
  if (document.activeElement && document.activeElement !== document.body && app.contains(document.activeElement)) return;
  const heading = app.querySelector("h1, h2, .stage");
  if (heading) {
    if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
}

export async function navigate(targetHref, options = {}) {
  const nextRoute = parseRoute(targetHref);
  if (!nextRoute) {
    location.assign(targetHref);
    return;
  }

  // Even a hash-only Back must invalidate navigation waiting for image decoding.
  const token = ++navToken;
  clearTimeout(scrollSaveTimer);
  const wasTransitioning = Boolean(activeVT) || Boolean(document.querySelector(".open-book.opening"));

  // Same-route hash/scroll update when no cross-route transition is mid-flight
  if (!wasTransitioning && currentRoute && nextRoute.path === currentRoute.path) {
    if (!options.popstate) {
      if (!options.snapshotSaved) saveHistorySnapshot();
      if (nextRoute.url.href !== location.href) {
        history.pushState(
          { scrollY: window.scrollY, activeSlug: currentStageSlug },
          "",
          nextRoute.url.pathname + nextRoute.url.hash,
        );
      }
    }
    currentRoute = nextRoute;
    if (nextRoute.kind === "viewer") {
      dispatchEvent(new HashChangeEvent("hashchange"));
    } else if (options.popstate && options.restoredState && typeof options.restoredState.scrollY === "number") {
      if (nextRoute.kind === "home" && options.restoredState.activeSlug) {
        dispatchEvent(new CustomEvent("quiet:restore-stage", { detail: options.restoredState }));
      }
      window.scrollTo({ top: options.restoredState.scrollY, behavior: "instant" });
    } else if (nextRoute.hash) {
      const idx = nextRoute.kind === "home" ? albums.findIndex(a => "#" + a.slug === nextRoute.hash) : -1;
      if (idx >= 0) dispatchEvent(new HashChangeEvent("hashchange"));
      else $(nextRoute.hash)?.scrollIntoView({ behavior: reduced.matches ? "instant" : "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: reduced.matches ? "instant" : "smooth" });
    }
    if (!options.popstate) scrollSaveTimer = setTimeout(saveHistorySnapshot, 0);
    return;
  }

  if (!options.popstate && !options.snapshotSaved) saveHistorySnapshot();

  // Interrupting an in-flight transition via history Back/Forward must sync DOM & URL immediately.
  if (options.popstate && wasTransitioning) {
    cancelActiveTransition();
    mountRoute(nextRoute, { restoredState: options.restoredState });
    routeFocusAfterNavigation();
    return;
  }

  cancelActiveTransition(options.sourceBookLink);
  const plan = resolveTransitionPlan(currentRoute, nextRoute, options);

  if (!options.popstate && plan.prewarmUrl && !isDecoded(plan.prewarmUrl)) {
    await Promise.race([predecode(plan.prewarmUrl, "high"), sleep(160)]);
    if (token !== navToken) return;
  }

  const commitDOM = () => {
    if (token !== navToken) return false;
    clearTimeout(scrollSaveTimer);
    if (!options.popstate) {
      history.pushState(
        { scrollY: 0, activeSlug: plan.closingSlug || currentStageSlug },
        "",
        nextRoute.url.pathname + nextRoute.url.hash,
      );
    }
    mountRoute(nextRoute, { restoredState: options.restoredState, closingSlug: plan.closingSlug });
    if (!options.popstate) saveHistorySnapshot();
    return true;
  };

  if (plan.mode === "none") {
    commitDOM();
    routeFocusAfterNavigation();
    return;
  }

  document.documentElement.dataset.vt = plan.mode;
  if (plan.oldEl) plan.oldEl.style.viewTransitionName = "art";

  let newEl = null;
  const vt = document.startViewTransition(() => {
    if (plan.oldEl) plan.oldEl.style.viewTransitionName = "";
    if (!commitDOM()) return;
    newEl = plan.findNewEl?.() || null;
    if (plan.oldEl && newEl) newEl.style.viewTransitionName = "art";
  });
  activeVT = vt;

  vt.finished.finally(() => {
    if (newEl) newEl.style.viewTransitionName = "";
    if (activeVT === vt) activeVT = null;
    if (token !== navToken) return;
    clearTransitionNames();
    delete document.documentElement.dataset.vt;
    if (plan.closingSlug) {
      const closingBook = $(`#${plan.closingSlug} .open-book.closing`);
      if (closingBook) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => closingBook.classList.remove("closing"));
        });
      }
    }
    routeFocusAfterNavigation();
  });
}

document.addEventListener("click", event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest("a[href]");
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
  const targetRoute = parseRoute(link.href);
  if (!targetRoute) return;
  event.preventDefault();
  navigate(link.href, { fromCaption: link.classList.contains("caption") });
});

addEventListener("popstate", event => {
  const nextRoute = parseRoute(location.href);
  if (!nextRoute) return;
  navigate(location.href, { popstate: true, restoredState: event.state || null });
});

addEventListener("scroll", () => {
  clearTimeout(scrollSaveTimer);
  scrollSaveTimer = setTimeout(() => saveHistorySnapshot(), 150);
}, { passive: true });

mountRoute(currentRoute);
saveHistorySnapshot();
