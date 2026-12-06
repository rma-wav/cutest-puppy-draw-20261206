// cutest-puppy-draw-20261206 — "Draw the Cutest Puppy" (make.fun).
//
// A program that draws ONE cute puppy image, entirely from code, and writes
// it to /output/entry.png (1024x1024 PNG, well under the 1 MiB gate).
//
// Node 22, standard library only, no network, no dependencies, no
// randomness, no timestamps: every run draws the exact same bytes.
//
// How it works: a tiny software rasterizer paints shapes (ellipses, rounded
// rects, polygons, capsules, arcs) onto a 2x supersampled RGB canvas, which
// is downsampled for smooth edges and encoded as a PNG with node:zlib.
//
// Run locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join } from 'node:path';

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

const W = 1024;
const H = 1024;
const SS = 2; // supersample factor: paint at 2048x2048, downsample to 1024.
const SW = W * SS;
const SH = H * SS;

// RGB buffer, row-major, no alpha channel (the picture is fully opaque).
const px = new Uint8Array(SW * SH * 3);

type RGB = [number, number, number];

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Fill the whole canvas with one colour. */
function fillAll(c: RGB): void {
  for (let i = 0; i < SW * SH; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}

/** Paint one supersampled pixel, alpha-blending over what is already there. */
function setPx(x: number, y: number, c: RGB, a = 1): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  const i = (y * SW + x) * 3;
  if (a >= 1) {
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
  } else {
    px[i] = clamp255(Math.round(px[i] * (1 - a) + c[0] * a));
    px[i + 1] = clamp255(Math.round(px[i + 1] * (1 - a) + c[1] * a));
    px[i + 2] = clamp255(Math.round(px[i + 2] * (1 - a) + c[2] * a));
  }
}

/** Blend two colours: result = fg over bg at opacity a (0..1). */
function over(fg: RGB, bg: RGB, a: number): RGB {
  return [
    clamp255(Math.round(bg[0] * (1 - a) + fg[0] * a)),
    clamp255(Math.round(bg[1] * (1 - a) + fg[1] * a)),
    clamp255(Math.round(bg[2] * (1 - a) + fg[2] * a)),
  ];
}

/** Linear interpolation between two colours. */
function lerp(c1: RGB, c2: RGB, t: number): RGB {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t),
  ];
}

// ---------------------------------------------------------------------------
// Shapes (coordinates are in final 1024x1024 space; scaled by SS inside)
// ---------------------------------------------------------------------------

/** Filled ellipse, optionally rotated by `rot` radians. */
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1, rot = 0): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const x0 = Math.max(0, Math.floor((cx - rx - ry) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + rx + ry) * SS));
  const y0 = Math.max(0, Math.floor((cy - rx - ry) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + rx + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      // Un-rotate the point, then test the axis-aligned ellipse equation.
      const ux = dx * cos + dy * sin;
      const uy = -dx * sin + dy * cos;
      const v = (ux * ux) / (rx * rx) + (uy * uy) / (ry * ry);
      if (v <= 1) setPx(x, y, c, a);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  ellipse(cx, cy, r, r, c, a);
}

/** Ellipse outline: ring between outer and inner radii. */
function ellipseRing(cx: number, cy: number, rx: number, ry: number, w: number, c: RGB, a = 1, rot = 0): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const x0 = Math.max(0, Math.floor((cx - rx - ry) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + rx + ry) * SS));
  const y0 = Math.max(0, Math.floor((cy - rx - ry) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + rx + ry) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const ux = dx * cos + dy * sin;
      const uy = -dx * sin + dy * cos;
      const v = (ux * ux) / (rx * rx) + (uy * uy) / (ry * ry);
      const v2 = (ux * ux) / ((rx - w) * (rx - w)) + (uy * uy) / ((ry - w) * (ry - w));
      if (v <= 1 && v2 > 1) setPx(x, y, c, a);
    }
  }
}

