/**
 * Ground, water, shore, canopy and letterbox tiles (PRD Appendix B.4).
 *
 * Seamless rules:
 *  - Every tile's outer band (2–3 px) is drawn from noise fields with a 16 px period
 *    shared by all variants, so any two tiles of a family join without seams.
 *  - Variant detail (tufts, clover, litter) stays inside the tile.
 *  - Water ripples are drawn at fixed spots inside each tile, by the same function for
 *    tile-water and the water part of tile-shore, so the animation matches everywhere.
 *  - Shore and canopy shapes come from a corner field (see cornerField) plus 16 px
 *    periodic noise: along a shared edge the shape only depends on the two shared corners.
 */
import { Pix, bayer, type Color } from '../lib/pixel.ts';
import type { FrameCtx } from '../lib/types.ts';
import {
  T, cornerField, edgeDist, hash01, paintFoliage, periodicNoise, smooth, type Clump, type Ramp,
} from './scenery-lib.ts';

// ---------- Grass ----------

const grassGlobal = periodicNoise('grass-global', 4);
const grassFine = periodicNoise('grass-fine', 2);
const variantNoise = new Map<string, (x: number, y: number) => number>();
function vNoise(name: string) {
  let n = variantNoise.get(name);
  if (!n) { n = periodicNoise(name, 4); variantNoise.set(name, n); }
  return n;
}

/** Blend a variant noise into the shared edge noise: edges are identical for every variant. */
function blendedNoise(x: number, y: number, name: string | null, global: (x: number, y: number) => number) {
  // Edges are neutral (plain base color) so tiles join in any arrangement without repeating marks.
  const g = 0.47 + (global(x, y) - 0.5) * 0.15;
  if (!name) return g;
  const w = smooth((edgeDist(x, y) - 1) / 3);
  return g * (1 - w) + vNoise(name)(x, y) * w;
}

interface GroundRamp { base: Color; dark: Color; light: Color; hi: Color }
const MEADOW: GroundRamp = { base: 'grass-2', dark: 'grass-1', light: 'grass-3', hi: 'grass-4' };

function groundColor(x: number, y: number, name: string | null, r: GroundRamp = MEADOW): Color {
  const n = blendedNoise(x, y, name, grassGlobal);
  const f = grassFine(x, y);
  const b = bayer(x, y);
  let c: Color = r.base;
  if (n > 0.62 && b < (n - 0.62) * 1.5) c = r.light;
  if (n < 0.32 && b < (0.32 - n) * 1.2 && f > 0.55) c = r.dark;
  return c;
}

/** Tiny grass tufts: light blades with a dark root. */
const TUFTS: string[][] = [
  ['l.l', '.d.'],
  ['.l.', 'l.l', '.d.'],
  ['l..l', '.ld.'],
  ['.h', 'll', 'd.'],
];

function stampKey(r: GroundRamp): Record<string, Color> {
  return { l: r.light, h: r.hi, d: r.dark };
}

/** Pick spots inside the tile (keeping `margin` px from the edges) without overlap. */
function spots(seed: string, count: number, margin: number, minDist: number, size = 3): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; out.length < count && i < 200; i++) {
    const x = margin + Math.floor(hash01(seed, i, 'x') * (T - 2 * margin - size + 1));
    const y = margin + Math.floor(hash01(seed, i, 'y') * (T - 2 * margin - size + 1));
    if (out.every(([a, b]) => Math.hypot(a - x, b - y) >= minDist)) out.push([x, y]);
  }
  return out;
}

function tinyFlower(p: Pix, x: number, y: number, petal: Color, center: Color) {
  p.set(x + 1, y, petal).set(x, y + 1, petal).set(x + 2, y + 1, petal).set(x + 1, y + 2, petal);
  p.set(x + 1, y + 1, center);
  p.set(x + 1, y + 3, 'grass-1');
}

