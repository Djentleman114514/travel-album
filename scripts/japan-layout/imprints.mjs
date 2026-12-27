import { blue, gold, pale, ink, red, inscription as v } from "./type.mjs";
import { mincho as jp, mark, serif as en } from "./margins.mjs";

const rust = "#ad462b", teal = "#367173", pine = "#29483c", aqua = "#8ac5bd";
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join("");
const path = (d, fill = "none") => `<path d="${d}" fill="${fill}"/>`;
const spot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="none"/>`;
const ring = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const ray = (length, offset, degrees) => `<path d="M0 ${offset}V${length}" transform="rotate(${degrees})"/>`;
const star = (x, y, size, color) => mark(x, y, color,
  path(`M0 ${-size} Q2 -2 ${size*0.7} 0 Q2 2 0 ${size} Q-2 2 ${-size*0.7} 0 Q-2 -2 0 ${-size}Z`, color), 1);
const label = (x, y, name, color) => en(x, y, name, 42, color, 0.4, true);
const pair = (x, y, north, east, color) => en(x,y,north+" N",36,color,1.2) + en(x,y+50,east+" E",36,color,1.2);
const flower = (x,y,color,n=8) => mark(x,y,color, ring(0,0,9) +
  repeat(n,i=>`<path transform="rotate(${360*i/n})" d="M0 -10 Q-23 -32 0 -52 Q23 -32 0 -10Z"/>`),2.4);
const rails = (x,y,w,color) => mark(x,y,color,
  path(`M0 -5 H${w} M0 5 H${w}`) + repeat(11,i=>path(`M${w*(i+0.5)/11} -10 v20`)),2.3);

const alley = (x, y) => {
  const vx = 18, vy = 16, x0 = -92, rx0 = 96, y0 = 94, h0 = 166, arm0 = 66;
  const cool = "#9eb8c8", ice = "#eaeef0", ember = "#d96d4b", slate = "#4a5a6d";
  const curb = (sx, t) => `${(vx + t * (sx - vx)).toFixed(1)} ${(vy + t * (y0 - vy)).toFixed(1)}`;
  const lamps = [1, 0.64, 0.41, 0.25].map((t, i) => {
    const bx = vx + t * (x0 - vx), by = vy + t * (y0 - vy), ty = by - h0 * t;
    const rad = Math.max(4, 14 * t), ax = bx + arm0 * t;
    const op = (1 - i * 0.13).toFixed(2), sw = (2.4 - i * 0.22).toFixed(2), r = (5.2 - i * 0.85).toFixed(2);
    return `<path d="M${bx.toFixed(1)} ${by.toFixed(1)} V${(ty + rad).toFixed(1)} Q${bx.toFixed(1)} ${ty.toFixed(1)} ${(bx + rad).toFixed(1)} ${ty.toFixed(1)} H${ax.toFixed(1)}" stroke-width="${sw}" opacity="${op}"/>`
      + `<circle cx="${ax.toFixed(1)}" cy="${ty.toFixed(1)}" r="${r}" fill="${ice}" stroke="none" opacity="${op}"/>`;
  }).join("");
  const rpx = vx + 0.86 * (rx0 - vx), rpy = vy + 0.86 * (y0 - vy), lx = rpx - 25;
  const lantern = `<path d="M${rpx.toFixed(1)} ${rpy.toFixed(1)} V-24 M${rpx.toFixed(1)} -10 H${lx.toFixed(1)} V2" stroke="${gold}" stroke-width="1.95" opacity="0.9"/>`
    + `<path d="M${(lx - 7).toFixed(1)} 2 H${(lx + 7).toFixed(1)} M${(lx - 7).toFixed(1)} 41 H${(lx + 7).toFixed(1)}" stroke="${gold}" stroke-width="2.1"/>`
    + `<rect x="${(lx - 11).toFixed(1)}" y="5" width="22" height="33" rx="9.5" stroke="${ember}" stroke-width="2.25" fill="#10141f"/>`
    + spot(lx.toFixed(1), "21.5", 3.6, gold);
  const road = `<path d="M${curb(x0, 1.13)} L${curb(x0, 0.17)} M${curb(rx0, 1.13)} L${curb(rx0, 0.17)}" stroke="${slate}" stroke-width="1.5"/>`;
  return mark(x, y, cool, road + lamps + lantern, 2.3);
};

export const art = {};
art.passage = alley(384, 396) + jp(384, 602, "夜道", 58, 94, pale) + en(384, 682, "Asakusabashi", 38, gold, 0.5, true);
art.arch = mark(1144,428,ink,
  path("M-172 46 V-49 H172 V46 M-172 -36 H172") +
  repeat(4,i=>path(`M${-162+i*83} 46 v-30 a37 37 0 0 1 74 0 v30`)) +
  spot(118,34,8,rust), 2.8) + jp(1144,607,"高架下",54,78,ink);
art.slope = v(195,502,"夏の坂道",blue,48,68)
  + mark(1346,390,teal,spot(22,-10,28,"#d6944d") + path("M-84 -17 Q5 29 83 8 M-84 2 Q5 46 83 29"),2.5)
  + pair(1346,549,"35°41′","139°43′",blue);
art.skyline = jp(194,89,"空と電線",36,51,blue) +
  mark(1278,75,teal,path("M-127 -2 Q-35 25 41 -12 L41 19 M30 -12 h22 M41 -12 Q99 8 163 -6"),2.4);
art.asakusa = jp(1152,541,"浅草",75,113,red) + label(1152,621,"Asakusa",ink)
  + mark(1152,372,red,path("M-116 -16 Q0 12 116 -16 Q103 4 68 9 H-68 Q-103 4 -116 -16 M-60 18 H60 M-41 9 V34 M41 9 V34 M-97 -8 l-11 -17 M97 -8 l11 -17"),3);
art.facade = v(65,504,"山門","#e5cab0",39,64);
art.gate = v(392,493,"大提灯",red,58,85)
  + mark(392,712,red,path("M-23 -43 h46 v9 h-46Z M-23 34 h46 v9 h-46Z M-21 -34 C-52 -30 -52 30 -21 34 M21 -34 C52 -30 52 30 21 34") +
  repeat(7,i=>path(`M-${39-(i-3)**2} ${i*8-24} Q0 ${i*8-22} ${39-(i-3)**2} ${i*8-24}`)),2);
art.ritual = flower(1148,365,"#bca477",10)
  + jp(1148,545,"本堂",58,86,pale) + jp(1148,638,"浅草寺",31,46,"#d6c198");
art.tower = mark(290,418,blue,
  path("M0 -143 V-82 M-6 -82 H6 L8 -60 H-8Z M-8 -54 H8 L11 -20 H-11Z M-24 -18 H24 L16 0 H-16Z M-14 5 Q-13 56 -33 127 H33 Q13 56 14 5Z M-14 6 L20 78 L-30 126 M14 6 L-20 78 L30 126 M-16 44 H16 M-22 84 H22") + spot(0,-143,4,rust),2.3)
  + en(290,656,"Tokyo Skytree",46,blue,0,true);
art.viaduct = v(86,488,"高架線",ink,36,53) + mark(86,652,"#d49f32",path("M-36 0 H36"),8);
art.streetLamp = v(1180,495,"路地裏",ink,57,82)
  + mark(1536,306,"#556052",path("M0 -32 H-135 M-99 -32 v22 l-36 12 h72 l-36 -12 M-124 8 h50 l-10 51 h-30Z M-99 59 v11") + spot(-99,30,9,"#cc9241"),2.7);
art.electric = jp(388,494,"秋葉原",65,95,ink) + en(388,586,"Akihabara",53,blue,-0.4,true)
  + mark(388,370,"none",["#243e6e","#ce5b32","#dd9935","#9c3724","#285963"].map((color,i)=>
    `<rect x="${i*32-76}" y="${-[32,57,23,46,31][i]}" width="21" height="${[32,57,23,46,31][i]}" fill="${color}"/>`).join(""));
art.tracks = v(92,396,"線路",blue,42,67) + '<g transform="translate(91 504) rotate(90)">'+rails(0,0,171,blue)+"</g>";

// Urban light. Keep the typography outside the photos, especially the illuminated signs.
art.crossing = en(238,96,"Shibuya",53,pale,0.7,true) + mark(1226,71,pale,
  repeat(10,i=>path(`M${i*22} -22 l-26 44`)),8);
art.twins = v(1450,512,"東京タワー",gold,39,61);
art.screens = v(1450,505,"光の壁",aqua,36,56);
art.shibuya = mark(386,398,pale,
  [0,62,148,211,298].map(a=>`<g transform="rotate(${a})">${repeat(6,i=>path(`M-16 ${32+i*11} h32`))}</g>`).join("") + spot(0,0,7,gold),4.5)
  + jp(386,601,"交差点",54,81,pale)
  + en(386,686,"35°40′ N　139°42′ E",37,aqua);
art.curve = mark(1150,528,"#c6814f",repeat(3,i=>
  path(`M${49+i*12} -193 C${49+i*12} -97 ${-163+i*12} -46 ${-104+i*12} 115 Q${-94+i*12} 146 ${-41+i*12} 183`))
  + spot(-82,93,5,"#ffe0a3") + spot(31,-144,5,"#ffe0a3"),2.6)
  + v(1234,546,"夜の曲線",pale,46,69);
art.neon = v(209,509,"ネオン",pale,51,76) + mark(1336,508,aqua,
  repeat(8,i=>`<rect x="${i%2===0?-28:6}" y="${i*29-110}" width="${i%2===0?20:35}" height="19" rx="3" stroke="${[aqua,gold,"#df927a"][i%3]}"/>`),2.8);