/** Filled rounded rectangle. */
function roundRect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(x * SS));
  const x1 = Math.min(SW - 1, Math.ceil((x + w) * SS));
  const y0 = Math.max(0, Math.floor(y * SS));
  const y1 = Math.min(SH - 1, Math.ceil((y + h) * SS));
  for (let py = y0; py <= y1; py++) {
    for (let pxx = x0; pxx <= x1; pxx++) {
      const fx = (pxx + 0.5) / SS;
      const fy = (py + 0.5) / SS;
      // Distance to the inner rectangle; inside when within the corner radius.
      const qx = Math.max(x + r - fx, 0, fx - (x + w - r));
      const qy = Math.max(y + r - fy, 0, fy - (y + h - r));
      if (qx * qx + qy * qy <= r * r) setPx(pxx, py, c, a);
    }
  }
}

/** Filled polygon (even-odd scanline fill). Points are [x, y] in 1024 space. */
function poly(points: Array<[number, number]>, c: RGB, a = 1): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys) * SS));
  const y1 = Math.min(SH - 1, Math.ceil(Math.max(...ys) * SS));
  const x0 = Math.max(0, Math.floor(Math.min(...xs) * SS));
  const x1 = Math.min(SW - 1, Math.ceil(Math.max(...xs) * SS));
  for (let y = y0; y <= y1; y++) {
    const fy = (y + 0.5) / SS;
    const nodes: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1p, y1p] = points[i]!;
      const [x2p, y2p] = points[(i + 1) % points.length]!;
      if ((y1p <= fy && y2p > fy) || (y2p <= fy && y1p > fy)) {
        nodes.push(x1p + ((fy - y1p) / (y2p - y1p)) * (x2p - x1p));
      }
    }
    nodes.sort((p, q) => p - q);
    for (let k = 0; k + 1 < nodes.length; k += 2) {
      const xa = Math.max(x0, Math.ceil(nodes[k]! * SS));
      const xb = Math.min(x1, Math.floor(nodes[k + 1]! * SS));
      for (let x = xa; x <= xb; x++) setPx(x, y, c, a);
    }
  }
}

/** Thick line with round caps, drawn as a capsule (a rotated rect + 2 discs). */
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, a = 1): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    circle(x1, y1, w / 2, c, a);
    return;
  }
  const rot = Math.atan2(dy, dx);
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  ellipse(cx, cy, len / 2 + w / 2, w / 2, c, a, rot);
}

/** Arc stroke: part of an ellipse ring between angles a0..a1 (radians). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, w: number, c: RGB, a = 1): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * Math.max(rx, ry) / 4));
  let px0 = cx + rx * Math.cos(a0);
  let py0 = cy + ry * Math.sin(a0);
  for (let i = 1; i <= steps; i++) {
    const t = a0 + ((a1 - a0) * i) / steps;
    const px1 = cx + rx * Math.cos(t);
    const py1 = cy + ry * Math.sin(t);
    capsule(px0, py0, px1, py1, w, c, a);
    px0 = px1;
    py0 = py1;
  }
}

/** A small heart, centred at (cx, cy), of overall size s. */
function heart(cx: number, cy: number, s: number, c: RGB, a = 1): void {
  const u = s / 16;
  circle(cx - 4.4 * u, cy - 2.2 * u, 4.6 * u, c, a);
  circle(cx + 4.4 * u, cy - 2.2 * u, 4.6 * u, c, a);
  poly(
    [
      [cx - 8.4 * u, cy - 0.6 * u],
      [cx + 8.4 * u, cy - 0.6 * u],
      [cx, cy + 8.6 * u],
    ],
    c,
    a,
  );
}

// ---------------------------------------------------------------------------
// Downsample + PNG encode (colour type 2, RGB, filter 0 per row)
// ---------------------------------------------------------------------------

function downsample(): Uint8Array {
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * SW + (x * SS + sx)) * 3;
          r += px[i]!;
          g += px[i + 1]!;
          b += px[i + 2]!;
        }
      }
      const o = (y * W + x) * 3;
      const n = SS * SS;
      out[o] = Math.round(r / n);
      out[o + 1] = Math.round(g / n);
      out[o + 2] = Math.round(b / n);
    }
  }
  return out;
}

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(rgb: Uint8Array): Buffer {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([Buffer.from(sig), Buffer.from(chunk('IHDR', ihdr)), Buffer.from(chunk('IDAT', idat)), Buffer.from(chunk('IEND', new Uint8Array(0)))]);
}

