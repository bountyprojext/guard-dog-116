// The Snack Heist, painted by arithmetic.
//
// One wordless cartoon, drawn from scratch with Node built-ins only:
// a very large, very proud guard dog uses one foreleg as an elevator
// platform so a tiny raccoon can reach the cookie jar on the counter,
// while his other paw politely holds a tray for the falling loot.
// He is wearing his guard cap. He has never been prouder.
//
// The picture is rasterised at double size, box-averaged down to
// 1024x1024 for clean edges, hand-encoded as PNG (zlib + CRC32),
// and written to /output/entry.png.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// ------------------------------------------------------------- the canvas
const SIDE = 1024;
const ZOOM = 2;
const GRID = SIDE * ZOOM;
const raster = new Uint8ClampedArray(GRID * GRID * 4);

type Tone = readonly [number, number, number];

const OUTLINE: Tone = [52, 34, 24];
const WALL: Tone = [44, 92, 102];
const WALL_SHADE: Tone = [36, 78, 88];
const TILE: Tone = [122, 178, 178];
const TILE_LINE: Tone = [92, 148, 152];
const FLOOR: Tone = [158, 104, 62];
const FLOOR_SEAM: Tone = [128, 80, 44];
const CABINET: Tone = [30, 96, 104];
const CABINET_DOOR: Tone = [38, 112, 120];
const COUNTER_TOP: Tone = [246, 226, 190];
const COUNTER_EDGE: Tone = [214, 182, 132];
const NIGHT: Tone = [24, 42, 78];
const MOON: Tone = [250, 238, 190];
const CURTAIN: Tone = [198, 84, 76];
const LAMP: Tone = [240, 178, 66];
const GLOW: Tone = [252, 226, 150];

const DOG_FUR: Tone = [226, 158, 74];
const DOG_DEEP: Tone = [196, 122, 48];
const DOG_CREAM: Tone = [253, 240, 214];
const DOG_EAR: Tone = [146, 86, 40];
const TONGUE: Tone = [238, 120, 132];
const COLLAR: Tone = [196, 52, 52];
const BADGE: Tone = [250, 196, 64];
const CAP: Tone = [38, 58, 110];
const CAP_BAND: Tone = [28, 42, 84];

const COON_FUR: Tone = [148, 152, 160];
const COON_DEEP: Tone = [104, 108, 120];
const COON_MASK: Tone = [52, 54, 66];
const COON_CREAM: Tone = [232, 234, 238];

const COOKIE: Tone = [206, 142, 78];
const COOKIE_DARK: Tone = [164, 104, 50];
const CHOC: Tone = [92, 54, 30];
const GLASS: Tone = [196, 228, 232];
const GLASS_DEEP: Tone = [150, 196, 206];
const CHEESE: Tone = [248, 196, 72];
const CHEESE_HOLE: Tone = [222, 158, 44];
const SAUSAGE: Tone = [176, 72, 58];
const SACK: Tone = [122, 92, 58];
const SACK_DARK: Tone = [96, 70, 42];
const FLOUR: Tone = [250, 248, 240];
const BLUSH: Tone = [244, 150, 128];
const HEART: Tone = [232, 92, 110];
const WHITE: Tone = [255, 255, 255];
const BLACK: Tone = [30, 24, 20];

function dot(x: number, y: number, tone: Tone): void {
  if (x < 0 || y < 0 || x >= GRID || y >= GRID) return;
  const at = (y * GRID + x) * 4;
  raster[at] = tone[0];
  raster[at + 1] = tone[1];
  raster[at + 2] = tone[2];
  raster[at + 3] = 255;
}

// Small deterministic generator for crumbs, stars and choc chips,
// so every run produces the identical frame.
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
  };
}

// ----------------------------------------------------------- shape toolkit
// Coordinates are always in final 1024-space; each shape scales itself
// into the supersampled raster.

function slab(x: number, y: number, w: number, h: number, tone: Tone): void {
  const x0 = Math.round(x * ZOOM);
  const y0 = Math.round(y * ZOOM);
  const x1 = Math.round((x + w) * ZOOM);
  const y1 = Math.round((y + h) * ZOOM);
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) dot(i, j, tone);
}

