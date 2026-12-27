import { prayer, windowLight, platform, sky, overlook, dragon } from "./margins.mjs";
import { paper, night, fog } from "./type.mjs";
import { art } from "./imprints.mjs";

// A 1536 × 1024 artboard. Only one dimension is specified per image.
// Set a single edge for full-height portraits with slightly nonstandard ratios.
const shot = (id, x, h = 1024, y = 512) => ({ id, x, y, h });
const left = id => ({ id, edge: "left", h: 1024, y: 512 });
const right = id => ({ id, edge: "right", h: 1024, y: 512 });
const across = (id, w = 1536, y = 512, x = 768) => ({ id, x, y, w });
const page = (ground, images, type = "") => ({ ground, images: [images].flat(), type });
const graphite = "#131821";
const rice = "#f5efe3";
const mist = "#ecf1ef";
const dawn = "#f6f3ed";

export const plan = {
  "new-01-night-passage": page("#10141f", right(1), art.passage),
  "new-02-under-the-viaduct": page(paper, shot(2, 420, 952), art.arch),
  "new-13-summer-slope": page(mist, shot(13, 768, 984), art.slope),
  "morning-panorama": page(mist, across(45, 1536, 580), art.skyline),
  "new-03-lantern-and-roof": page(rice, left(3), art.asakusa),
  "new-04-temple-facade": page("#412724", shot(4, 790, 1004), art.facade),
  "new-05-lantern-gate": page(rice, shot(5, 1112, 960), art.gate),
  "new-06-temple-board": page("#222420", left(6), art.ritual),
  "new-07-tower-street": page(paper, shot(7, 1004, 978), art.tower),
  "new-09-train-viaduct": page(paper, shot(9, 853, 1024), art.viaduct),
  "new-08-tower-alley": page(paper, left(8), art.streetLamp),
  "new-10-electric-street": page("#f3f1e9", right(10), art.electric),
  "new-44-city-railways-wide": page("#e7e9e5", across(46, 1350, 512, 858), art.tracks),

  "new-45-crossing-at-night-wide": page(graphite, across(42, 1536, 588), art.crossing),
  "new-11-tower-close": page("#0b101a", [shot(11, 335, 974), shot(12, 997, 974)], art.twins),
  "new-18-night-screens": page("#101720", shot(18, 686, 1024), art.screens),
  "new-14-shibuya-crossing": page(night, right(14), art.shibuya),
  "new-17-curving-road": page(graphite, shot(17, 447, 976), art.curve),
  "new-27-neon-lane": page("#0d151d", shot(27, 768), art.neon),
  "new-15-city-artery": page(night, left(15), art.streams),
  "new-16-city-lights": page(night, shot(16, 1080, 970), art.towers),
  "new-23-window-light": page("#101b21", left(23), windowLight),

  "new-19-wooded-signs": page("#f2f1e9", shot(19, 1110, 962), art.ueno),
  "new-22-armor": page("#251f1c", shot(22, 735, 990), art.armor),
  "new-20-torii-path": page(paper, left(20), art.torii),
  "new-21-before-the-shrine": page("#141715", right(21), prayer),
  "new-24-34-stillness-in-stone": page("#e9e5db", [shot(24, 386, 886), shot(34, 1150, 886)], art.still),
  "festival-panorama": page("#161827", shot(25, 768, 988), art.festival),

  // Keep each comparison or composite from the original sequence intact.
  "yn01": page("#241c24", right(44), art.knot),
  "yn02": page(dawn, shot(48, 424, 960), art.post),
  "yn03": page(dawn, shot(49, 768), art.corner),
  "yn04": page("#eff4f4", right(51), art.city),
  "yn05": page(dawn, left(50), art.stairs),
  "yn06": page(dawn, across(52, 1350, 562), art.cut),
  "yn07": page(dawn, shot(53, 865, 976), art.again),
  "yn08": page(dawn, across(54, 1356, 512, 701), art.meeting),

  "new-26-evening-shopping-street": page("#111827", right(26), art.rain),
  "new-28-neighborhood-crossing": page(paper, shot(28, 768, 970), art.stop),
  "new-30-yokohama": page(paper, left(30), art.yokohama),
  "cab-panorama": page(paper, across(47, 1536, 580), art.cab),
  "new-29-station-curve": page(paper, right(29), platform),
  "new-42-train-platform": page("#e5e9e5", left(41), art.arrival),
  "new-31-coastal-crossing": page(fog, shot(31, 688, 1024), art.seaRail),
  "new-32-clouds-and-wires": page(fog, left(32), sky),
  "new-46-coastal-tram-wide": page("#283f45", across(43, 1536, 572), art.tram),
  "new-35-torii-over-town": page(fog, shot(35, 768, 980), art.island),
  "new-37-shrine-basin": page("#edf1eb", left(37), art.basin),
  "new-36-wooded-approach": page("#edf1eb", shot(36, 1114, 958), art.bridge),
  "new-39-sea-through-leaves": page(fog, shot(39, 768, 962), overlook),
  "new-40-sea-and-wires": page("#e7efed", left("wires"), art.wires),
  "new-38-dragon-garden": page("#edf1eb", right(38), dragon),
  "new-41-rocks-and-sea": page("#e6efef", shot(40, 768, 988), art.rocks),
  "new-33-shoreline": page(fog, across(33, 1408, 405), art.end),
};