// ---------------------------------------------------------------------------
// The puppy (part 2, appended below)
// ---------------------------------------------------------------------------

// Palette — warm golden puppy on a soft cream morning.
const FUR: RGB = [240, 178, 107]; // golden tan
const FUR_DARK: RGB = [176, 118, 62]; // floppy-ear brown
const FUR_DEEP: RGB = [143, 90, 43]; // ear shadow brown
const CREAM: RGB = [255, 243, 220]; // muzzle, belly, paws
const BLUSH: RGB = [247, 168, 160];
const NOSE: RGB = [74, 46, 34];
const EYE: RGB = [46, 31, 22];
const TONGUE: RGB = [242, 139, 155];
const TONGUE_DARK: RGB = [214, 105, 122];
const BOW: RGB = [232, 93, 117];
const BOW_DARK: RGB = [205, 62, 88];
const BG_TOP: RGB = [255, 248, 236];
const BG_BOTTOM: RGB = [255, 231, 199];
const RUG: RGB = [249, 216, 206];
const HEART_C: RGB = [244, 154, 165];
const SUN: RGB = [255, 217, 122];

/** Fill an axis-aligned rectangle (1024 space) with a colour. */
function fillRect(x: number, y: number, w: number, h: number, c: RGB, a = 1): void {
  const x0 = Math.max(0, Math.floor(x * SS));
  const x1 = Math.min(SW - 1, Math.ceil((x + w) * SS));
  const y0 = Math.max(0, Math.floor(y * SS));
  const y1 = Math.min(SH - 1, Math.ceil((y + h) * SS));
  for (let py = y0; py <= y1; py++) {
    for (let pxx = x0; pxx <= x1; pxx++) setPx(pxx, py, c, a);
  }
}