function oval(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tone: Tone,
  tilt = 0,
): void {
  const reach = Math.max(rx, ry) + 2;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const x0 = Math.floor((cx - reach) * ZOOM);
  const x1 = Math.ceil((cx + reach) * ZOOM);
  const y0 = Math.floor((cy - reach) * ZOOM);
  const y1 = Math.ceil((cy + reach) * ZOOM);
  for (let j = y0; j <= y1; j++) {
    for (let i = x0; i <= x1; i++) {
      const dx = i / ZOOM - cx;
      const dy = j / ZOOM - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) dot(i, j, tone);
    }
  }
}

// Cartoon oval: ink silhouette first, fill shrunk inside it.
function blob(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tone: Tone,
  tilt = 0,
  rim = 5,
): void {
  oval(cx, cy, rx + rim, ry + rim, OUTLINE, tilt);
  oval(cx, cy, rx, ry, tone, tilt);
}

function polygon(points: ReadonlyArray<readonly [number, number]>, tone: Tone): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const x0 = Math.floor(minX * ZOOM);
  const x1 = Math.ceil(maxX * ZOOM);
  const y0 = Math.floor(minY * ZOOM);
  const y1 = Math.ceil(maxY * ZOOM);
  for (let j = y0; j <= y1; j++) {
    for (let i = x0; i <= x1; i++) {
      const x = i / ZOOM;
      const y = j / ZOOM;
      let inside = false;
      for (let a = 0, b = points.length - 1; a < points.length; b = a++) {
        const [xa, ya] = points[a];
        const [xb, yb] = points[b];
        if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) {
          inside = !inside;
        }
      }
      if (inside) dot(i, j, tone);
    }
  }
}

// Thick rounded stroke between two points — limbs, tails, strings.
function limb(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  tone: Tone,
): void {
  const r = width / 2;
  const minX = Math.min(x1, x2) - r - 2;
  const maxX = Math.max(x1, x2) + r + 2;
  const minY = Math.min(y1, y2) - r - 2;
  const maxY = Math.max(y1, y2) + r + 2;
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy || 1;
  for (let j = Math.floor(minY * ZOOM); j <= Math.ceil(maxY * ZOOM); j++) {
    for (let i = Math.floor(minX * ZOOM); i <= Math.ceil(maxX * ZOOM); i++) {
      const x = i / ZOOM;
      const y = j / ZOOM;
      const t = Math.max(0, Math.min(1, ((x - x1) * vx + (y - y1) * vy) / len2));
      const dx = x - (x1 + t * vx);
      const dy = y - (y1 + t * vy);
      if (dx * dx + dy * dy <= r * r) dot(i, j, tone);
    }
  }
}

// Outlined limb: ink pass underneath, fur pass on top.
function furLimb(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  tone: Tone,
): void {
  limb(x1, y1, x2, y2, width + 11, OUTLINE);
  limb(x1, y1, x2, y2, width, tone);
}

// Quadratic curve sampled into short strokes — smiles, wag arcs, strings.
function curve(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  width: number,
  tone: Tone,
): void {
  let px = x1;
  let py = y1;
  const steps = 28;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const u = 1 - t;
    const x = u * u * x1 + 2 * u * t * cx + t * t * x2;
    const y = u * u * y1 + 2 * u * t * cy + t * t * y2;
    limb(px, py, x, y, width, tone);
    px = x;
    py = y;
  }
}

// Arc of an ellipse — closed happy eyes, raised brows, motion swooshes.
function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  width: number,
  tone: Tone,
): void {
  const steps = 36;
  let px = cx + rx * Math.cos(from);
  let py = cy + ry * Math.sin(from);
  for (let s = 1; s <= steps; s++) {
    const a = from + ((to - from) * s) / steps;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    limb(px, py, x, y, width, tone);
    px = x;
    py = y;
  }
}

function star(cx: number, cy: number, r: number, tone: Tone): void {
  const pts: Array<readonly [number, number]> = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 === 0 ? r : r * 0.45;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  polygon(pts, tone);
}

function heart(cx: number, cy: number, s: number, tone: Tone): void {
  oval(cx - s * 0.42, cy - s * 0.25, s * 0.48, s * 0.48, tone);
  oval(cx + s * 0.42, cy - s * 0.25, s * 0.48, s * 0.48, tone);
  polygon(
    [
      [cx - s * 0.85, cy - s * 0.05],
      [cx + s * 0.85, cy - s * 0.05],
      [cx, cy + s],
    ],
    tone,
  );
}

