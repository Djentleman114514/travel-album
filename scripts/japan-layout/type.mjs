export const paper = "#f7f5ef", night = "#11151e", fog = "#eef2f1";
export const ink = "#222326", red = "#9c3724", pale = "#eee9df", gold = "#e3ba87", blue = "#204554";

const text = (x, y, str, size, color, face, italic = false, tracking = 0, align = "middle") =>
  `<text x="${x}" y="${y}" font-family="${face}" font-style="${italic ? "italic" : "normal"}" font-size="${size}" fill="${color}" letter-spacing="${tracking}" text-anchor="${align}">${str}</text>`;

const vertical = (x, y, str, size, gap, color) => [...str].map((c, i) =>
  c === "ー" ? `<text transform="translate(${x} ${y + i * gap}) rotate(90)" text-anchor="middle" y="${size*0.35}" font-size="${size}" font-family="Hiragino Mincho ProN" fill="${color}">ー</text>` : text(x, y + size * 0.35 + i * gap, c, size, color, "Hiragino Mincho ProN")).join("");

// Short Japanese inscriptions sit beside a particular detail in the photograph.
export function inscription(x, center, jp, color = ink, size = 46, step = 70) {
  return vertical(x, center - ([...jp].length - 1) * step / 2, jp, size, step, color);
}
