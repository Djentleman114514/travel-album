export const pad = n => String(n).padStart(2, "0");
export const reduced = matchMedia("(prefers-reduced-motion: reduce)");

// Retarget the same moving mass, including its velocity, on every input.
export function spring(stiffness, damping, paint, signal) {
  let x, target, last, frame, velocity = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = null;
    velocity = 0;
  };
  signal?.addEventListener("abort", stop);
  function tick(now) {
    let dt = Math.min((now - last) / 1000, .064);
    last = now;
    while (dt > 0) {
      const step = Math.min(dt, 1 / 120);
      velocity += (stiffness * (target - x) - damping * velocity) * step;
      x += velocity * step;
      dt -= step;
    }
    if (reduced.matches || (Math.abs(target - x) < .001 && Math.abs(velocity) < .01)) {
      stop();
      x = target;
    } else frame = requestAnimationFrame(tick);
    paint(x);
  }
  return (next, snap = false) => {
    target = next;
    if (x === undefined || snap || reduced.matches) {
      stop();
      x = next;
      paint(x);
    } else if (!frame && x !== target) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };
}

export const compactMedia = matchMedia("(max-width: 700px), (max-height: 540px) and (pointer: coarse)");
export const mediumMedia = matchMedia("(max-width: 1500px) and (max-resolution: 1.5dppx), (max-width: 1500px) and (-webkit-max-device-pixel-ratio: 1.5)");
export const isMobileMedia = () => compactMedia.matches;
export function constrainedNetwork() {
  const connection = window.navigator?.connection;
  return Boolean(connection?.saveData || ["slow-2g", "2g", "3g"].includes(connection?.effectiveType));
}
export const mediaSrc = page => (page && (
  (compactMedia.matches && page.mobile)
  || (mediumMedia.matches && page.mid)
  || page.src
)) || "";
export const app = document.querySelector("#app");
export const $ = selector => document.querySelector(selector);
export const volume = book => "Vol. " + pad(book.number);
export const arrow = (direction = "right") => `<svg class="arrow ${direction}" width="30" height="16" viewBox="0 0 30 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M0 8h29m-7-7 7 7-7 7"/></svg>`;
export const gridIcon = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true"><path d="M1 1h6v6H1zM11 1h6v6h-6zM1 11h6v6H1zM11 11h6v6h-6z"/></svg>';
export const expandIcon = '<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M1 7V1h6m6 0h6v6m0 6v6h-6m-6 0H1v-6"/></svg>';

// Bounded LRU pre-decode pool: caps mobile decoded bitmap memory while keeping neighbor turns instant.
const decodePool = new Map();
const poolCapacity = () => (compactMedia.matches ? 5 : 10);

function releaseEntry(entry) {
  if (entry?.img && !entry.img.isConnected) {
    entry.img.onload = null;
    entry.img.onerror = null;
    entry.img.removeAttribute("src");
    entry.img.src = "";
  }
}

function trimDecodePool(limit = poolCapacity()) {
  for (const [key, entry] of decodePool) {
    if (decodePool.size <= limit) break;
    decodePool.delete(key);
    entry.cancel?.();
    releaseEntry(entry);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden && compactMedia.matches) trimDecodePool(2);
});
compactMedia.addEventListener("change", () => trimDecodePool());

export function isDecoded(url) {
  if (!url) return false;
  const entry = decodePool.get(url);
  if (!entry?.ready) return false;
  decodePool.delete(url);
  decodePool.set(url, entry);
  return true;
}

export function getDecodedClone(url) {
  if (!isDecoded(url)) return null;
  const entry = decodePool.get(url);
  if (!entry?.img?.naturalWidth) return null;
  const clone = entry.img.cloneNode(false);
  clone.removeAttribute("fetchpriority");
  return clone;
}

