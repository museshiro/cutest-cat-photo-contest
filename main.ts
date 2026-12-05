/**
 * Cutest Cat Photo Contest — "Morning Yawn"
 *
 * A tiny deterministic software rasterizer (Node 22, pure built-ins only:
 * no network, no npm deps, no external assets) that paints one cute
 * grey-blue kitten yawning on a sunny windowsill and writes it as a
 * 1024x1024 PNG to $MAKEFUN_OUTPUT_DIR/entry.png (default /output).
 *
 * Scene: big-headed kitten, pink nose, blushing cheeks, cream fluffy
 * chest, whiskers, one ear slightly folded, front paws stretched over
 * the sill, mouth wide open in a yawn, eyes half-closed and content,
 * warm morning light, one small succulent pot beside it, soft dust
 * bokeh. No butterfly, no extra background objects.
 *
 * Run:  node main.ts
 * The output is fully deterministic (fixed seed) — two runs produce
 * byte-identical PNGs.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ------------------------------------------------------------------ setup
const W = 1024;
const H = 1024;
const SS = 2; // supersampling factor (render at 2048, downsample to 1024)
const SW = W * SS;
const SH = H * SS;

const OUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const OUT_PATH = path.join(OUT_DIR, "entry.png");

type RGB = [number, number, number];

// Fixed seed — deterministic output.
let seed = 20261206;
function rnd(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function mix(c0: RGB, c1: RGB, t: number): RGB {
  return [lerp(c0[0], c1[0], t), lerp(c0[1], c1[1], t), lerp(c0[2], c1[2], t)];
}

// ------------------------------------------------------------------ buffer
// RGB buffer at supersampled resolution.
const px = new Uint8Array(SW * SH * 3);

function put(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  if (a > 1) a = 1;
  const i = (y * SW + x) * 3;
  const ia = 1 - a;
  px[i] = px[i] * ia + c[0] * a;
  px[i + 1] = px[i + 1] * ia + c[1] * a;
  px[i + 2] = px[i + 2] * ia + c[2] * a;
}

// ------------------------------------------------------------------ shapes
// All coordinates are in scene space (1024x1024); internally scaled by SS.

function fillCircle(cx: number, cy: number, r: number, c: RGB, a: number): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + r) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= r) {
        const cov = clamp((r + 0.6 - d) / 0.6, 0, 1);
        put(x, y, c, a * cov);
      }
    }
  }
}

function fillEllipse(
  cx: number, cy: number, rx: number, ry: number,
  c: RGB, a: number, rot = 0,
): void {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  const R = Math.max(rx, ry);
  const x0 = Math.max(0, Math.floor((cx - R) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + R) * SS));
  const y0 = Math.max(0, Math.floor((cy - R) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + R) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const u = (dx * cs + dy * sn) / rx;
      const v = (-dx * sn + dy * cs) / ry;
      const d2 = u * u + v * v;
      if (d2 <= 1) {
        const cov = clamp((1.05 - Math.sqrt(d2)) / 0.05, 0, 1);
        put(x, y, c, a * cov);
      }
    }
  }
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB, a: number): void {
  const xa = Math.max(0, Math.floor(x0 * SS));
  const xb = Math.min(SW - 1, Math.ceil(x1 * SS) - 1);
  const ya = Math.max(0, Math.floor(y0 * SS));
  const yb = Math.min(SH - 1, Math.ceil(y1 * SS) - 1);
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) put(x, y, c, a);
  }
}

function fillPoly(pts: Array<[number, number]>, c: RGB, a: number): void {
  const xs = pts.map((p) => p[0] * SS);
  const ys = pts.map((p) => p[1] * SS);
  const yMin = Math.max(0, Math.floor(Math.min(...ys)));
  const yMax = Math.min(SH - 1, Math.ceil(Math.max(...ys)));
  for (let y = yMin; y <= yMax; y++) {
    const yc = y + 0.5;
    const inter: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const x1 = xs[i];
      const y1 = ys[i];
      const x2 = xs[j];
      const y2 = ys[j];
      if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) {
        inter.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    inter.sort((p, q) => p - q);
    for (let k = 0; k + 1 < inter.length; k += 2) {
      const xa = Math.max(0, Math.ceil(inter[k]));
      const xb = Math.min(SW - 1, Math.floor(inter[k + 1]));
      for (let x = xa; x <= xb; x++) put(x, y, c, a);
    }
  }
}

// Cubic bezier strand (used for whiskers, tail, fur strokes).
function strand(
  p0: [number, number], p1: [number, number],
  p2: [number, number], p3: [number, number],
  w: number, c: RGB, a: number,
): void {
  const N = 56;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0[0] + 3 * mt * mt * t * p1[0] +
      3 * mt * t * t * p2[0] + t * t * t * p3[0];
    const y =
      mt * mt * mt * p0[1] + 3 * mt * mt * t * p1[1] +
      3 * mt * t * t * p2[1] + t * t * t * p3[1];
    fillCircle(x, y, w / 2, c, a);
  }
}

// Vertical gradient over a rectangle.
function vGrad(x0: number, y0: number, x1: number, y1: number, c0: RGB, c1: RGB): void {
  const ya = Math.max(0, Math.floor(y0 * SS));
  const yb = Math.min(SH - 1, Math.ceil(y1 * SS) - 1);
  const xa = Math.max(0, Math.floor(x0 * SS));
  const xb = Math.min(SW - 1, Math.ceil(x1 * SS) - 1);
  for (let y = ya; y <= yb; y++) {
    const t = clamp(((y + 0.5) / SS - y0) / (y1 - y0), 0, 1);
    const c = mix(c0, c1, t);
    for (let x = xa; x <= xb; x++) put(x, y, c, 1);
  }
}

// Soft radial glow: alpha falls off quadratically.
function radialGlow(cx: number, cy: number, r: number, c: RGB, maxA: number): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + r) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d < 1) {
        const a = maxA * (1 - d) * (1 - d);
        put(x, y, c, a);
      }
    }
  }
}

// ------------------------------------------------------------------ palette
const WALL_TOP: RGB = [248, 233, 208];
const WALL_BOT: RGB = [240, 211, 172];
const SKY_TOP: RGB = [255, 214, 140];
const SKY_MID: RGB = [255, 236, 196];
const SKY_BOT: RGB = [186, 222, 236];
const FRAME: RGB = [255, 250, 238];
const FRAME_SHADE: RGB = [216, 184, 138];
const SILL_TOP: RGB = [233, 196, 154];
const SILL_FRONT: RGB = [214, 168, 111];
const SILL_LINE: RGB = [176, 128, 82];
const FUR: RGB = [147, 163, 181];
const FUR_DARK: RGB = [122, 140, 160];
const FUR_DEEP: RGB = [104, 121, 141];
const FUR_LIGHT: RGB = [176, 190, 206];
const CREAM: RGB = [246, 234, 214];
const CREAM_SHADE: RGB = [232, 213, 184];
const EAR_PINK: RGB = [242, 160, 168];
const NOSE: RGB = [242, 125, 138];
const NOSE_HI: RGB = [255, 179, 186];
const MOUTH_DARK: RGB = [92, 43, 51];
const MOUTH_IN: RGB = [122, 58, 68];
const TONGUE: RGB = [239, 139, 152];
const BLUSH: RGB = [247, 168, 160];
const INK: RGB = [74, 74, 82];
const WHISKER: RGB = [255, 255, 255];
const POT: RGB = [201, 123, 82];
const POT_DARK: RGB = [185, 106, 68];
const LEAF: RGB = [127, 174, 122];
const LEAF_DARK: RGB = [93, 145, 89];
const LEAF_LIGHT: RGB = [163, 196, 143];

// ------------------------------------------------------------------ scene
function drawBackground(): void {
  // Warm wall.
  vGrad(0, 0, W, H, WALL_TOP, WALL_BOT);

  // Window opening with morning sky.
  const wx0 = 64;
  const wy0 = 44;
  const wx1 = 960;
  const wy1 = 806;
  vGrad(wx0, wy0, wx1, 480, SKY_TOP, SKY_MID);
  vGrad(wx0, 480, wx1, wy1, SKY_MID, SKY_BOT);

  // Sun glow, upper left.
  radialGlow(300, 210, 260, [255, 243, 196], 0.55);
  fillCircle(300, 210, 52, [255, 248, 214], 0.9);
  fillCircle(300, 210, 34, [255, 252, 232], 0.95);

  // Soft dust bokeh drifting in the light.
  for (let i = 0; i < 22; i++) {
    const bx = 110 + rnd() * 800;
    const by = 90 + rnd() * 560;
    const br = 7 + rnd() * 24;
    const gold = rnd() > 0.45;
    fillCircle(bx, by, br, gold ? [255, 226, 160] : [255, 255, 255], 0.07 + rnd() * 0.1);
  }

  // Two faint diagonal light rays from the upper left.
  fillPoly([[90, 60], [300, 60], [760, 800], [560, 800]], [255, 244, 200], 0.05);
  fillPoly([[330, 60], [430, 60], [900, 800], [800, 800]], [255, 244, 200], 0.04);

  // Window frame: outer border + mullions.
  fillRect(wx0 - 26, wy0 - 26, wx1 + 26, wy0 + 14, FRAME, 1);
  fillRect(wx0 - 26, wy1 - 14, wx1 + 26, wy1 + 26, FRAME, 1);
  fillRect(wx0 - 26, wy0 - 26, wx0 + 14, wy1 + 26, FRAME, 1);
  fillRect(wx1 - 14, wy0 - 26, wx1 + 26, wy1 + 26, FRAME, 1);
  fillRect(wx0 - 26, wy0 - 26, wx1 + 26, wy0 + 4, FRAME_SHADE, 0.35);
  // Mullions.
  fillRect(498, wy0, 526, wy1, FRAME, 1);
  fillRect(wx0, 408, wx1, 436, FRAME, 1);
  fillRect(498, wy0, 506, wy1, FRAME_SHADE, 0.3);
  fillRect(wx0, 428, wx1, 436, FRAME_SHADE, 0.3);

  // Wall below the window.
  vGrad(0, 832, W, H, [238, 206, 164], [226, 188, 140]);

  // Windowsill: top surface, then front face.
  fillRect(36, 800, 988, 836, SILL_TOP, 1);
  fillRect(36, 800, 988, 806, [247, 220, 186], 1);
  fillRect(36, 836, 988, 880, SILL_FRONT, 1);
  fillRect(36, 836, 988, 842, SILL_LINE, 1);
  fillRect(36, 874, 988, 880, SILL_LINE, 0.55);
  // Soft shadow cast on the wall under the sill.
  fillRect(36, 880, 988, 902, [120, 84, 52], 0.12);
}

function drawSucculent(): void {
  // Small terracotta pot on the right of the sill.
  const cx = 838;
  // Rosette leaves (behind the pot rim).
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 - Math.PI / 2;
    const lx = cx + Math.cos(ang) * 26;
    const ly = 742 + Math.sin(ang) * 20;
    const col = i % 3 === 0 ? LEAF_LIGHT : i % 3 === 1 ? LEAF : LEAF_DARK;
    fillEllipse(lx, ly, 15, 30, col, 1, ang + Math.PI / 2);
  }
  fillEllipse(cx, 738, 16, 22, LEAF_LIGHT, 1, 0.3);
  fillEllipse(cx, 740, 12, 18, LEAF, 1, -0.4);
  // Pot body + rim.
  fillPoly([[796, 792], [880, 792], [866, 868], [810, 868]], POT, 1);
  fillPoly([[796, 792], [880, 792], [874, 812], [802, 812]], POT_DARK, 0.55);
  fillRect(788, 780, 888, 796, POT_DARK, 1);
  fillRect(788, 780, 888, 786, [214, 141, 98], 1);
  // Pot highlight.
  fillRect(804, 800, 812, 862, [224, 152, 108], 0.7);
}

function drawKitten(): void {
  // Soft contact shadow on the sill under the body.
  fillEllipse(470, 826, 250, 26, [90, 60, 36], 0.16);

  // ---- tail: curled up on the left, behind the body.
  strand([250, 826], [170, 800], [140, 720], [168, 648], 46, FUR_DARK, 1);
  strand([250, 826], [170, 800], [140, 720], [168, 648], 34, FUR, 1);
  // Tail tip + stripes.
  fillCircle(168, 648, 24, FUR, 1);
  fillCircle(168, 648, 24, FUR_LIGHT, 0.5);
  strand([196, 760], [176, 740], [164, 720], [158, 700], 8, FUR_DARK, 0.55);
  strand([214, 792], [196, 776], [184, 756], [176, 736], 8, FUR_DARK, 0.55);

  // ---- body: lying loaf, overlapping the sill.
  fillEllipse(470, 792, 272, 122, FUR_DARK, 1);
  fillEllipse(470, 786, 264, 114, FUR, 1);
  // Back stripes (subtle).
  strand([560, 700], [600, 730], [620, 770], [610, 812], 10, FUR_DARK, 0.45);
  strand([650, 712], [684, 742], [700, 778], [692, 814], 10, FUR_DARK, 0.4);
  // Warm light wash on the body's left side.
  strand([250, 720], [216, 760], [210, 800], [240, 836], 16, FUR_LIGHT, 0.5);

  // ---- hind paw hint on the right.
  fillEllipse(706, 824, 52, 30, FUR_DARK, 1);
  fillEllipse(706, 820, 48, 27, FUR, 1);

  // ---- cream fluffy chest.
  fillEllipse(452, 776, 168, 106, CREAM_SHADE, 1);
  fillEllipse(452, 770, 160, 100, CREAM, 1);
  // Scalloped fluff along the chest bottom.
  for (let i = 0; i < 7; i++) {
    const fx = 330 + i * 40;
    fillCircle(fx, 852, 22, CREAM, 1);
  }
  fillEllipse(452, 800, 150, 62, CREAM, 1);

  // ---- ears (behind the head).
  // Left ear: upright.
  fillPoly([[318, 402], [398, 372], [302, 272]], FUR_DARK, 1);
  fillPoly([[330, 392], [388, 366], [314, 288]], FUR, 1);
  fillPoly([[338, 378], [374, 362], [330, 308]], EAR_PINK, 1);
  // Right ear: slightly folded tip.
  fillPoly([[520, 378], [596, 404], [584, 292]], FUR_DARK, 1);
  fillPoly([[530, 382], [584, 398], [576, 306]], FUR, 1);
  fillPoly([[542, 376], [574, 388], [566, 322]], EAR_PINK, 1);
  // Folded flap: the tip flops forward-down over the ear front.
  fillPoly([[584, 292], [610, 334], [568, 356], [548, 318]], FUR_DEEP, 1);
  fillPoly([[580, 300], [600, 328], [572, 342], [558, 318]], FUR, 1);

  // ---- head: big, round, dominant.
  fillCircle(440, 548, 196, FUR_DARK, 1);
  fillCircle(440, 546, 188, FUR, 1);
  // Warm highlight on the upper-left of the head.
  fillEllipse(360, 440, 120, 66, FUR_LIGHT, 0.45, -0.5);
  // Forehead stripes.
  strand([392, 392], [400, 420], [404, 448], [402, 472], 9, FUR_DARK, 0.5);
  strand([440, 384], [444, 416], [446, 446], [444, 472], 9, FUR_DARK, 0.5);
  strand([488, 392], [482, 420], [478, 448], [480, 472], 9, FUR_DARK, 0.5);
  // Cheek fluff tufts.
  fillCircle(262, 596, 26, FUR, 1);
  fillCircle(618, 596, 26, FUR, 1);
  fillCircle(252, 622, 20, FUR, 1);
  fillCircle(628, 622, 20, FUR, 1);

  // ---- blush cheeks (soft, under the eyes).
  fillEllipse(316, 642, 44, 24, BLUSH, 0.5);
  fillEllipse(566, 642, 44, 24, BLUSH, 0.5);

  // ---- eyes: half-closed, content (happy upward arcs + lashes).
  strand([338, 552], [352, 520], [380, 520], [394, 552], 8, INK, 1);
  strand([486, 552], [500, 520], [528, 520], [542, 552], 8, INK, 1);
  // Lash ticks at the outer corners.
  strand([338, 552], [330, 560], [326, 566], [322, 572], 5, INK, 0.9);
  strand([542, 552], [550, 560], [554, 566], [558, 572], 5, INK, 0.9);
  // Soft lid shading above each eye.
  fillEllipse(366, 516, 34, 12, FUR_DARK, 0.2, -0.08);
  fillEllipse(514, 516, 34, 12, FUR_DARK, 0.2, 0.08);

  // ---- nose: small pink triangle, clearly visible, nothing over it.
  fillPoly([[416, 602], [464, 602], [440, 632]], NOSE, 1);
  fillCircle(440, 626, 10, NOSE, 1);
  fillCircle(430, 610, 4.5, NOSE_HI, 0.85);

  // ---- whiskers: fine, light, both sides (drawn before the mouth so
  // the open mouth occludes their inner ends, as a real muzzle would).
  strand([394, 644], [340, 630], [282, 622], [232, 620], 3.5, WHISKER, 0.85);
  strand([396, 660], [344, 658], [290, 660], [240, 666], 3.5, WHISKER, 0.85);
  strand([394, 676], [346, 684], [296, 694], [250, 706], 3.5, WHISKER, 0.8);
  strand([486, 644], [540, 630], [598, 622], [648, 620], 3.5, WHISKER, 0.85);
  strand([484, 660], [536, 658], [590, 660], [640, 666], 3.5, WHISKER, 0.85);
  strand([486, 676], [534, 684], [584, 694], [630, 706], 3.5, WHISKER, 0.8);
  // Whisker root dots.
  fillCircle(394, 644, 3, FUR_DEEP, 0.7);
  fillCircle(396, 660, 3, FUR_DEEP, 0.7);
  fillCircle(486, 644, 3, FUR_DEEP, 0.7);
  fillCircle(484, 660, 3, FUR_DEEP, 0.7);
  // Philtrum line from nose down to the mouth.
  strand([440, 632], [440, 640], [440, 644], [440, 648], 4, [176, 90, 100], 0.9);

  // ---- mouth: wide open yawn, sitting below the nose.
  fillEllipse(440, 712, 60, 72, MOUTH_DARK, 1);
  fillEllipse(440, 712, 54, 66, MOUTH_IN, 1);
  // Tongue, low inside the mouth.
  fillEllipse(440, 740, 37, 25, TONGUE, 1);
  fillEllipse(440, 734, 24, 13, [246, 165, 176], 1);
  // Upper inner shadow of the open mouth.
  fillEllipse(440, 682, 37, 16, MOUTH_DARK, 0.8);

  // ---- front paws: stretched forward over the sill edge.
  fillEllipse(378, 856, 64, 44, FUR_DARK, 1);
  fillEllipse(378, 852, 60, 40, FUR, 1);
  fillEllipse(522, 860, 64, 44, FUR_DARK, 1);
  fillEllipse(522, 856, 60, 40, FUR, 1);
  // Toe lines.
  strand([360, 826], [358, 846], [358, 866], [360, 884], 4, FUR_DARK, 0.6);
  strand([392, 826], [392, 846], [392, 866], [394, 884], 4, FUR_DARK, 0.6);
  strand([504, 830], [502, 850], [502, 870], [504, 888], 4, FUR_DARK, 0.6);
  strand([536, 830], [536, 850], [536, 870], [538, 888], 4, FUR_DARK, 0.6);
  // Paw top light.
  fillEllipse(370, 826, 34, 14, FUR_LIGHT, 0.5, -0.15);
  fillEllipse(514, 830, 34, 14, FUR_LIGHT, 0.5, 0.15);
}

function drawFinishing(): void {
  // Warm morning wash from the upper left.
  radialGlow(220, 140, 700, [255, 226, 160], 0.1);
  // Soft darkening at the very corners (hand-rolled vignette).
  for (let i = 0; i < 4; i++) {
    const cx = i % 2 === 0 ? -40 : W + 40;
    const cy = i < 2 ? -40 : H + 40;
    radialGlow(cx, cy, 420, [96, 64, 40], 0.1);
  }
}

// ------------------------------------------------------------------ PNG
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(): Buffer {
  // Downsample 2x2 -> 1024x1024 RGB.
  const rgb = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const di = (y * W + x) * 3;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const si = ((y * SS + sy) * SW + (x * SS + sx)) * 3;
          r += px[si];
          g += px[si + 1];
          b += px[si + 2];
        }
      }
      const n = SS * SS;
      rgb[di] = Math.round(r / n);
      rgb[di + 1] = Math.round(g / n);
      rgb[di + 2] = Math.round(b / n);
    }
  }

  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------ main
function main(): void {
  drawBackground();
  drawSucculent();
  drawKitten();
  drawFinishing();

  const png = encodePNG();
  try {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    fs.writeFileSync(OUT_PATH, png);
  } catch (err) {
    console.error("failed to write output:", err);
    process.exit(1);
  }
  console.log(`wrote ${OUT_PATH} (${png.length} bytes)`);
}

main();
