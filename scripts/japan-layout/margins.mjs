// Marks on the facing page only. The artwork stays inside the 1536 × 1024 layout grid.
import { inscription, blue, pale, red } from "./type.mjs";

export const mincho = (x, y, str, size, gap, color) => [...str].map((c, i, chars) =>
  `<text x="${x + (i - (chars.length - 1) / 2) * gap}" y="${y}" text-anchor="middle" font-family="Hiragino Mincho ProN" font-size="${size}" fill="${color}">${c}</text>`).join("");

export const serif = (x, y, str, size, color, spacing = 1, italic = false) =>
  `<text x="${x}" y="${y}" font-family="Baskerville" font-size="${size}" font-style="${italic ? "italic" : "normal"}" letter-spacing="${spacing}" fill="${color}" text-anchor="middle">${str}</text>`;

export const mark = (x,y,stroke,shapes,weight=2) =>
  `<g transform="translate(${x} ${y})" fill="none" stroke="${stroke}" stroke-width="${weight}" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`;

// Rounded to whole arcminutes from the source JPEG GPS fields.
const stationLocation = ["35°28′ N", "139°37′ E"];
const seaLocation = ["35°18′ N", "139°29′ E"];

// A single hanging inscription. No geographical or decorative caption opposite the worshipper.
export const prayer = inscription(384, 508, "祈り", "#e4dece", 72, 114)
  + mark(384, 512, "#a58d62", '<path d="M0 -216 V-139 M0 139 V216"/>', 1.5);

// The five upright panes echo the stained glass, with a small lozenge at the crossing.
const windowFrame = [-2,-1,0,1,2].map(i => {
  const height = 86 - Math.abs(i)*12;
  const notch = 41 - Math.abs(i)*14;
  return `<path d="M${i*16} ${-height} V${-notch} M${i*16} ${notch} V${height}"/>`;
}).join("");
export const windowLight = mark(1152,415,"#cbb58a",windowFrame + `
  <path d="M-46 -27 H-31 L0 -54 L31 -27 H46 M-46 27 H-31 L0 54 L31 27 H46"/>
  <path d="M-42 0 L0 -39 L42 0 L0 39 Z M-25 0 L0 -24 L25 0 L0 24 Z" stroke="#89b9b2"/>
  <path d="M0 -13 L7 0 L0 13 L-7 0 Z" fill="#e2c58e" stroke="none"/>
  <path d="M-65 0 H-33 M33 0 H65"/> `, 2.1)
  + mincho(1152,614,"窓明かり",47,67,pale);

// A pair of parallel bends, drawn from the geometry of the platform rather than a route map.
export const platform = mincho(384,455,"横浜駅",59,86,blue)
  + mark(384,524,blue,`
    <path d="M-169 16 H-101 C-54 16 -49 -20 3 -20 H169"/>
    <path d="M-169 25 H-101 C-51 25 -47 -11 3 -11 H169"/>
    <circle cx="62" cy="-15.5" r="10" fill="#b25330" stroke="none"/>`,2.3)
  + serif(384,621,stationLocation.join("　 "),38,blue,1.1);

// The disk and low cloud bands are a sky motif, not a weather reading.
export const sky = mark(1152,365,blue,`
  <circle cx="19" cy="-5" r="39" fill="#c47a46" stroke="none"/>
  <path fill="#eef2f1" stroke="none" d="M-90 0 H13 a7 7 0 0 1 0 14 H-12 a7 7 0 0 0 0 14 H75 V51 H-90Z"/>
  <path d="M-105 0 H13 a7 7 0 0 1 0 14 H-12 a7 7 0 0 0 0 14 H90 M-77 14 H-42 M-56 42 H39 M56 42 H72"/>
  <path d="M-81 -14 H-38 M70 14 H106"/>`,2.6)
  + mincho(1152,550,"鎌倉",63,91,blue)
  + serif(1152,617,"Kamakura",42,blue,0.3,true);

// The name is transcribed directly from the awning in the photograph.
const swell = "M-53 0 q13 -10 26 0 t26 0 t26 0 t26 0";
export const overlook = inscription(1326,506,"見晴亭",blue,49,77)
  + mark(210,458,"#3d717b", [0,13,26].map(y=>`<path transform="translate(0 ${y})" d="${swell}"/>`).join(""),2.4)
  + serif(210,553,seaLocation[0],38,blue,1.5)
  + serif(210,606,seaLocation[1],38,blue,1.5);

// A small vermilion pattern of overlapping scales beneath the lettering on the wooden sign.
const scales = [[0,0],[-19,14],[19,14],[-38,28],[0,28],[38,28]].map(([x,y])=>
  `<g transform="translate(${x} ${y})"><path d="M-19 0 A19 19 0 0 1 19 0" fill="#edf1eb"/><path d="M-13 0 A13 13 0 0 1 13 0 M-7 0 A7 7 0 0 1 7 0"/></g>`).join("");
export const dragon = inscription(384,448,"龍神と弁財天","#213d33",49,70)
  + mark(384,781,red,scales,2.3);