function grassTile(variant: number): Pix {
  const p = new Pix(T, T);
  const name = `grass-v${variant}`;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, groundColor(x, y, name));
  const key = stampKey(MEADOW);
  const n = [3, 2, 4, 3, 2, 3][variant];
  spots(name + 'tuft', n, 2, 5).forEach(([x, y], i) => p.stamp(TUFTS[Math.floor(hash01(name, i, 't') * TUFTS.length)], x, y, key));
  if (variant === 4) {
    const [[x, y]] = spots(name + 'fl', 1, 3, 0);
    tinyFlower(p, x, y, 'white', 'yellow');
  }
  if (variant === 5) {
    const [[x, y]] = spots(name + 'peb', 1, 4, 0);
    p.set(x, y, 'stone-2').set(x + 1, y, 'stone-1').set(x, y + 1, 'stone-1').set(x + 1, y + 1, 'grass-1');
  }
  return p;
}

// ---------- Clover ----------

function cloverSprig(p: Pix, x: number, y: number) {
  // Three round leaflets around a center, lit from the top-left.
  const leaf = (lx: number, ly: number) => {
    p.set(lx, ly, 'grass-4').set(lx + 1, ly, 'grass-3').set(lx, ly + 1, 'grass-3').set(lx + 1, ly + 1, 'grass-3');
    if (p.get(lx + 1, ly + 2) === 'grass-2' || p.get(lx + 1, ly + 2) === 'grass-3') p.set(lx + 1, ly + 2, 'grass-1');
  };
  leaf(x, y + 1); leaf(x + 3, y + 1); leaf(x + 1, y + 3);
  p.set(x + 2, y + 2, 'grass-1');
}

function cloverTile(variant: number): Pix {
  const p = new Pix(T, T);
  const name = `clover-v${variant}`;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, groundColor(x, y, name));
  const pts = spots(name + 'sprig', variant % 2 ? 2 : 3, 2, 6, 5);
  pts.forEach(([x, y]) => cloverSprig(p, x, y));
  if (variant === 3) {
    const [x, y] = spots(name + 'bloom', 1, 3, 0)[0];
    const petal: Color = 'pink';
    p.set(x + 1, y, petal).set(x, y + 1, petal).set(x + 1, y + 1, 'white').set(x + 2, y + 1, petal).set(x + 1, y + 2, petal);
    p.set(x + 1, y + 3, 'grass-1');
  }
  return p;
}

// ---------- Forest floor ----------

const forestGlobal = periodicNoise('forest-global', 4);

function forestTile(variant: number): Pix {
  const p = new Pix(T, T);
  const name = `forest-v${variant}`;
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    const n = blendedNoise(x, y, name, forestGlobal);
    const b = bayer(x, y);
    let c: Color = 'grass-1';
    if (n < 0.45 && b < (0.45 - n) * 2.6) c = 'grass-0';
    if (n > 0.7 && b < (n - 0.7) * 1.5) c = 'grass-2';
    p.set(x, y, c);
  }
  // Leaf litter and twigs.
  const leaves: Color[][] = [['wood-2', 'wood-1'], ['wood-3', 'wood-2'], ['orange', 'wood-1'], ['grass-3', 'grass-0']];
  spots(name + 'leaf', 3, 2, 4, 2).forEach(([x, y], i) => {
    const [a, b] = leaves[Math.floor(hash01(name, i, 'c') * leaves.length)];
    p.set(x, y, a).set(x + 1, y, b).set(x + 1, y + 1, 'grass-0');
  });
  if (variant === 1 || variant === 3) {
    const [x, y] = spots(name + 'twig', 1, 3, 0, 5)[0];
    p.line(x, y + 1, x + 4, y, 'wood-1');
    p.set(x + 2, y, 'wood-2');
    p.set(x + 1, y + 2, 'grass-0').set(x + 3, y + 1, 'grass-0');
  }
  if (variant === 2) {
    const [x, y] = spots(name + 'peb', 1, 4, 0)[0];
    p.set(x, y, 'stone-2').set(x + 1, y, 'stone-1').set(x, y + 1, 'stone-1').set(x + 1, y + 1, 'stone-0').set(x + 2, y + 1, 'grass-0');
  }
  return p;
}