// One cookie: golden disc, darker rim, choc chips placed by seed.
function cookie(cx: number, cy: number, r: number, seed: number): void {
  blob(cx, cy, r, r * 0.94, COOKIE, 0, 4);
  oval(cx - r * 0.25, cy - r * 0.3, r * 0.55, r * 0.4, [222, 168, 100]);
  const rand = seeded(seed);
  for (let k = 0; k < 6; k++) {
    const a = rand() * Math.PI * 2;
    const d = rand() * r * 0.62;
    oval(cx + d * Math.cos(a), cy + d * Math.sin(a) * 0.9, r * 0.16, r * 0.13, CHOC);
  }
}

// Floury paw print: one pad, four toes.
function pawPrint(cx: number, cy: number, s: number, tone: Tone, tilt = 0): void {
  oval(cx, cy, s * 0.55, s * 0.42, tone, tilt);
  for (let k = -1.5; k <= 1.5; k++) {
    const a = tilt - Math.PI / 2 + k * 0.5;
    oval(cx + s * 0.85 * Math.cos(a), cy + s * 0.85 * Math.sin(a), s * 0.2, s * 0.26, tone, a);
  }
}

// ------------------------------------------------------------ the kitchen
// Night, warm lamp light, one open window the intruder clearly used,
// and a long counter that is about to be thoroughly raided.

function paintKitchen(): void {
  slab(0, 0, SIDE, SIDE, WALL);
  slab(0, 700, SIDE, 324, WALL_SHADE);

  // floorboards
  slab(0, 902, SIDE, 122, FLOOR);
  for (let x = -40; x < SIDE + 80; x += 128) {
    limb(x, 1024, x + 56, 902, 5, FLOOR_SEAM);
  }
  slab(0, 896, SIDE, 8, FLOOR_SEAM);

  // tiled backsplash behind the counter
  slab(408, 300, 616, 262, TILE);
  for (let x = 408; x <= 1024; x += 77) slab(x, 300, 4, 262, TILE_LINE);
  for (let y = 300; y <= 562; y += 65) slab(408, y, 616, 4, TILE_LINE);
  slab(408, 296, 616, 8, OUTLINE);

  // open window, top right: moon, stars, one curtain kicked aside
  slab(742, 44, 238, 216, OUTLINE);
  slab(754, 56, 214, 192, NIGHT);
  oval(902, 118, 34, 34, MOON);
  oval(888, 106, 30, 30, NIGHT);
  const rand = seeded(41);
  for (let k = 0; k < 16; k++) {
    star(768 + rand() * 188, 68 + rand() * 166, 4 + rand() * 4, MOON);
  }
  slab(855, 56, 9, 192, OUTLINE);
  slab(754, 146, 214, 9, OUTLINE);
  // the swung-open casement, angled into the room
  polygon(
    [
      [754, 56],
      [706, 92],
      [706, 282],
      [754, 248],
    ],
    OUTLINE,
  );
  polygon(
    [
      [748, 66],
      [714, 96],
      [714, 272],
      [748, 240],
    ],
    NIGHT,
  );
  oval(728, 130, 12, 12, MOON);
  // curtain bunched to one side, still swinging
  for (let k = 0; k < 4; k++) {
    oval(958 + k * 6, 92 + k * 44, 20, 52, CURTAIN, 0.25);
  }
  limb(742, 40, 986, 40, 10, OUTLINE);

  // pendant lamp over the scene, warm cone of light
  limb(512, 0, 512, 74, 7, OUTLINE);
  polygon(
    [
      [452, 128],
      [572, 128],
      [532, 70],
      [492, 70],
    ],
    LAMP,
  );
  limb(452, 128, 572, 128, 9, OUTLINE);
  oval(512, 138, 26, 16, GLOW);
  polygon(
    [
      [470, 140],
      [554, 140],
      [760, 620],
      [300, 620],
    ],
    [250, 232, 170],
  );
  // repaint what the light cone washed over on the right
  slab(742, 44, 238, 216, OUTLINE);
  slab(754, 56, 214, 192, NIGHT);
  oval(902, 118, 34, 34, MOON);
  oval(888, 106, 30, 30, NIGHT);
  slab(855, 56, 9, 192, OUTLINE);
  slab(754, 146, 214, 9, OUTLINE);
  for (let k = 0; k < 4; k++) oval(958 + k * 6, 92 + k * 44, 20, 52, CURTAIN, 0.25);
  limb(742, 40, 986, 40, 10, OUTLINE);
  slab(640, 300, 384, 262, TILE);
  for (let x = 640; x <= 1024; x += 77) slab(x, 300, 4, 262, TILE_LINE);
  for (let y = 300; y <= 562; y += 65) slab(640, y, 384, 4, TILE_LINE);
  slab(408, 296, 616, 8, OUTLINE);

  // the counter: slab top, cabinet body, two doors, knobs
  slab(396, 596, 628, 306, CABINET);
  slab(396, 596, 628, 10, OUTLINE);
  slab(430, 640, 250, 228, CABINET_DOOR);
  slab(712, 640, 250, 228, CABINET_DOOR);
  slab(430, 640, 250, 6, OUTLINE);
  slab(712, 640, 250, 6, OUTLINE);
  oval(652, 756, 11, 11, BADGE);
  oval(740, 756, 11, 11, BADGE);
  slab(384, 556, 640, 44, COUNTER_TOP);
  slab(384, 592, 640, 10, COUNTER_EDGE);
  slab(384, 556, 640, 7, OUTLINE);
  slab(384, 556, 8, 46, OUTLINE);

  // one drawer yanked open, cookies escaping over its lip
  polygon(
    [
      [716, 618],
      [928, 618],
      [962, 690],
      [750, 690],
    ],
    [240, 214, 170],
  );
  limb(716, 618, 928, 618, 8, OUTLINE);
  limb(750, 690, 962, 690, 8, OUTLINE);
  limb(716, 618, 750, 690, 8, OUTLINE);
  limb(928, 618, 962, 690, 8, OUTLINE);
  cookie(782, 648, 30, 7);
  cookie(842, 640, 34, 8);
  cookie(898, 652, 28, 9);
  oval(838, 700, 16, 10, BADGE);

  // flour dust and tiny paw prints: the trail from window to jar
  oval(880, 548, 120, 14, FLOUR);
  oval(700, 550, 80, 11, FLOUR);
  pawPrint(930, 540, 17, [226, 220, 205], 0.4);
  pawPrint(852, 530, 17, [226, 220, 205], -0.3);
  pawPrint(770, 542, 17, [226, 220, 205], 0.3);
  pawPrint(560, 940, 22, [210, 196, 170], -0.5);
  pawPrint(660, 972, 22, [210, 196, 170], 0.2);
  pawPrint(470, 986, 22, [210, 196, 170], -0.2);
}

