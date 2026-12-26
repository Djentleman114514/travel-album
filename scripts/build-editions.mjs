import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { runInNewContext } from "node:vm";
import { books } from "../homepage/books.js";
import { books as japan } from "../japan/src/books.js";

// Read both published sequences without copying their artwork or changing the
// standalone readers' data formats. The shelf URLs remain relative to site/.
export function buildEditions() {
  const context = { window: {} };
  const source = new URL("../singapore/book-data.js", import.meta.url);
  runInNewContext(readFileSync(source, "utf8"), context);
  const sg = context.window.PHOTOBOOK;
  const jp = japan[0];
  const sources = {
    "between-facades": {
      title: sg.title,
      pages: [sg.frontCover, ...sg.spreads.flatMap(spread => [spread.left, spread.right]), sg.backCover],
      titles: sg.spreads.map(spread => spread.title),
    },
    "after-the-lights": {
      title: jp.title,
      pages: jp.pages.map((file, i) => ({
        file: posix.basename(file),
        alt: jp.chapters[Math.floor((i - 1) / 2)]?.title ?? jp.title,
      })),
      titles: jp.chapters.map(chapter => chapter.title),
    },
  };

  return books.filter(book => book.reader).map((book, i) => {
    const edition = sources[book.id];
    if (!edition || edition.pages.length !== book.pageCount || edition.titles.length * 2 + 2 !== book.pageCount) {
      throw new Error(`Missing or incomplete spread data for ${book.id}`);
    }
    const folder = posix.dirname(book.cover);
    const pages = edition.pages.map(({ file, alt }) => ({ file: posix.join(folder, file), alt }));
    for (let j = 1; j < pages.length - 1; j += 2) {
      const left = pages[j].file;
      if (!left.endsWith("-left.webp") || left.replace(/-left\.webp$/, "-right.webp") !== pages[j + 1].file) {
        throw new Error(`Unmatched spread in ${book.id} at ${left}`);
      }
    }
    return {
      id: book.id, number: i + 1, city: book.title, place: book.place, date: book.date,
      paper: book.paper, ink: book.ink, thickness: book.thickness ?? 1, height: book.height,
      title: edition.title, titles: edition.titles, pages,
    };
  });
}