// ---------- Water ----------

/** Ripple glints at fixed spots inside each water tile; each cycles through 3 shapes with its own phase. */
const GLINTS = [
  { x: 2, y: 2, phase: 0 },
  { x: 9, y: 6, phase: 1 },
  { x: 3, y: 11, phase: 2 },
];
const GLINT_SHAPES: string[][] = [
  ['.22.', '....'],
  ['.32.', '2..2'],
  ['....', '.2..'],
];

function waterBase(): Color { return 'water-1'; }

/** Returns the glint color at a tile pixel for the given frame, or null. */
function glintAt(x: number, y: number, frame: number): Color {
  for (const g of GLINTS) {
    const shape = GLINT_SHAPES[(frame + g.phase) % 3];
    const dy = y - g.y, dx = x - g.x;
    if (dy < 0 || dy >= shape.length || dx < 0 || dx >= 4) continue;
    const ch = shape[dy][dx];
    if (ch === '2') return 'water-2';
    if (ch === '3') return 'water-3';
  }
  return null;
}

function waterTile(frame: number): Pix {
  const p = new Pix(T, T);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) p.set(x, y, glintAt(x, y, frame) ?? waterBase());
  return p;
}

// ---------- Shore (grass ↔ water, corner Wang) ----------

const shoreN1 = periodicNoise('shore-1', 4);
const shoreN2 = periodicNoise('shore-2', 2);

export function shoreIsWater(mask: number, x: number, y: number): boolean {
  const saddle = mask === 6 || mask === 9 ? 0.08 : 0;
  const f = cornerField(mask, x, y) + 0.4 * (shoreN1(x, y) - 0.5) + 0.14 * (shoreN2(x, y) - 0.5) + saddle;
  return f > 0.5;
}

function distToGrass(mask: number, x: number, y: number, max = 4): number {
  let best = max + 1;
  for (let dy = -max; dy <= max; dy++) for (let dx = -max; dx <= max; dx++) {
    const d = Math.hypot(dx, dy);
    if (d >= best) continue;
    if (!shoreIsWater(mask, x + dx, y + dy)) best = d;
  }
  return best;
}

const FOAM_REACH = [1.0, 1.5, 1.0];

function shoreTile(mask: number, frame: number): Pix {
  if (mask === 0) return grassTile(0);
  if (mask === 15) return waterTile(frame);
  const p = new Pix(T, T);
  const W = (x: number, y: number) => shoreIsWater(mask, x, y);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (!W(x, y)) {
      let c = groundColor(x, y, null);
      // Lit grass lip where the bank drops toward the water (water to the south / east / west).
      if (W(x, y + 1)) c = 'grass-3';
      else if (W(x, y - 1)) c = 'grass-1';
      else if (W(x - 1, y) || W(x + 1, y)) c = c === 'grass-3' ? 'grass-3' : 'grass-2';
      p.set(x, y, c);
      continue;
    }
    // Earth bank face (3/4 view): visible below grass that lies north of the water.
    if (!W(x, y - 1)) { p.set(x, y, 'wood-2'); continue; }
    if (!W(x, y - 2)) { p.set(x, y, 'wood-1'); continue; }
    if (!W(x, y - 3)) { p.set(x, y, 'water-0'); continue; }
    const d = distToGrass(mask, x, y);
    let c: Color;
    if (d <= FOAM_REACH[frame] + 0.01) c = (x + y + frame) % 3 === 0 ? 'water-2' : 'water-3';
    else if (d <= 2.3) c = 'water-2';
    else if (d <= 3.3) c = bayer(x, y) < 0.5 ? 'water-2' : waterBase();
    else c = glintAt(x, y, frame) ?? waterBase();
    p.set(x, y, c);
  }
  return p;
}