function paintCounterLoot(): void {
  // the cookie jar: glass body, cookies stacked inside, lid tipped off
  blob(862, 470, 86, 92, GLASS, 0, 6);
  cookie(828, 516, 40, 21);
  cookie(896, 512, 42, 22);
  cookie(862, 458, 44, 23);
  cookie(820, 420, 34, 24);
  // glass shine over the cookies
  oval(818, 448, 20, 58, [232, 246, 248], 0.18);
  oval(906, 500, 12, 34, [232, 246, 248], 0.18);
  // jar mouth rim
  oval(862, 382, 62, 20, OUTLINE);
  oval(862, 380, 54, 15, GLASS_DEEP);
  oval(862, 380, 42, 10, [70, 52, 36]);
  // lid leaning against the jar, knob up
  blob(972, 528, 38, 28, COLLAR, 0.5, 5);
  oval(986, 506, 13, 13, BADGE);

  // cheese wedge with holes, already nibbled
  polygon(
    [
      [566, 556],
      [668, 556],
      [668, 492],
    ],
    CHEESE,
  );
  limb(566, 556, 668, 556, 8, OUTLINE);
  limb(668, 556, 668, 492, 8, OUTLINE);
  limb(566, 556, 668, 492, 8, OUTLINE);
  oval(632, 532, 13, 10, CHEESE_HOLE);
  oval(648, 512, 9, 8, CHEESE_HOLE);
  oval(606, 544, 8, 6, CHEESE_HOLE);

  // sausage links draped over the counter edge like bunting
  const links: Array<readonly [number, number, number]> = [
    [470, 566, 0.5],
    [512, 592, 0.9],
    [548, 628, 1.2],
    [562, 672, 1.45],
  ];
  curve(438, 548, 520, 640, 566, 700, 6, OUTLINE);
  for (const [x, y, tilt] of links) {
    blob(x, y, 34, 17, SAUSAGE, tilt, 4);
    oval(x - 10, y - 6, 14, 6, [206, 110, 92], tilt);
  }

  // loose cookies and crumbs scattered along the counter
  cookie(452, 536, 26, 31);
  cookie(716, 540, 24, 32);
  const rand = seeded(97);
  for (let k = 0; k < 26; k++) {
    oval(420 + rand() * 580, 520 + rand() * 34, 3 + rand() * 4, 3 + rand() * 3, COOKIE_DARK);
  }
}