art.streams = en(1125,467,"Headlights",67,pale,0.5) + en(1206,588,"Taillights",68,"#eb957a",0,true)
  + mark(1161,512,pale,repeat(7,i=>spot(-161+18*i,-6,3.8,pale)+spot(161-18*i,6,3.8,"#eb957a")),1);
art.towers = v(407,494,"ひとすじの光",gold,49,77)
  + mark(407,794,"#af926b",path("M-103 0 H-12 M12 0 H103") + spot(0,0,4,gold),1.8);

// Shrines and the museum. The metalwork, leaves and paper lanterns have different silhouettes.
art.ueno = mark(405,379,pine,
  path("M0 47 C-6 18 -63 22 -82 -20 Q-69 -71 -12 -74 L0 -44 L12 -74 Q69 -71 82 -20 C63 22 6 18 0 47 Q0 60 10 78")
  + repeat(11,i=>path(`M0 43 Q${(i-5)*3} 8 ${(i-5)*13} ${i===5?-43:-65+1.6*(i-5)**2}`)),2.3)
  + jp(405,576,"上野",61,88,pine) + label(405,651,"Ueno",pine);
art.armor = v(178,507,"甲冑","#e2c498",60,99) + mark(1329,503,"#dfb679",
  path("M-78 -64 Q-18 -28 -11 13 L-22 21 Q-68 -13 -78 -64 Z M78 -64 Q18 -28 11 13 L22 21 Q68 -13 78 -64Z M-63 41 Q0 -2 63 41 Q0 23 -63 41Z M-46 52 H46 M-39 63 H39") + ring(0,8,9),2.4);