// ---------- Canopy (forest edge, drawn in front of frogs) ----------

/** Leaf clumps repeating every 16 px; the canopy's lower edge bulges where clumps are. */
const CANOPY_CLUMPS: Clump[] = [
  { x: 4, y: 3, r: 5.5 }, { x: 13, y: 5, r: 5.5 }, { x: 8, y: 9, r: 5.2 },
  { x: 1, y: 12, r: 5.5 }, { x: 14, y: 14, r: 5 }, { x: 9, y: 16, r: 4.5 },
];
const CANOPY_RAMP: Ramp = { dark: 'grass-0', shade: 'grass-1', mid: 'grass-2', light: 'grass-3', hi: 'grass-4' };

function clumpHeight(x: number, y: number): number {
  let h = 0;
  for (const c of CANOPY_CLUMPS) for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
    const dx = x + 0.5 - (c.x + ox), dy = y + 0.5 - (c.y + oy);
    h = Math.max(h, 1 - (dx * dx + dy * dy) / (c.r * c.r));
  }
  return h;
}

export function canopyAt(mask: number, x: number, y: number): boolean {
  if (mask === 0) return false;
  const saddle = mask === 6 || mask === 9 ? 0.06 : 0;
  return cornerField(mask, x, y) + 0.45 * (clumpHeight(x, y) - 0.35) + saddle > 0.5;
}

function canopyTile(mask: number): Pix {
  const p = new Pix(T, T);
  if (mask === 0) return p;
  const C = (x: number, y: number) => canopyAt(mask, x, y);
  paintFoliage(p, CANOPY_CLUMPS, CANOPY_RAMP, { wrap: T, seed: 'canopy', only: C });
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
    if (C(x, y)) {
      // Shaded underside along the lower edge.
      if (!C(x, y + 1)) p.set(x, y, 'grass-0');
      else if (!C(x, y + 2) && p.get(x, y) !== 'grass-4') p.set(x, y, 'grass-1');
    } else if (C(x, y - 1) || C(x, y - 2)) {
      p.set(x, y, 'shadow'); // the canopy's shade on the ground just below it
    }
  }
  return p;
}

// ---------- Letterbox (dark forest beyond the picture) ----------

const LETTER_CLUMPS: Clump[] = [
  { x: 12, y: 1, r: 4 }, { x: 4, y: 2, r: 5 }, { x: 9, y: 7, r: 3.5 }, { x: 15, y: 8, r: 4.5 },
  { x: 2, y: 10, r: 4 }, { x: 11, y: 13, r: 5 }, { x: 5, y: 15, r: 3.5 },
];
const LETTER_RAMP: Ramp = { dark: 'ink', shade: 'grass-0', mid: 'grass-0', light: 'grass-1', hi: 'grass-1' };

function letterboxTile(): Pix {
  const p = new Pix(T, T);
  paintFoliage(p, LETTER_CLUMPS, LETTER_RAMP, { wrap: T, seed: 'letterbox', jitter: 1.2 });
  // Gaps between clumps: deep shade, darkest right under a clump.
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (p.get(x, y) === null) p.set(x, y, bayer(x, y) < 0.5 ? 'ink' : 'grass-0');
  return p;
}

export const tileGenerators = {
  'tile-grass': (c: FrameCtx) => grassTile(Number(c.variant)),
  'tile-clover': (c: FrameCtx) => cloverTile(Number(c.variant)),
  'tile-forest-floor': (c: FrameCtx) => forestTile(Number(c.variant)),
  'tile-water': (c: FrameCtx) => waterTile(c.frame),
  'tile-shore': (c: FrameCtx) => shoreTile(Number(c.variant), c.frame),
  'tile-canopy': (c: FrameCtx) => canopyTile(Number(c.variant)),
  letterbox: () => letterboxTile(),
};
