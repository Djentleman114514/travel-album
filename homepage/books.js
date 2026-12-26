// Finished local photobooks and one remaining sample volume.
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
    paper: "#4b4453",
    ink: "#b0a8b9",
    height: 0.91,
    cover: "japan-book-art-edition/dist/assets/pages/cover-right.webp",
    reader: "japan-book-art-edition/dist/index.html",
    pageCount: 108,
    description: "Japan, August 2026",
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
    paper: "#e6dcc7",
    ink: "#21534d",
    height: 0.78,
    cover: "albums/singapore/assets/pages/cover-right.webp",
    reader: "albums/singapore/index.html",
    pageCount: 46,
    description: "Singapore, March 2026",
  },
  {
    id: "book-03",
    title: "Book 03",
    paper: "#d34530",
    ink: "#171916",
    height: 0.6,
    pages: [],
    description: "示例书 · 暂无内容",
  },
];

export function bookUrl(id) {
  return `book.html?book=${encodeURIComponent(id)}`;
}

export function selectedBook(search) {
  const id = new URLSearchParams(search).get("book");
  return books.find((book) => book.id === id) ?? null;
}

export function sortJourneys(items) {
  return items
    .filter((book) => book.slug)
    .map((book, index) => ({ book, index }))
    .sort((a, b) => (a.book.order ?? Number.MAX_SAFE_INTEGER) - (b.book.order ?? Number.MAX_SAFE_INTEGER) || a.index - b.index)
    .map(({ book }) => book);
}