art.torii = mark(1152,414,red,repeat(3,i=>
  `<g transform="translate(0 ${30*i}) scale(${1-i*0.26})"><path d="M-108 -72 Q0 -48 108 -72 M-93 -51 H93 M-80 -28 H80 M-56 -51 L-63 68 M56 -51 L63 68"/></g>`),4.3)
  + jp(1152,625,"鳥居",61,104,red);
art.still = v(768,504,"静寂",ink,39,70);
art.festival = v(64,482,"夏祭り",pale,40,57)
  + mark(1472,481,"#eeb881",repeat(18,i=>ray(i%2===0?44:34,16,20*i)) + ring(0,0,6),2.9);

// An eight-spread interlude. A thread loops through the white space and straightens
// along the rails of the staircase. No overlays or cuts inside the source composites.
const cord = "#b74437", charcoal = "#32303b";
const thread = (x,y,d) => mark(x,y,cord,path(d),3.2);
art.knot = jp(397,508,"君の名は",55,72,pale) + mark(546,510,pale,ring(0,0,5),2.6)
  + thread(385,626,"M-386 13 Q-171 8 -46 0 C16 -3 14 -54 -21 -37 C-64 -17 62 59 57 0 C53 -34 -15 -18 -43 46 C-54 67 -60 95 -53 119")
  + star(460,323,18,gold) + star(429,341,8,gold);
art.post = mark(1160,421,cord,path("M-37 -28 H37 M-37 -4 H37 M0 -4 V46"),7)
  + jp(1160,578,"ポスト",46,68,charcoal)
  + thread(1160,663,"M-90 0 C-26 -18 75 46 175 -4 L377 -92");
art.corner = v(201,493,"坂の途中",charcoal,47,72)
  + thread(1325,507,"M211 -106 H39 Q-47 -106 -47 -21 V207")
  + mark(1278,720,cord,ring(0,0,7),3);
art.city = en(387,426,"Tokyo",76,charcoal,-0.5,true) + jp(387,564,"すれ違い",45,62,charcoal)
  + thread(386,489,"M-386 0 C-226 -56 -201 0 -83 0 H96 C184 0 251 -63 335 0");
art.stairs = v(1152,409,"あの階段",charcoal,49,71)
  + thread(1152,671,"M-126 42 H-65 V11 H-4 V-20 H57 V-51 H118 M-126 25 L118 -99");
