// Reuse these albums' published intro photos on the homepage.
export const homeHeroAlbums = ["scu"];

export const heroPhotos = [
  { id: "japan-coastal-crossing", album: "japan" },
  { id: "singapore-strait-sunset", album: "singapore" },
  { id: "japan-shibuya-night", album: "japan" },
  { id: "singapore-merlion-night", album: "singapore" },
  { id: "japan-coastal-tram", album: "japan" },
  { id: "singapore-palm-shadows", album: "singapore" },
  { id: "japan-train-viaduct", album: "japan" },
  { id: "singapore-serangoon-road", album: "singapore" },
  { id: "japan-night-screens", album: "japan" },
  { id: "singapore-sentosa-ships", album: "singapore" },
  { id: "japan-cab-window", album: "japan" },
  { id: "singapore-north-bridge-road", album: "singapore" },
  { id: "japan-temple-facade", album: "japan" },
  { id: "singapore-twilight-horizon", album: "singapore" },
  { id: "japan-city-railways", album: "japan" },
  { id: "singapore-botanic-gardens", album: "singapore" },
  { id: "japan-shoreline", album: "japan" },
  { id: "singapore-night-fireworks", album: "singapore" },
];

export const books = [
  {
    id: "after-the-lights",
    order: 2,
    title: "Japan",
    slug: "japan",
    zh: "日本",
    year: 2026,
    accent: "#8FB8DE",
    feature: "new-45-crossing-at-night-wide",
    introPhoto: "japan-shibuya-night",
    intro: "从东京的霓虹灯下出发，沿着铁轨走向海边。",
    cover: "japan-book-art-edition/dist/assets/pages/cover-right.webp",
    reader: "/journeys/japan/view/",
    pageCount: 108,
  },
  {
    id: "between-facades",
    order: 3,
    title: "Singapore",
    slug: "singapore",
    zh: "新加坡",
    year: 2026,
    accent: "#7FB5A8",
    feature: "s07",
    introPhoto: "singapore-merlion-night",
    intro: "穿过骑楼下的阴影，看暮色一点点漫过海湾。",
    cover: "albums/singapore/assets/pages/cover-right.webp",
    reader: "/journeys/singapore/view/",
    pageCount: 48,
  },
];

export function bookUrl(id) {
  return books.find(book => book.id === id)?.reader ?? "/#journeys";
}

export function sortJourneys(items) {
  return items
    .filter((book) => book.slug)
    .map((book, index) => ({ book, index }))
    .sort((a, b) => (a.book.order ?? Number.MAX_SAFE_INTEGER) - (b.book.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
    .map(({ book }) => book);
}
