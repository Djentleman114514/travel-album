export const pad = n => String(n).padStart(2, "0");
export const reduced = matchMedia("(prefers-reduced-motion: reduce)");
export const app = document.querySelector("#app");
export const $ = selector => document.querySelector(selector);
export const volume = book => "Vol. " + pad(book.number);
export const arrow = (direction = "right") => `<svg class="arrow ${direction}" width="30" height="16" viewBox="0 0 30 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="M0 8h29m-7-7 7 7-7 7"/></svg>`;
export const gridIcon = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" aria-hidden="true"><path d="M1 1h6v6H1zM11 1h6v6h-6zM1 11h6v6H1zM11 11h6v6h-6z"/></svg>';
export const expandIcon = '<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="M1 7V1h6m6 0h6v6m0 6v6h-6m-6 0H1v-6"/></svg>';

export function saved(book) {
  try {
    const value = JSON.parse(localStorage.getItem(book.slug + "-reading"));
    if (Array.isArray(value?.seen)) return value;
  } catch {}
  return { seen: [], position: 0 };
}

export function contents(book, modal = false) {
  return `<div class="tiles">${book.pages.slice(1, -1).map(({ title, thumb }, i) => {
    const n = i + 1;
    const item = modal ? "button" : "a";
    const target = modal ? `data-to="${n}"` : `id="spread-${n}" href="${book.path}view/#${n}"`;
    return `<${item} class="tile" ${target}>
      <span><img width="540" height="360" src="${thumb}" alt="" loading="lazy"></span>
      <span><small>${pad(n)}</small><em>${title}</em></span>
    </${item}>`;
  }).join("")}</div>`;
}