export function predecode(url, priority = "") {
  if (!url) return Promise.resolve(null);
  if (decodePool.has(url)) {
    const existing = decodePool.get(url);
    decodePool.delete(url);
    decodePool.set(url, existing);
    if (priority === "high" && !existing.ready) existing.img.fetchPriority = "high";
    return existing.promise;
  }
  const img = new Image();
  img.decoding = "async";
  if (priority === "high" || priority === "low") img.fetchPriority = priority;
  const entry = { url, img, ready: false, promise: null };
  entry.promise = new Promise(resolve => {
    entry.cancel = () => resolve(null);
    const finish = () => {
      entry.ready = true;
      resolve(entry);
    };
    const fail = () => {
      if (decodePool.get(url) === entry) decodePool.delete(url);
      releaseEntry(entry);
      resolve(null);
    };
    img.src = url;
    if (typeof img.decode === "function") {
      img.decode().then(finish, () => {
        if (img.complete) {
          if (img.naturalWidth > 0) finish();
          else fail();
        } else {
          img.onload = () => (typeof img.decode === "function" ? img.decode().then(finish, finish) : finish());
          img.onerror = fail;
        }
      });
    } else if (img.complete && img.naturalWidth > 0) {
      finish();
    } else {
      img.onload = finish;
      img.onerror = fail;
    }
  });
  decodePool.set(url, entry);
  trimDecodePool();
  return entry.promise;
}

export function saveReading(book, position, seen) {
  const record = { position, seen: [...seen], count: book.count };
  if (book.slug === "singapore") record.orderVersion = 2;
  try { localStorage.setItem(book.slug + "-reading", JSON.stringify(record)); } catch {}
  return record;
}

export function saved(book) {
  const key = book.slug + "-reading";
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(value?.seen)) {
      const count = book.count;
      const oldCount = value.count || 22;
      if (book.slug === "scu" && count === 36 && [24, 25, 31, 34, 35].includes(oldCount)) {
        // Exclude additions since the saved edition, preserving original spread IDs.
        const added = new Set(["stair-rail"]);
        if (oldCount <= 34) added.add("lake-canopy");
        if (oldCount <= 31) {
          for (const id of ["windows", "walkway", "avenue"]) added.add(id);
        }
        if (oldCount <= 25) {
          for (const id of ["pottery", "keepsakes", "corridor", "highrise", "fallen", "afterglow"]) added.add(id);
        }
        if (oldCount === 24) added.add("waterbird");
        const positions = book.pages.map((page, i) => added.has(page.id) ? null : i)
          .filter(i => i !== null);
        const seen = value.seen.filter(n => Number.isInteger(n) && n >= 1 && n <= oldCount);
        const migratedPos = value.position > oldCount ? book.pages.length - 1 : (positions[value.position] ?? 0);
        return saveReading(book, migratedPos, new Set(seen.map(n => positions[n])));
      }
      if (book.slug === "singapore" && count === 23 && !value.orderVersion && [22, 23].includes(oldCount)) {
        // Apply the s03b insertion first, then move Little India Arcade from #22 to #13.
        const shift = n => {
          if (oldCount === 22 && n >= 3) n++;
          if (n === 22) return 13;
          return n >= 13 && n < 22 ? n + 1 : n;
        };
        const position = Math.max(0, Math.min(count + 1, shift(Number(value.position) || 0)));
        const seen = value.seen.filter(n => Number.isInteger(n) && n >= 1 && n <= oldCount);
        return saveReading(book, position, new Set(seen.map(shift)));
      }
      const maxPos = book.pages ? book.pages.length - 1 : count + 1;
      if (Number.isInteger(value.position) && value.position > maxPos) {
        return saveReading(book, maxPos, new Set(value.seen));
      }
      return value;
    }
  } catch {}
  return { seen: [], position: 0 };
}

export function contents(book, chapter) {
  const { start = 1, end = book.count } = chapter ?? {};
  return `<div class="tiles">${book.pages.slice(start, end + 1).map(({ title, thumb }, i) => {
    const n = start + i;
    const item = chapter ? "button" : "a";
    const target = chapter ? `data-to="${n}" style="--order:${i}"` : `id="spread-${n}" href="${book.path}view/#${n}"`;
    return `<${item} class="tile" ${target}>
      <span><img width="540" height="360" ${chapter ? "src" : "data-src"}="${thumb}" alt="" loading="lazy" decoding="async"></span>
      <span><small>${pad(n)}</small><em>${title}</em></span>
    </${item}>`;
  }).join("")}</div>`;
}