function draw(): void {
  // ---- Background: warm vertical gradient + soft glow behind the puppy. ----
  for (let y = 0; y < H; y++) {
    const c = lerp(BG_TOP, BG_BOTTOM, y / (H - 1));
    fillRect(0, y, W, 1, c);
  }
  circle(512, 480, 430, [255, 239, 214], 0.55); // halo glow
  circle(512, 480, 340, [255, 243, 224], 0.5);

  // ---- Faint polka dots, fixed positions (deterministic). ----
  const dots: Array<[number, number, number]> = [
    [120, 180, 16], [880, 150, 14], [930, 420, 18], [90, 470, 15],
    [180, 760, 14], [860, 760, 16], [700, 120, 12], [320, 110, 13],
    [70, 660, 12], [950, 620, 13],
  ];
  for (const [x, y, r] of dots) circle(x, y, r, [255, 255, 255], 0.4);

  // ---- Little sun, top left. ----
  circle(150, 150, 52, SUN, 0.9);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    capsule(150 + 66 * Math.cos(a), 150 + 66 * Math.sin(a), 150 + 88 * Math.cos(a), 150 + 88 * Math.sin(a), 9, SUN, 0.85);
  }
  circle(150, 150, 40, [255, 228, 150], 0.9);

  // ---- Floating hearts. ----
  heart(858, 268, 52, HEART_C, 0.95);
  heart(168, 300, 40, HEART_C, 0.9);
  heart(896, 540, 30, HEART_C, 0.85);
  heart(120, 560, 26, HEART_C, 0.8);

  // ---- Rug + soft ground shadow. ----
  ellipse(512, 905, 335, 72, RUG);
  ellipseRing(512, 905, 335, 72, 5, [238, 190, 178], 0.8);
  ellipse(512, 928, 255, 30, [120, 70, 40], 0.12);

  // ---- Tail, wagging low behind the body at ground level. ----
  capsule(688, 862, 766, 884, 46, FUR);
  capsule(766, 884, 826, 838, 44, FUR);
  circle(830, 830, 28, CREAM); // fluffy tail tip

  // ---- Body: sitting puppy, front view. ----
  ellipse(512, 800, 212, 152, FUR);
  ellipse(512, 828, 132, 108, CREAM); // belly

  // ---- Floppy ears (behind the head). ----
  ellipse(252, 500, 92, 178, FUR_DARK, 1, 0.42);
  ellipse(772, 500, 92, 178, FUR_DARK, 1, -0.42);
  ellipse(262, 520, 58, 128, FUR_DEEP, 1, 0.42);
  ellipse(762, 520, 58, 128, FUR_DEEP, 1, -0.42);

  // ---- Head: one big round puppy face. ----
  circle(512, 470, 292, FUR);
  // Forehead tuft.
  poly([[482, 196], [512, 150], [542, 196]], FUR);
  poly([[452, 210], [478, 168], [506, 208]], FUR);
  poly([[518, 208], [546, 168], [572, 210]], FUR);

  // ---- Little bow on top of the head. ----
  poly([[648, 218], [596, 186], [596, 250]], BOW);
  poly([[648, 218], [700, 186], [700, 250]], BOW);
  circle(648, 218, 20, BOW_DARK);
  circle(648, 218, 10, BOW);

  // ---- Cream muzzle. ----
  ellipse(512, 592, 168, 112, CREAM);

  // ---- Big round eyes with glossy highlights. ----
  for (const ex of [404, 620]) {
    circle(ex, 448, 60, EYE);
    circle(ex - 18, 428, 20, [255, 255, 255]);
    circle(ex + 16, 468, 9, [255, 255, 255], 0.9);
    // Tiny lashes at the outer top corner.
    capsule(ex - 52, 398, ex - 66, 382, 7, EYE);
    capsule(ex - 38, 390, ex - 46, 370, 7, EYE);
  }
  // Raised happy eyebrows.
  arc(404, 400, 52, 30, Math.PI * 1.15, Math.PI * 1.85, 9, FUR_DARK);
  arc(620, 400, 52, 30, Math.PI * 1.15, Math.PI * 1.85, 9, FUR_DARK);

  // ---- Blush cheeks. ----
  ellipse(322, 566, 46, 28, BLUSH, 0.55);
  ellipse(702, 566, 46, 28, BLUSH, 0.55);

  // ---- Nose: soft rounded triangle with a shine. ----
  poly([[470, 530], [554, 530], [512, 578]], NOSE);
  circle(472, 532, 14, NOSE);
  circle(552, 532, 14, NOSE);
  circle(512, 576, 12, NOSE);
  ellipse(496, 540, 12, 7, [255, 255, 255], 0.85, -0.5);

  // ---- Tongue, sticking out happily below the mouth. ----
  ellipse(512, 650, 38, 50, TONGUE);
  roundRect(474, 618, 76, 62, 34, TONGUE);
  capsule(512, 632, 512, 678, 6, TONGUE_DARK, 0.8);

  // ---- Mouth: a little "w" above the tongue. ----
  arc(478, 578, 34, 26, Math.PI * 0.08, Math.PI * 0.92, 8, NOSE);
  arc(546, 578, 34, 26, Math.PI * 0.08, Math.PI * 0.92, 8, NOSE);

  // ---- Freckles + whiskers on the muzzle. ----
  for (const [fx, fy] of [[392, 600], [408, 622], [632, 600], [616, 622]] as Array<[number, number]>) {
    circle(fx, fy, 4, FUR_DARK, 0.5);
  }
  for (const s of [-1, 1]) {
    capsule(512 + s * 150, 596, 512 + s * 215, 578, 4, [255, 255, 255], 0.55);
    capsule(512 + s * 150, 616, 512 + s * 218, 616, 4, [255, 255, 255], 0.55);
    capsule(512 + s * 150, 636, 512 + s * 215, 654, 4, [255, 255, 255], 0.55);
  }

  // ---- Front paws with toe lines. ----
  ellipse(428, 906, 64, 44, CREAM);
  ellipse(596, 906, 64, 44, CREAM);
  for (const px0 of [404, 428, 572, 596]) {
    capsule(px0, 884, px0, 912, 5, FUR_DARK, 0.55);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main(): void {
  draw();
  const rgb = downsample();
  const png = encodePng(rgb);
  if (png.length > 1048576) {
    console.error(`entry.png is ${png.length} bytes (max 1048576)`);
    process.exit(1);
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  const dest = join(outDir, 'entry.png');
  writeFileSync(dest, png);
  console.log(`wrote ${dest} (${png.length} bytes, ${W}x${H})`);
}

main();
