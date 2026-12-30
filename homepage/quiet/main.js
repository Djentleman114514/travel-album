import { albums, heroSlides } from "./catalog.js";
import {
  $, app, arrow, compactMedia, constrainedNetwork, contents, isDecoded, isMobileMedia,
  mediaSrc, mediumMedia, pad, predecode, reduced, saved, spring, volume,
} from "./shared.js";

const VIEWER_CSS_HREF = "/quiet/viewer.css";
let viewerFn = null;
let viewerLoadPromise = null;

function ensureViewerStyles() {
  if (!document.head || document.querySelector('link[href*="/quiet/viewer.css"]')) {
    return Promise.resolve();
  }
  return new Promise(resolve => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = VIEWER_CSS_HREF;
    const done = () => {
      clearTimeout(fallback);
      resolve();
    };
    const fallback = setTimeout(done, 1500);
    link.onload = done;
    link.onerror = done;
    document.head.append(link);
  });
}

function ensureViewer() {
  if (viewerFn) return Promise.resolve(viewerFn);
  if (!viewerLoadPromise) {
    viewerLoadPromise = Promise.all([
      import("./viewer.js"),
      ensureViewerStyles(),
    ]).then(([mod]) => {
      viewerFn = mod.viewer;
      return viewerFn;
    }).catch(err => {
      viewerLoadPromise = null;
      throw err;
    });
  }
  return viewerLoadPromise;
}

export const HERO_INTERVAL_MS = 5500;

function shuffleSlides(slides, previousId) {
  const order = [...slides];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (order.length > 1 && order[0].id === previousId) {
    const j = 1 + Math.floor(Math.random() * (order.length - 1));
    [order[0], order[j]] = [order[j], order[0]];
  }
  return order;
}

