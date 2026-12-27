export const books = [
  {
    id: "after-the-lights",
    order: 1,
    title: "Japan",
    slug: "japan",
    zh: "日本",
    accent: "#8FB8DE",
    feature: "new-45-crossing-at-night-wide",
    intro: "从东京的霓虹灯下出发，沿着铁轨走向海边。",
    cover: "japan-book-art-edition/dist/assets/pages/cover-right.webp",
    reader: "/journeys/japan/view/",
    pageCount: 108,
  },
  {
    id: "between-facades",
    order: 2,
    title: "Singapore",
    slug: "singapore",
    zh: "新加坡",
    accent: "#7FB5A8",
    feature: "s07",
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