// ------------------------------------------------------- the guard himself
// Enormous, seated, chest out, cap on. One foreleg is a lift platform,
// the other holds a serving tray. Every part of him says: excellent work.

function paintDog(): void {
  // wagging tail, with motion arcs — the real giveaway
  curve(168, 824, 58, 770, 52, 618, 62, OUTLINE);
  curve(168, 824, 58, 770, 52, 618, 48, DOG_FUR);
  oval(56, 612, 30, 42, DOG_CREAM, 0.3);
  arc(96, 700, 74, 118, Math.PI * 0.72, Math.PI * 1.28, 9, DOG_DEEP);
  arc(74, 700, 104, 152, Math.PI * 0.76, Math.PI * 1.24, 8, DOG_DEEP);

  // seated haunch and upright, puffed-out body
  blob(252, 798, 196, 152, DOG_FUR, 0, 6);
  blob(302, 606, 168, 234, DOG_FUR, -0.07, 6);
  blob(336, 662, 108, 168, DOG_CREAM, -0.05, 0);
  oval(252, 560, 52, 96, DOG_DEEP, 0.35);

  // hind paws planted proudly in front
  blob(168, 932, 88, 44, DOG_FUR, 0, 6);
  blob(428, 932, 88, 44, DOG_FUR, 0, 6);
  for (const px of [132, 172, 212, 392, 432, 472]) {
    limb(px, 912, px, 944, 7, OUTLINE);
  }

  // the elevator foreleg: stretched up and out, paw flat as a platform
  furLimb(414, 548, 626, 502, 80, DOG_FUR);
  blob(662, 494, 76, 36, DOG_FUR, -0.04, 6);
  for (const px of [706, 732]) limb(px, 472, px + 4, 502, 7, OUTLINE);
  oval(640, 512, 34, 14, DOG_CREAM);

  // the tray foreleg: bent low, holding a serving tray for the loot
  furLimb(216, 566, 424, 716, 74, DOG_FUR);
  blob(502, 742, 112, 27, [198, 206, 214], 0, 6);
  oval(502, 734, 92, 18, [226, 233, 240]);
  cookie(458, 712, 30, 51);
  cookie(518, 704, 34, 52);
  cookie(562, 716, 27, 53);
  blob(438, 728, 44, 30, DOG_FUR, 0.3, 5);
  for (const px of [414, 440]) limb(px, 710, px - 2, 738, 6, OUTLINE);

  // floppy ears, then the great round head
  blob(178, 336, 64, 134, DOG_EAR, 0.32, 6);
  blob(482, 322, 58, 122, DOG_EAR, -0.38, 6);
  oval(196, 352, 34, 92, DOG_DEEP, 0.32);
  blob(332, 322, 168, 152, DOG_FUR, 0, 6);
  oval(262, 252, 84, 52, [240, 186, 104], -0.4);

  // muzzle, nose, and a grin far too pleased with itself
  blob(368, 400, 108, 74, DOG_CREAM, 0, 0);
  blob(404, 366, 44, 31, BLACK, 0, 4);
  oval(390, 354, 15, 9, WHITE, -0.4);
  oval(378, 436, 60, 36, [110, 52, 44]);
  blob(396, 470, 36, 44, TONGUE, 0.12, 4);
  limb(396, 446, 400, 496, 6, [206, 88, 102]);
  curve(306, 414, 340, 448, 386, 440, 9, OUTLINE);
  curve(430, 424, 452, 438, 470, 420, 9, OUTLINE);
  // freckles
  for (const [fx, fy] of [
    [318, 392],
    [340, 404],
    [452, 398],
    [466, 414],
  ] as const) {
    oval(fx, fy, 5, 4, DOG_DEEP);
  }

  // eyes squeezed shut with pride, brows high, cheeks pink
  arc(262, 312, 44, 34, Math.PI * 1.02, Math.PI * 1.98, 12, OUTLINE);
  arc(438, 300, 40, 31, Math.PI * 1.02, Math.PI * 1.98, 12, OUTLINE);
  arc(262, 272, 40, 22, Math.PI * 1.15, Math.PI * 1.85, 9, DOG_EAR);
  arc(438, 262, 36, 20, Math.PI * 1.15, Math.PI * 1.85, 9, DOG_EAR);
  oval(212, 386, 34, 20, BLUSH, 0.2);
  oval(486, 372, 30, 18, BLUSH, -0.2);

  // guard cap, worn at a jaunty angle, badge shining
  blob(322, 188, 124, 64, CAP, -0.1, 6);
  polygon(
    [
      [204, 214],
      [446, 178],
      [452, 214],
      [212, 252],
    ],
    CAP_BAND,
  );
  blob(452, 222, 88, 24, CAP_BAND, 0.14, 5);
  oval(322, 132, 20, 14, BADGE);
  star(322, 186, 24, BADGE);

  // collar with a star badge, chest out over it
  curve(214, 468, 332, 556, 462, 452, 40, OUTLINE);
  curve(214, 468, 332, 556, 462, 452, 28, COLLAR);
  blob(348, 526, 32, 32, BADGE, 0, 5);
  star(348, 526, 19, [214, 140, 32]);

  // little hearts: he adores his new colleague
  heart(556, 196, 30, HEART);
  heart(606, 268, 21, HEART);
  star(512, 286, 13, BADGE);
  star(584, 140, 11, BADGE);
}