art.cut = jp(246,75,"須賀神社",38,55,charcoal)
  + thread(0,60,"M436 0 H680 Q713 0 729 -8 L743 -12 Q783 -21 821 0 H1536");
art.again = v(115,460,"もう一度",charcoal,43,64)
  + thread(115,697,"M0 -65 C0 -3 54 -42 29 -24 C12 -12 -42 -8 -30 -41 C-20 -62 7 -22 0 87");
art.meeting = v(1459,450,"ここで",charcoal,42,65)
  + thread(1459,658,"M0 -77 V-29 C0 13 -28 9 -21 -9 C-12 -33 36 4 22 17 Q11 27 0 0 V368");

// Back on the street, then out to the coast.
art.rain = mark(383,384,"#a7c5d7",
  path("M-74 4 Q-70 -60 0 -60 Q70 -60 74 4 Q51 -14 29 4 Q0 -13 -29 4 Q-51 -14 -74 4 M0 -71 V58 q0 25 18 24 q15 0 15 -17 M0 -60 Q-25 -50 -29 4 M0 -60 Q25 -50 29 4")
  + repeat(5,i=>path(`M${i*38-64} ${-95 - (i%2)*22} l-6 14`)),2.8) + jp(383,577,"白い傘",50,75,pale)
  + en(383,663,"Shibuya",41,gold,0,true);
art.stop = mark(199,491,rust,path("M-68 -50 H68 L0 63Z",rust),4)
  + jp(199,498,"止まれ",24,27,"#ffffff") + v(1332,503,"住宅街",pine,45,71);
art.yokohama = en(1152,490,"Yokohama",78,blue,-1,true)
  + mark(1152,549,"#466656",path("M-177 -6 H177"),8)
  + mark(1152,555,"#bf692b",path("M-177 0 H177"),4)
  + jp(1152,636,"横浜",39,67,blue);
art.cab = jp(170,93,"車窓",42,70,blue) +
  mark(1296,76,blue,path("M-77 21 L-7 -21 M77 21 L7 -21 M-27 -8 H27 M-46 3 H46 M-66 14 H66"),2.4);
art.arrival = v(1135,506,"列車到着",blue,52,79)
  + mark(1261,506,blue,'<rect x="-19" y="-57" width="38" height="114" rx="19"/>'+spot(0,-33,10,rust)+ring(0,0,9)+ring(0,33,9),2.2);
art.seaRail = mark(1451,351,"#aa6d24",path("M-31 -31 L31 31 M31 -31 L-31 31"),10)
  + v(1451,551,"踏切",blue,45,64);
art.tram = en(246,79,"Coastal Line",44,pale,0.7,true)
  + mark(1276,68,gold,path("M-97 0 H86") + ring(97,0,10) + spot(-97,0,6,gold),2.4);
art.island = v(194,502,"江の島",red,54,84)
  + mark(1335,507,teal,path("M-100 16 H100 M-82 5 C-51 3 -48 -24 -18 -11 S13 -39 42 -11 L64 5Z M-63 29 H31 M-26 41 H74"),2.5);
art.basin = mark(1152,429,teal,
  path("M0 -99 C-13 -61 -29 -51 -29 -33 A29 29 0 0 0 29 -33 C29 -51 13 -61 0 -99Z M-17 -31 Q-16 -18 -5 -16")
  + repeat(3,i=>`<ellipse cx="0" cy="37" rx="${32+40*i}" ry="${7+9*i}"/>`),2.4)
  + jp(1152,626,"手水舎",51,80,pine);
art.bridge = v(405,418,"朱の橋",pine,51,78)
  + mark(405,638,rust,path("M-120 20 Q0 -53 120 20 M-120 35 Q0 -38 120 35 M-126 -7 Q0 -80 126 -7")
    + repeat(7,i=>path(`M${(i-3)*40} ${-48+4*(i-3)**2} v38`)),3.7);
art.wires = jp(1167,415,"海辺",59,92,blue)
  + mark(770,508,teal,path("M0 0 C186 14 377 63 773 -1 M0 54 C245 30 414 123 773 38"),3.7)
  + en(1172,681,"By the Sea",43,blue,0,true);
art.rocks = v(197,524,"岩礁",blue,52,82) + pair(1336,497,"35°18′","139°28′",blue);
art.end = en(316,881,"After the Lights",42,blue,0,true)
  + mark(769,866,teal,path("M-159 0 H-21 M21 0 H159") + spot(0,0,5,rust),2.2)
  + jp(1232,881,"夏の終わり",35,53,blue);
