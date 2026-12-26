import { albums } from "./catalog.js";
import { $, app, arrow, contents, pad, reduced, saved, volume } from "./shared.js";
import { viewer } from "./viewer.js";

albums.forEach((book, i) => {
  book.number = i + 1;
  book.featureImage = book.pages[book.feature].src;
});
const path = location.pathname.replace(/index\.html$/, "");
const book = albums.find(item => path.startsWith(item.path));
const next = book && albums[book.number];
const journeys = "/#journeys";
const scrollCue = target => `<a class="scroll label" href="${target}">Scroll<i></i></a>`;
const nav = `<nav aria-label="网站导航">
  <a href="/">首页<small>Home</small></a>
  <a href="${journeys}">旅程<small>Journeys</small></a>
  <a href="/about/">关于<small>About</small></a>
</nav>`;
const header = `<header class="topbar"><a class="mark" href="/" aria-label="首页"></a>${nav}</header>`;
const footer = `<footer>${nav}<small>© 2026</small></footer>`;
const info = album => `<h2>${album.title}</h2>
  <i class="rule"></i>
  <div class="subtitle">${album.zh} <b>·</b> <em>${album.subtitle}</em></div>
  <p>${album.intro}</p>
  <small>2026 &nbsp; · &nbsp; ${album.count} Spreads</small>`;

function observeNav() {
  const update = () => $(".topbar").classList.toggle("solid", scrollY > innerHeight * 0.72);
  update();
  addEventListener("scroll", update, { passive: true });
}

function journey(album) {
  return `<section class="journey" style="--accent:${album.accent}" id="${album.slug}">
    <div class="landscape" style="background-image:url('${album.pages[album.feature].thumb}')"></div>
    <div class="description"><small>Journey &nbsp; ${pad(album.number)}</small>${info(album)}</div>
    <a class="open-book" href="${album.path}" aria-label="翻开${album.zh}相册">
      <div class="binding">
        <img class="interior" src="${album.featureImage}" alt="" loading="lazy">
        <img class="cover" src="${album.pages[0].src}" alt="${album.subtitle}">
      </div>
      <span>翻开 ${arrow()}</span>
    </a>
    <div class="ordinal">${pad(album.number)} <i></i> ${pad(albums.length)}</div>
  </section>`;
}

function home() {
  const slides = [[0, 43], [1, 9], [0, 14], [1, 13], [0, 45]].map(([index, n]) => ({
    album: albums[index], page: albums[index].pages[n], n,
  }));
  app.innerHTML = `${header}<section class="hero">
    <div class="slides"></div>
    <div class="signature">
      <div>摄影</div>
      <h1>Photographs</h1>
      <p>城市 <b>·</b> 旅行 <b>·</b> 夜色</p>
    </div>
    <div class="hero-bottom">
      <a class="caption"></a>
      ${scrollCue(journeys)}
      <div class="cycle">
        <button class="prev" aria-label="上一张">${arrow("left")}</button>
        <span class="counter"></span><button class="timer" aria-label="暂停轮换"><i></i></button>
        <span>05</span>
        <button class="next" aria-label="下一张">${arrow()}</button>
      </div>
    </div>
  </section>
  <div id="journeys">${albums.map(journey).join("")}</div>${footer}`;
  let current = 0;
  let paused = reduced.matches;
  let timer;
  function schedule() {
    clearTimeout(timer);
    const running = !paused && !document.hidden && scrollY < innerHeight;
    $(".timer").setAttribute("aria-label", paused ? "继续轮换" : "暂停轮换");
    $(".timer").classList.toggle("paused", paused);
    $(".timer").innerHTML = running ? '<i class="running"></i>' : "<i></i>";
    if (running) timer = setTimeout(() => show(current + 1), 8000);
  }
  let pending;
  async function show(index) {
    current = (index + slides.length) % slides.length;
    const { album, page, n } = slides[current];
    const img = new Image();
    pending = img;
    img.src = page.src;
    if ($(".slides img")) {
      try { await img.decode(); } catch { return schedule(); }
      if (pending !== img) return;
    }
    const previous = $(".slides img:last-child");
    $(".slides").append(img);
    if (previous) setTimeout(() => previous.remove(), 1700);
    $(".counter").textContent = pad(current + 1);
    $(".caption").innerHTML = `<em>${page.title}</em><i></i><span>${album.title}, 2026</span>`;
    $(".caption").href = album.path + "view/#" + n;
    schedule();
  }
  $(".prev").onclick = () => show(current - 1);
  $(".next").onclick = () => show(current + 1);
  $(".timer").onclick = () => { paused = !paused; schedule(); };
  document.addEventListener("visibilitychange", schedule);
  new IntersectionObserver(schedule).observe($(".hero"));
  show(0);
  observeNav();
  for (const link of document.querySelectorAll(".open-book")) {
    link.onclick = event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || reduced.matches) return;
      event.preventDefault();
      if (link.classList.contains("opening")) return;
      link.classList.add("opening");
      setTimeout(() => location.assign(link.href), matchMedia("(pointer: coarse)").matches ? 0 : 640);
    };
  }
  if (path === "/journeys/" && !location.hash) $("#journeys").scrollIntoView({ behavior: "instant" });
  const target = albums.find(album => location.hash === "#" + album.slug);
  if (target) {
    const link = $("#" + target.slug + " .open-book");
    link.classList.add("closing");
    setTimeout(() => link.classList.remove("closing"), 750);
  }
  addEventListener("pageshow", e => {
    if (e.persisted) document.querySelectorAll(".opening").forEach(el => el.classList.remove("opening"));
  });
}

function albumPage() {
  document.title = book.title + " · " + book.subtitle;
  const { position } = saved(book);
  const resume = position > 0 && position <= book.count
    ? `<a class="resume" href="view/#${position}">从第 ${position} 页继续</a>` : "";
  app.innerHTML = `<section class="album-hero">
    <img class="feature" src="${book.featureImage}" alt="${book.pages[book.feature].title}">
    <a class="back" href="/#${book.slug}">${arrow("left")} 旅程</a>
    <div class="description"><small>${volume(book)}</small>${info(book)}</div>
    <div class="start"><a href="view/">开始观看 ${arrow()}</a>${resume}</div>
    ${scrollCue("#contents")}
  </section>
  <section id="contents"><div class="heading"><h1>Contents</h1><small>01 — ${pad(book.count)}</small></div>
    ${contents(book)}
  </section>
  <a class="next-journey" href="${next?.path || "/"}" style="background-image:url('${(next || albums[0]).featureImage}')">
    <small>${next ? "Next journey" : "Back home"}</small>
    <span>${next?.title || "Home"}</span> ${next?.zh || "首页"} ${arrow()}
  </a>${footer}`;
  function mark(tile) {
    document.querySelectorAll(".selected").forEach(el => el.classList.remove("selected"));
    tile?.classList.add("selected");
  }
  if (/^#spread-\d+$/.test(location.hash)) mark($(location.hash));
  $("#contents").onclick = event => mark(event.target.closest(".tile"));
  $(".back").onclick = () => mark(null);
}

function about() {
  document.title = "关于 · Photographs";
  app.innerHTML = `${header}
    <section class="about-image" style="background-image:url('${albums[0].pages[53].src}')">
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
  observeNav();
}

if (book) {
  document.documentElement.style.setProperty("--accent", book.accent);
  if (path.endsWith("/view/")) viewer(book, next);
  else albumPage();
} else if (path === "/about/") about();
else home();