// ------------------------------------------------------------ the intruder
// Tiny, smug, standing on the dog's paw like it is a private balcony,
// one arm buried in the cookie jar, the other holding the loot sack.

function paintRaccoon(): void {
  // big striped tail: one smooth sweep up behind him, dark bands across
  curve(628, 448, 516, 420, 502, 292, 76, OUTLINE);
  curve(628, 448, 516, 420, 502, 292, 62, COON_FUR);
  limb(556, 428, 584, 372, 30, COON_DEEP);
  limb(516, 384, 548, 334, 30, COON_DEEP);
  limb(496, 330, 532, 292, 28, COON_DEEP);
  oval(502, 282, 30, 34, COON_CREAM, 0.25);

  // loot sack in the left paw, already overflowing
  furLimb(628, 386, 572, 466, 36, COON_FUR);
  polygon(
    [
      [528, 470],
      [596, 470],
      [580, 512],
      [544, 512],
    ],
    SACK_DARK,
  );
  blob(562, 582, 74, 78, [154, 118, 72], 0.06, 6);
  oval(562, 510, 58, 20, SACK_DARK);
  oval(536, 584, 30, 48, [172, 136, 88], 0.12);
  curve(516, 540, 506, 600, 530, 648, 7, SACK_DARK);
  curve(612, 536, 622, 598, 598, 646, 7, SACK_DARK);
  // stitched patch on the sack front
  slab(552, 584, 52, 44, [196, 160, 104]);
  slab(552, 584, 52, 5, SACK_DARK);
  slab(552, 623, 52, 5, SACK_DARK);
  slab(552, 584, 5, 44, SACK_DARK);
  slab(599, 584, 5, 44, SACK_DARK);
  curve(532, 508, 562, 526, 594, 508, 10, OUTLINE);
  cookie(524, 478, 29, 61);
  cookie(574, 466, 32, 62);
  polygon(
    [
      [596, 492],
      [640, 478],
      [632, 512],
    ],
    CHEESE,
  );
  oval(620, 494, 7, 6, CHEESE_HOLE);
  blob(566, 476, 26, 20, COON_DEEP, 0.3, 4);

  // body perched on the platform paw, belly out, utterly relaxed
  blob(668, 400, 74, 84, COON_FUR, 0.22, 6);
  blob(686, 422, 44, 56, COON_CREAM, 0.2, 0);
  // little legs, feet flat on the dog's paw
  furLimb(646, 464, 632, 486, 34, COON_DEEP);
  furLimb(700, 458, 706, 484, 34, COON_DEEP);
  blob(626, 492, 30, 15, COON_MASK, 0, 4);
  blob(712, 490, 30, 15, COON_MASK, 0, 4);

  // sausage-link garland worn like a champion's medal ribbon
  blob(640, 352, 26, 14, SAUSAGE, 0.7, 4);
  blob(676, 372, 26, 14, SAUSAGE, 0.15, 4);
  blob(714, 356, 26, 14, SAUSAGE, -0.6, 4);

  // the reaching arm, paw vanished into the cookie jar
  furLimb(730, 366, 838, 384, 36, COON_FUR);
  oval(856, 384, 30, 17, COON_DEEP, 0.2);
  cookie(824, 352, 26, 63);

  // head: pointy ears, bandit mask, cheek stuffed with cookie
  polygon(
    [
      [640, 252],
      [652, 192],
      [692, 234],
    ],
    COON_DEEP,
  );
  polygon(
    [
      [724, 232],
      [762, 190],
      [772, 254],
    ],
    COON_DEEP,
  );
  polygon(
    [
      [654, 240],
      [660, 212],
      [680, 234],
    ],
    TONGUE,
  );
  polygon(
    [
      [736, 230],
      [756, 210],
      [760, 242],
    ],
    TONGUE,
  );
  blob(704, 292, 80, 72, COON_FUR, 0, 6);
  oval(756, 330, 34, 30, COON_FUR);
  // the mask band
  oval(704, 286, 74, 36, COON_MASK, -0.04);
  polygon(
    [
      [632, 272],
      [776, 262],
      [780, 306],
      [636, 316],
    ],
    COON_MASK,
  );
  // smug half-lidded eyes, glancing at the viewer
  oval(672, 288, 17, 15, WHITE);
  oval(734, 284, 17, 15, WHITE);
  oval(678, 292, 8, 9, BLACK);
  oval(740, 288, 8, 9, BLACK);
  oval(681, 288, 3, 3, WHITE);
  oval(743, 284, 3, 3, WHITE);
  limb(652, 276, 694, 272, 9, COON_MASK);
  limb(714, 270, 756, 268, 9, COON_MASK);
  // muzzle, nose, self-satisfied grin, one cookie corner poking out
  blob(716, 334, 46, 33, COON_CREAM, 0, 0);
  blob(736, 320, 17, 12, BLACK, 0, 3);
  oval(730, 315, 6, 4, WHITE);
  curve(688, 344, 716, 364, 748, 346, 8, OUTLINE);
  cookie(676, 352, 17, 64);
  oval(648, 326, 18, 12, BLUSH, 0.2);

  // cookies tumbling from jar-side toward the waiting tray
  cookie(776, 512, 25, 71);
  cookie(700, 606, 27, 72);
  cookie(616, 684, 24, 73);
  limb(748, 474, 760, 486, 6, COOKIE_DARK);
  limb(668, 568, 680, 580, 6, COOKIE_DARK);

  // sparkles of triumph around the jar
  star(792, 300, 14, BADGE);
  star(952, 356, 12, BADGE);
  star(916, 268, 10, BADGE);
}