function readStorage(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

function writeStorage(key, value) {
  try { sessionStorage.setItem(key, value); } catch {}
}

function pickNextSlide(slides, storageKey) {
  if (!slides.length) return null;
  const previousId = storageKey ? readStorage(storageKey) : null;
  return shuffleSlides(slides, previousId)[0];
}

function startHeroSlideshow({
  container,
  target,
  slides,
  storageKey,
  signal,
  initialVisible = true,
  initialSlide = null,
  decorateImage = null,
  onShow = null,
}) {
  if (!slides.length || !container) return;
  const preloaded = !initialSlide && window.__QUIET_HERO__
    && window.__QUIET_HERO__.key === (storageKey || "")
    ? window.__QUIET_HERO__
    : null;
  if (preloaded) delete window.__QUIET_HERO__;
  const seedSlide = initialSlide
    || (preloaded && slides.find(slide => (slide.id ? slide.id === preloaded.id : mediaSrc(slide) === preloaded.src)))
    || null;
  const previousId = storageKey ? readStorage(storageKey) : null;
  let upcoming = shuffleSlides(slides, previousId);
  if (seedSlide) {
    const matched = slides.find(slide => slide.id === seedSlide.id) || seedSlide;
    upcoming = slides.length > 1
      ? [matched, ...shuffleSlides(slides.filter(slide => slide !== matched && slide.id !== matched.id), matched.id)]
      : [matched];
  }

  let visible = initialVisible;
  let current;
  let pending = false;
  let timer;
  let warmTimer;
  const retireTimers = new Set();
  signal.addEventListener("abort", () => {
    clearTimeout(timer);
    clearTimeout(warmTimer);
    for (const id of retireTimers) clearTimeout(id);
    retireTimers.clear();
  });

  const inView = () => visible && !document.hidden && !signal.aborted && container.isConnected;
  const canRotate = () => inView() && !reduced.matches && slides.length > 1;

  function schedule() {
    clearTimeout(timer);
    clearTimeout(warmTimer);
    if (!inView() || pending) return;
    if (!current) return show();
    if (!canRotate() || !current.complete) return;
    timer = setTimeout(show, HERO_INTERVAL_MS);
    warmTimer = setTimeout(() => {
      if (canRotate() && !constrainedNetwork()) predecode(mediaSrc(upcoming[0]), "low");
    }, 1200);
  }

  async function show() {
    const firstSlide = !current;
    if (!inView() || (!firstSlide && !canRotate())) return;
    const slide = upcoming[0];
    const src = mediaSrc(slide);
    if (!firstSlide) {
      pending = true;
      const entry = await predecode(src);
      pending = false;
      // A suspended rotation must resume with the same photo still queued.
      if (!canRotate()) return;
      if (!entry) {
        upcoming.push(upcoming.shift());
        schedule();
        return;
      }
    }
    upcoming.shift();
    if (!upcoming.length) upcoming = shuffleSlides(slides, slide.id);
    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    if (firstSlide) img.fetchPriority = "high";
    img.onload = img.onerror = schedule;
    if (decorateImage) decorateImage(img, slide, firstSlide);
    current = img;
    img.src = src;
    const previous = [...container.querySelectorAll("img")];
    container.append(img);
    if (storageKey && slide.id) writeStorage(storageKey, slide.id);
    if (onShow) onShow(slide, img);
    if (previous.length) {
      const retireId = setTimeout(() => {
        retireTimers.delete(retireId);
        previous.forEach(el => el.remove());
      }, 1700);
      retireTimers.add(retireId);
    }
  }

  document.addEventListener("visibilitychange", schedule, { signal });
  reduced.addEventListener("change", schedule, { signal });

  const observer = new IntersectionObserver(entries => {
    visible = entries.at(-1).intersectionRatio > 0;
    schedule();
  }, { threshold: 0.001 });
  if (target) observer.observe(target);
  signal.addEventListener("abort", () => observer.disconnect());

  schedule();
}

const albumHeroKey = slug => `last-hero-photo-${slug}`;

albums.forEach((book, i) => {
  book.number = i + 1;
  book.featurePage = book.pages[book.feature];
  const matched = Array.isArray(book.heroSlides) && book.heroSlides.length
    ? book.heroSlides
    : heroSlides.filter(slide => slide.album === book.slug);
  book.introSlides = matched.length ? matched : [book.featurePage];
  book.introImage = book.introSlides.find(slide => slide.id === book.introPhoto)
    ?? book.introSlides[0]
    ?? book.featurePage;
  book.activeIntroSlide = book.introImage;
});

// Stable slug + spread-ID reference so reordering albums never breaks the about backdrop.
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
const latestYear = Math.max(2026, ...albums.map(album => Number.parseInt(album.year, 10) || 2026));
const footer = `<footer>${nav}<small>© ${latestYear}</small></footer>`;
const albumYear = album => album.year ?? 2026;
const catalogLabel = album => `${album.zh}·${albumYear(album)}`;
const countZh = n => ["零", "一", "两", "三", "四", "五", "六", "七", "八", "九", "十"][n] || String(n);
const setAlbumTheme = album => {
  if (album?.accent) document.documentElement.style.setProperty("--accent", album.accent);
  else document.documentElement.style.removeProperty("--accent");
  if (album?.surface) document.documentElement.style.setProperty("--bg", album.surface);
  else document.documentElement.style.removeProperty("--bg");
};
const info = album => `<h2>${album.title}</h2>
  <i class="rule"></i>
  <div class="subtitle">${album.zh} <b>·</b> <em>${album.subtitle}</em></div>${album.intro ? `\n  <p>${album.intro}</p>` : ""}`;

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
    return { kind: isViewer ? "viewer" : "album", book, path, hash: url.hash, url };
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
let closeSettleCleanup = null;

const BOOK_TRANSITION_CLASSES = [
  "opening", "opening-ready",
  "closing", "closing-fold", "is-closing",
  "closing-back", "closing-back-turn", "is-turning-back",
  "closing-front", "is-settling",
];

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

function resetBookVisualState(bookEl, restoreDefaultSpread = false) {
  if (!bookEl) return;
  bookEl.classList.remove(...BOOK_TRANSITION_CLASSES);
  bookEl.querySelector(".back-cover")?.remove();
  if (restoreDefaultSpread && bookEl.querySelector(".interior")?.getAttribute("src")) {
    const album = albums.find(item => item.slug === bookEl.dataset.slug);
    if (album) {
      const defaultSrc = mediaSrc(album.activeIntroSlide || album.introImage);
      const interior = bookEl.querySelector(".interior");
      const leafSpread = bookEl.querySelector(".leaf-spread");
      if (interior && defaultSrc && interior.getAttribute("src") !== defaultSrc) interior.src = defaultSrc;
      if (leafSpread && defaultSrc && leafSpread.getAttribute("src") !== defaultSrc) leafSpread.src = defaultSrc;
    }
  }
}

function clearCloseSettle(restoreDefaultSpread = true) {
  if (closeSettleCleanup) {
    const cleanup = closeSettleCleanup;
    closeSettleCleanup = null;
    cleanup(restoreDefaultSpread);
  }
}

function cancelActiveTransition(openingBook = null) {
  clearCloseSettle(true);
  if (activeVT) {
    const vt = activeVT;
    activeVT = null;
    try { vt.skipTransition(); } catch {}
  }
  clearTransitionNames();
  delete document.documentElement.dataset.vt;
  for (const el of document.querySelectorAll(".open-book")) {
    // Keep the current book unfolded until the browser captures its interior.
    if (el !== openingBook) resetBookVisualState(el, true);
  }
}

function observeNav(signal) {
  const update = () => $(".topbar")?.classList.toggle("solid", scrollY > innerHeight * 0.72);
  update();
  addEventListener("scroll", update, { passive: true, signal });
}

let titlePlayed = false;
function signature() {
  const title = "Fragments 拾零";
  const [latin, chinese] = title.split(" ");
  let delay = 0;
  const letters = text => Array.from(text, char =>
    `<span aria-hidden="true" style="animation-delay:${55 * delay++}ms">${char === " " ? "&nbsp;" : char}</span>`).join("");
  const enter = !titlePlayed && !reduced.matches;
  titlePlayed = true;
  return `<h1 class="signature${enter ? " enter" : ""}" aria-label="${title}">
    <b>${letters(latin)}</b>${letters(" ")}<strong>${letters(chinese)}</strong>
  </h1>`;
}

function home(route, { signal, restoredState, closingSlug, closingMedia } = {}) {
  document.title = "Fragments · 拾零";
  setAlbumTheme(null);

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

  const slides = Array.isArray(heroSlides) && heroSlides.length
    ? heroSlides
    : albums.filter(a => a.featurePage).map(album => album.featurePage);

  const closingClassFor = slug => {
    if (closingSlug !== slug || !closingMedia) return "";
    if (closingMedia.kind === "back-cover") return " closing-back";
    if (closingMedia.kind === "front-cover") return " closing-front";
    return " closing";
  };

  app.innerHTML = `${header}<section class="hero">
    <div class="slides"></div>
    ${signature()}
    ${scrollCue(journeysHref)}
  </section>
  <section id="journeys" class="journeys-stage" style="--accent:${initialAlbum.accent}" aria-label="旅程画册">
    <div class="stage-bgs" aria-hidden="true">
      ${albums.map((album, i) => `<div class="stage-bg${i === active ? " active" : ""}" data-index="${i}" data-bg="${album.featurePage.thumb}"></div>`).join("")}
    </div>
    <div class="stage-directory">
      <small class="stage-eyebrow">Journeys &nbsp; · &nbsp; 01 — ${pad(albums.length)}</small>
      <div class="catalog-list" role="tablist" aria-label="选择旅程">
        <i class="tab-line" aria-hidden="true"></i>
        ${albums.map((album, i) => `<button type="button" role="tab" class="catalog-item${i === active ? " active" : ""}" data-index="${i}" data-slug="${album.slug}" aria-selected="${i === active}" aria-controls="${album.slug}">
          <span class="index-num">${pad(album.number)}</span>
          <span class="index-title">${album.title}</span>
        </button>`).join("")}
      </div>
      <div class="stage-detail" aria-live="polite">
        <i class="rule"></i>
        <div class="detail-meta">${catalogLabel(initialAlbum)}</div>
      </div>
    </div>
    <div class="stage-showcase">
      ${albums.map((album, i) => `<div class="stage-book${i === active ? " active" : ""}" id="${album.slug}" data-index="${i}"${i === active ? "" : " inert"}>
        <a class="open-book${closingClassFor(album.slug)}" href="${album.path}" data-slug="${album.slug}" aria-label="翻开${album.zh}相册">
          <div class="binding">
            <img class="interior" data-role="interior" alt="" decoding="async" fetchpriority="low">
            <div class="leaf" aria-hidden="true">
              <img class="cover" data-role="cover" alt="${album.subtitle}" decoding="async">
              <div class="leaf-inner"><img class="leaf-spread" data-role="leaf-spread" alt="" decoding="async" fetchpriority="low"></div>
            </div>${closingSlug === album.slug && closingMedia?.kind === "back-cover" && closingMedia.src ? `\n            <img class="back-cover" data-role="back-cover" src="${closingMedia.src}" alt="" decoding="async">` : ""}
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

  const heading = $(".signature.enter");
  if (heading && document.fonts) {
    reduced.addEventListener("change", () => heading.classList.remove("enter"), { once: true, signal });
    const start = () => heading.classList.remove("waiting");
    heading.classList.add("waiting");
    document.fonts.load('italic 400 1em "Instrument Serif"').then(start, start);
  }

  const journeysEl = $("#journeys");
  const catalogList = $(".catalog-list");
  const catalogButtons = [...journeysEl.querySelectorAll(".catalog-item")];
  const stageBgs = [...journeysEl.querySelectorAll(".stage-bg")];
  const stageBooks = [...journeysEl.querySelectorAll(".stage-book")];
  const stageDots = [...journeysEl.querySelectorAll(".stage-dots i")];
  const stageDetail = $(".stage-detail");
  const line = $(".tab-line");
  const moveX = spring(170, 22, x => line.style.setProperty("--x", x + "px"), signal);
  const moveY = spring(170, 22, y => line.style.setProperty("--y", y + "px"), signal);
  function alignLine(snap) {
    const button = catalogButtons[active];
    const num = button.querySelector(".index-num");
    moveX(button.offsetLeft + num.offsetLeft, snap);
    moveY(button.offsetTop + num.offsetTop + num.offsetHeight, snap);
  }
  alignLine(true);
  const sizes = new ResizeObserver(() => alignLine());
  for (const el of [catalogList, ...catalogButtons]) sizes.observe(el);
  signal.addEventListener("abort", () => sizes.disconnect());

  for (const album of albums) {
    if (closingSlug !== album.slug || closingMedia?.temporarySpread) {
      album.activeIntroSlide = pickNextSlide(album.introSlides, albumHeroKey(album.slug)) || album.introImage;
    }
  }

  function warmAlbum(album) {
    if (!album) return;
    predecode(mediaSrc(album.activeIntroSlide || album.introImage), "low");
    predecode(mediaSrc(album.pages[0]), "low");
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
      const leafSpread = bookWrap.querySelector(".leaf-spread");
      const cover = bookWrap.querySelector(".cover");
      const bookEl = bookWrap.querySelector(".open-book");
      const useClosingSpread = closingSlug === album.slug
        && closingMedia?.kind === "spread"
        && closingMedia.src
        && bookEl
        && (bookEl.classList.contains("closing") || bookEl.classList.contains("closing-fold") || bookEl.classList.contains("is-closing"));
      const interiorSrc = useClosingSpread
        ? closingMedia.src
        : mediaSrc(album.activeIntroSlide || album.introImage);
      const coverSrc = mediaSrc(album.pages[0]);
      if (interior && interior.getAttribute("src") !== interiorSrc) interior.src = interiorSrc;
      if (leafSpread && leafSpread.getAttribute("src") !== interiorSrc) leafSpread.src = interiorSrc;
      if (cover && cover.getAttribute("src") !== coverSrc) cover.src = coverSrc;
      bookWrap.dataset.hydrated = "1";
    }
    if (decode) warmAlbum(album);
  }

  const refreshHydrated = () => {
    for (const [i, bookWrap] of stageBooks.entries()) {
      if (bookWrap.dataset.hydrated === "1") hydrateAlbum(i, i === active);
    }
  };
  compactMedia.addEventListener("change", refreshHydrated, { signal });
  mediumMedia.addEventListener("change", refreshHydrated, { signal });

  function syncTabScroll(button) {
    if (!button || catalogList.scrollWidth <= catalogList.clientWidth) return;
    const left = button.offsetLeft - (catalogList.clientWidth - button.offsetWidth) / 2;
    catalogList.scrollTo({ left, behavior: reduced.matches ? "instant" : "smooth" });
  }

  function selectAlbum(nextIndex, direction = 0, persistHistory = true) {
    if (nextIndex < 0 || nextIndex >= albums.length || nextIndex === active) return;
    clearCloseSettle(true);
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
    alignLine();
    syncTabScroll(catalogButtons[active]);

    stageDots[prevIndex]?.classList.remove("active");
    stageDots[active]?.classList.add("active");
    $(".ordinal-current").textContent = pad(album.number);

    $(".detail-meta").textContent = catalogLabel(album);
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
      const openingSlide = targetAlbum.activeIntroSlide || targetAlbum.introImage;
      const openingSrc = mediaSrc(openingSlide);
      const interiorImg = link.querySelector(".interior");
      const leafSpreadImg = link.querySelector(".leaf-spread");
      if (interiorImg && interiorImg.getAttribute("src") !== openingSrc) interiorImg.src = openingSrc;
      if (leafSpreadImg && leafSpreadImg.getAttribute("src") !== openingSrc) leafSpreadImg.src = openingSrc;
      const decodePromise = predecode(openingSrc, "high");
      link.classList.add("opening");
      const flipLeadMs = isMobileMedia() ? 225 : 295;
      await Promise.all([sleep(flipLeadMs), Promise.race([decodePromise, sleep(flipLeadMs + 90)])]);
      if (flipToken !== navToken || signal.aborted) {
        link.classList.remove("opening", "opening-ready");
        return;
      }
      link.classList.add("opening-ready");
      navigate(link.href, { sourceBookLink: link, snapshotSaved: true, initialSlide: openingSlide });
    });
  }

  // Hero automatic slideshow
  const slidesEl = $(".slides");
  const shouldShowStage = route.path === "/journeys/" || route.hash === "#journeys" || hashIndex >= 0 || Boolean(closingSlug);
  startHeroSlideshow({
    container: slidesEl,
    target: $(".hero"),
    slides,
    storageKey: "last-hero-photo",
    signal,
    initialVisible: restoredState && !closingSlug
      ? restoredState.scrollY < innerHeight
      : !shouldShowStage,
  });

  const stageObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && !stageBooks[active].dataset.hydrated) hydrateAlbum(active, true);
      // Only prepare an entrance from the hero, never on a direct visit or book close.
      if (entry.intersectionRatio < .01 && entry.boundingClientRect.top > 0) {
        journeysEl.classList.add("awaiting-entry");
      } else if (entry.intersectionRatio >= .18) {
        journeysEl.classList.remove("awaiting-entry");
      }
    }
  }, { threshold: [.01, .18] });
  stageObserver.observe(journeysEl);
  signal.addEventListener("abort", () => stageObserver.disconnect());

  if (restoredState && typeof restoredState.scrollY === "number" && !closingSlug) {
    if (restoredState.scrollY > innerHeight * 0.2 || shouldShowStage) hydrateAlbum(active, true);
    window.scrollTo({ top: restoredState.scrollY, behavior: "instant" });
  } else if (shouldShowStage) {
    hydrateAlbum(active, true);
    journeysEl.scrollIntoView({ behavior: "instant" });
  } else {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  observeNav(signal);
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

function albumPage(route, { signal, restoredState, initialSlide } = {}) {
  const { book } = route;
  document.title = book.title + " · " + book.subtitle;
  setAlbumTheme(book);
  currentStageSlug = book.slug;
  const { position } = saved(book);
  const resume = position > 0 && position <= book.count
    ? `<a class="resume" href="${book.path}view/#${position}">从第 ${position} 页继续</a>` : "";
  const backBackdrop = book.featurePage ? mediaSrc(book.featurePage) : "";
  app.innerHTML = `<section class="album-hero" data-slug="${book.slug}">
    <div class="slides"></div>
    <a class="back" href="/#${book.slug}">${arrow("left")} 旅程</a>
    <div class="description"><small>${volume(book)}</small>${info(book)}</div>
    <div class="start"><a href="${book.path}view/">开始观看 ${arrow()}</a>${resume}</div>
    ${scrollCue("#contents")}
  </section>
  <section id="contents"><div class="heading"><h1>Contents</h1><small>01 — ${pad(book.count)}</small></div>
    ${contents(book)}
  </section>
  <a class="next-journey" href="${journeysHref}">${backBackdrop ? `\n    <img class="next-journey-bg" src="${backBackdrop}" alt="" loading="lazy" decoding="async">` : ""}
    <small>All journeys</small>
    <span>Journeys</span> 旅程 ${arrow()}
  </a>${footer}`;

  function mark(tile) {
    document.querySelectorAll(".selected").forEach(el => el.classList.remove("selected"));
    tile?.classList.add("selected");
  }

  // Limit the native lazy-loading window, which can include several offscreen rows.
  const thumbs = new IntersectionObserver(entries => {
    if (signal.aborted) return;
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.src = target.dataset.src;
      thumbs.unobserve(target);
    }
  }, { rootMargin: "240px 0px" });
  for (const img of app.querySelectorAll("#contents img[data-src]")) thumbs.observe(img);
  signal.addEventListener("abort", () => thumbs.disconnect());

  // Only warm the reader and the page the visitor is about to open.
  let warmTimer;
  const cancelWarm = () => clearTimeout(warmTimer);
  function warmTarget(event) {
    if (event.type.startsWith("pointer") && event.pointerType !== "mouse") return;
    const link = event.target.closest(".start a, .tile");
    if (!link || constrainedNetwork()) return;
    // Fragment navigation itself focuses the target thumbnail in Chrome.
    if (event.type === "focusin" && link.id && location.hash === "#" + link.id) return;
    const page = book.pages[Number(new URL(link.href).hash.slice(1))];
    cancelWarm();
    warmTimer = setTimeout(() => {
      if (signal.aborted || document.hidden || constrainedNetwork()) return;
      ensureViewer().catch(() => {});
      predecode(mediaSrc(page), "low");
    }, event.type === "pointerover" ? 100 : 0);
  }
  for (const type of ["pointerover", "focusin", "pointerdown"]) {
    app.addEventListener(type, warmTarget, { signal });
  }
  for (const type of ["pointerout", "focusout", "pointercancel"]) {
    app.addEventListener(type, cancelWarm, { signal });
  }
  signal.addEventListener("abort", cancelWarm);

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

  startHeroSlideshow({
    container: $(".album-hero .slides"),
    target: $(".album-hero"),
    slides: book.introSlides,
    storageKey: book.introSlides.length > 1 ? albumHeroKey(book.slug) : null,
    signal,
    initialVisible: window.scrollY < innerHeight && (Boolean(restoredState) || !/^#(contents|spread-\d+)$/.test(route.hash)),
    initialSlide,
    decorateImage(img, slide, firstSlide) {
      img.className = firstSlide ? "feature initial" : "feature";
      if (slide.id) img.dataset.slide = slide.id;
      if (book.featurePosition) img.style.objectPosition = book.featurePosition;
      if (firstSlide) img.alt = book.featurePage.title;
    },
    onShow(slide) {
      book.activeIntroSlide = slide;
    },
  });
}

function about({ signal, restoredState } = {}) {
  document.title = "关于 · Fragments";
  setAlbumTheme(null);
  const aboutPage = findSpread(...ABOUT_SPREAD)?.page
    || albums.find(a => a.featurePage)?.featurePage
    || albums[0]?.pages?.[0];
  const aboutStyle = aboutPage ? ` style="background-image:url('${mediaSrc(aboutPage)}')"` : "";
  const summary = `${countZh(albums.length)}段旅程，${countZh(albums.length)}本画册。`
    + albums.map(a => a.intro ? `${a.zh}《${a.subtitle}》，${a.intro}` : `${a.zh}《${a.subtitle}》。`).join("");
  app.innerHTML = `${header}
    <section class="about-image"${aboutStyle}>
      <h1>从亮灯的街道，一路走到海边。</h1>
    </section>
    <section class="about">
      <div><small>About</small><h2>关于画册</h2>
        <p>${summary}</p>
      </div>
    </section>${footer}`;
  observeNav(signal);
  window.scrollTo({ top: restoredState?.scrollY ?? 0, behavior: "instant" });
}

function mountRoute(route, options = {}) {
  clearCloseSettle(false);
  activeController?.abort();
  activeController = new AbortController();
  const { signal } = activeController;
  currentRoute = route;

  if (route.kind === "viewer") {
    setAlbumTheme(route.book);
    currentStageSlug = route.book.slug;
    viewerFn(route.book, { signal, navigate });
  } else if (route.kind === "album") {
    albumPage(route, { signal, restoredState: options.restoredState, initialSlide: options.initialSlide });
  } else if (route.kind === "about") {
    about({ signal, restoredState: options.restoredState });
  } else {
    home(route, {
      signal,
      restoredState: options.restoredState,
      closingSlug: options.closingSlug,
      closingMedia: options.closingMedia,
    });
  }
}

function isReturningToStage(toRoute, slug, options) {
  return toRoute.path === "/journeys/"
    || toRoute.hash === "#" + slug
    || toRoute.hash === "#journeys"
    || Boolean(options.restoredState && options.restoredState.scrollY >= innerHeight * 0.5);
}

function resolveViewerClosingMedia(book) {
  const n = Math.max(0, Math.min(book.pages.length - 1, Number(app.dataset.viewerPage) || 0));
  const currentPage = book.pages[n];
  if (!currentPage) return { kind: "spread", src: mediaSrc(book.activeIntroSlide || book.introImage) };
  if (currentPage.id) {
    return { kind: "spread", src: mediaSrc(currentPage), temporarySpread: true };
  }
  if (n > book.count) {
    return { kind: "back-cover", src: mediaSrc(currentPage) };
  }
  return { kind: "front-cover", src: mediaSrc(book.pages[0]) };
}

function resolveTransitionPlan(fromRoute, toRoute, options = {}) {
  // Always keep the finished album selected when returning to the journeys stage,
  // even under reduced motion or without View Transitions support.
  let stageClosingSlug = null;
  let stageClosingMedia = null;
  if (fromRoute && toRoute.kind === "home") {
    const slug = fromRoute.book?.slug;
    if (slug && isReturningToStage(toRoute, slug, options)) {
      if (fromRoute.kind === "viewer") {
        stageClosingSlug = slug;
        stageClosingMedia = resolveViewerClosingMedia(fromRoute.book);
      } else if (fromRoute.kind === "album" && window.scrollY < innerHeight * 0.65) {
        stageClosingSlug = slug;
        stageClosingMedia = { kind: "spread", src: mediaSrc(fromRoute.book.activeIntroSlide || fromRoute.book.introImage) };
      }
    }
  }

  if (!fromRoute || reduced.matches || !document.startViewTransition) {
    return {
      mode: "none",
      closingSlug: stageClosingSlug,
      closingMedia: reduced.matches ? null : stageClosingMedia,
    };
  }
  // 1. Physical book flip-open -> Album Hero full bleed
  if (options.sourceBookLink && toRoute.kind === "album") {
    const openingSlide = options.initialSlide || toRoute.book.activeIntroSlide || toRoute.book.introImage;
    return {
      mode: "book-open",
      oldEl: options.sourceBookLink.querySelector(".interior"),
      findNewEl: () => $(".album-hero .feature:last-of-type") || $(".album-hero .feature"),
      prewarmUrl: mediaSrc(openingSlide),
    };
  }
  // 2. Album Hero or Viewer -> Return to physical book on showcase stage
  if (stageClosingSlug && stageClosingMedia) {
    const slug = stageClosingSlug;
    if (fromRoute.kind === "viewer") {
      const oldEl = $(".frame:last-child img:last-of-type");
      const targetSelector = stageClosingMedia.kind === "back-cover"
        ? `#${slug} .open-book .back-cover`
        : stageClosingMedia.kind === "front-cover"
          ? `#${slug} .open-book .cover`
          : `#${slug} .open-book .interior`;
      return {
        mode: "book-close",
        closingSlug: slug,
        closingMedia: stageClosingMedia,
        oldEl,
        findNewEl: () => $(targetSelector),
        prewarmUrl: mediaSrc(fromRoute.book.pages[0]),
      };
    }
    return {
      mode: "book-close",
      closingSlug: slug,
      closingMedia: stageClosingMedia,
      oldEl: $(".album-hero .feature:last-of-type") || $(".album-hero .feature"),
      findNewEl: () => $(`#${slug} .open-book .interior`),
      prewarmUrl: stageClosingMedia.src,
    };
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
        oldEl: $(".album-hero .feature:last-of-type") || $(".album-hero .feature"),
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
          findNewEl: () => $(".album-hero .feature:last-of-type") || $(".album-hero .feature"),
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
  return { mode: "fade" };
}

function playBookCloseAnimation(slug, closingMedia, token) {
  if (!slug || !closingMedia || reduced.matches) return;
  const closingBook = $(`#${slug} .open-book`);
  if (!closingBook || !closingBook.isConnected) return;

  const isSpread = closingMedia.kind === "spread";
  const isBack = closingMedia.kind === "back-cover";
  const isFront = closingMedia.kind === "front-cover";
  const prepareClass = isBack ? "closing-back-turn" : isFront ? "closing-front" : "closing-fold";
  const activeClass = isBack ? "is-turning-back" : isFront ? "is-settling" : "is-closing";
  const settleMs = isBack
    ? (isMobileMedia() ? 620 : 740)
    : isFront
      ? 540
      : (isMobileMedia() ? 600 : 720);

  // Swap from the flat View-Transition snapshot state to the identical 3D starting pose.
  closingBook.classList.remove("closing", "closing-back");
  closingBook.classList.add(prepareClass);
  void closingBook.offsetWidth;

  let raf1 = 0;
  let settleTimer = 0;
  let finished = false;
  const watchTarget = closingBook.querySelector(".binding");

  const cleanup = (restoreSpread = true) => {
    if (raf1 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf1);
    raf1 = 0;
    if (finished) return;
    finished = true;
    clearTimeout(settleTimer);
    watchTarget?.removeEventListener("transitionend", onTransitionEnd);
    if (closeSettleCleanup === cleanup) closeSettleCleanup = null;
    if (!closingBook.isConnected) return;
    closingBook.classList.remove(prepareClass, activeClass);
    if (isBack) closingBook.querySelector(".back-cover")?.remove();
    if (restoreSpread && closingMedia.temporarySpread) {
      resetBookVisualState(closingBook, true);
    }
  };

  function onTransitionEnd(event) {
    if (event.target === watchTarget && event.propertyName === "transform") {
      cleanup(true);
    }
  }

  closeSettleCleanup = cleanup;

  raf1 = requestAnimationFrame(() => {
    raf1 = 0;
    if (finished || token !== navToken || !closingBook.isConnected) return;
    closingBook.classList.add(activeClass);
    closingBook.classList.remove(prepareClass);
    watchTarget?.addEventListener("transitionend", onTransitionEnd);
    settleTimer = setTimeout(() => cleanup(true), settleMs);
  });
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
    if (nextRoute.kind === "viewer" && !viewerFn) {
      await ensureViewer();
      if (token !== navToken) return;
    }
    mountRoute(nextRoute, { restoredState: options.restoredState });
    routeFocusAfterNavigation();
    return;
  }

  cancelActiveTransition(options.sourceBookLink);
  const plan = resolveTransitionPlan(currentRoute, nextRoute, options);
  const viewerReady = nextRoute.kind === "viewer" && !viewerFn ? ensureViewer() : null;

  if (viewerReady && !plan.prewarmUrl) {
    // On touch there is no hover. Fetch the selected image alongside the reader.
    const page = nextRoute.book.pages[Number(nextRoute.hash.slice(1))];
    if (page) predecode(mediaSrc(page), "high");
  }
  if (!options.popstate && plan.prewarmUrl && !isDecoded(plan.prewarmUrl)) {
    await Promise.race([predecode(plan.prewarmUrl, "high"), sleep(160)]);
    if (token !== navToken) return;
  }
  if (viewerReady) {
    await viewerReady;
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
    mountRoute(nextRoute, {
      restoredState: options.restoredState,
      closingSlug: plan.closingSlug,
      closingMedia: plan.closingMedia,
      initialSlide: options.initialSlide,
    });
    if (!options.popstate) saveHistorySnapshot();
    return true;
  };

  if (plan.mode === "none") {
    commitDOM();
    if (plan.closingSlug && plan.closingMedia) {
      playBookCloseAnimation(plan.closingSlug, plan.closingMedia, token);
    }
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
    if (plan.closingSlug && plan.closingMedia) {
      playBookCloseAnimation(plan.closingSlug, plan.closingMedia, token);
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
  navigate(link.href);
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

if (currentRoute?.kind === "viewer") {
  const bootToken = navToken;
  ensureViewer().then(() => {
    if (bootToken !== navToken) return;
    mountRoute(currentRoute);
    saveHistorySnapshot();
  });
} else {
  mountRoute(currentRoute);
  saveHistorySnapshot();
}