// -------------------------------------------------------------- PNG output
// Box-downsample the supersampled raster, then wrap raw scanlines in
// a minimal hand-built PNG: signature, IHDR, one IDAT, IEND.

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = kind.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(): Uint8Array {
  const scan = new Uint8Array(SIDE * (1 + SIDE * 4));
  for (let y = 0; y < SIDE; y++) {
    const rowAt = y * (1 + SIDE * 4);
    scan[rowAt] = 0; // filter: none
    for (let x = 0; x < SIDE; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let dy = 0; dy < ZOOM; dy++) {
        for (let dx = 0; dx < ZOOM; dx++) {
          const at = ((y * ZOOM + dy) * GRID + x * ZOOM + dx) * 4;
          r += raster[at];
          g += raster[at + 1];
          b += raster[at + 2];
        }
      }
      const n = ZOOM * ZOOM;
      const o = rowAt + 1 + x * 4;
      scan[o] = Math.round(r / n);
      scan[o + 1] = Math.round(g / n);
      scan[o + 2] = Math.round(b / n);
      scan[o + 3] = 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, SIDE);
  hv.setUint32(4, SIDE);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(scan, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const png = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    png.set(part, at);
    at += part.length;
  }
  return png;
}

function main(): void {
  paintKitchen();
  paintCounterLoot();
  paintDog();
  paintRaccoon();
  const png = encodePng();
  const target = process.argv[2] ?? process.env.ENTRY_OUT ?? "/output/entry.png";
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, png);
  console.log(`wrote ${target} (${png.length} bytes, ${SIDE}x${SIDE})`);
}

main();
