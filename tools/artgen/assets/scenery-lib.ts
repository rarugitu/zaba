/**
 * Shared helpers for the scenery generators (tiles and props).
 * Everything is deterministic and uses palette color names only.
 */
import { Pix, bayer, hashSeed, rng, valueNoise, type Color } from '../lib/pixel.ts';

export const T = 16;

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/** Noise with a 16 px period (so it tiles across every 16×16 tile in any arrangement). */
export function periodicNoise(name: string, cell = 4): (x: number, y: number) => number {
  const period = T / cell;
  const n = valueNoise(hashSeed('scenery', name), period);
  return (x, y) => n(x / cell, y / cell);
}

/** Small integer hash in [0,1) for per-pixel speckles. */
export function hash01(...parts: (string | number)[]): number {
  return rng(hashSeed(...parts))();
}

/**
 * Corner-based Wang field for a 16×16 tile, in [0,1] (1 = the "set" terrain).
 * Bits: 1 top-left, 2 top-right, 4 bottom-left, 8 bottom-right.
 * Smoothstep weights make the field flat near each edge, so along a shared edge
 * the value only depends on that edge's two corners (seamless joins), and pixels
 * just outside the tile can be read with clamped coordinates.
 */
export function cornerField(mask: number, x: number, y: number): number {
  const u = smooth((x + 0.5) / T), v = smooth((y + 0.5) / T);
  const tl = mask & 1, tr = (mask >> 1) & 1, bl = (mask >> 2) & 1, br = (mask >> 3) & 1;
  return (1 - u) * (1 - v) * tl + u * (1 - v) * tr + (1 - u) * v * bl + u * v * br;
}

/** Distance (in px) from a tile pixel to the nearest tile edge. */
export const edgeDist = (x: number, y: number) => Math.min(x, y, T - 1 - x, T - 1 - y);

// ---------- Foliage (canopy, bushes, letterbox) ----------

export interface Clump { x: number; y: number; r: number }
export interface Ramp { dark: Color; shade: Color; mid: Color; light: Color; hi: Color }

export const LEAF: Ramp = { dark: 'grass-0', shade: 'grass-1', mid: 'grass-2', light: 'grass-3', hi: 'grass-4' };
export const FOREST: Ramp = { dark: 'grass-0', shade: 'grass-0', mid: 'grass-1', light: 'grass-2', hi: 'grass-3' };

/**
 * Which clump owns a pixel: the front-most (last in the list) whose disc covers it.
 * With `wrap`, clumps repeat every `wrap` px in both directions (seamless tiles).
 */
export function clumpAt(clumps: Clump[], x: number, y: number, wrap = 0, edgeJitter?: (x: number, y: number) => number) {
  const offs = wrap ? [-wrap, 0, wrap] : [0];
  let best = -1, bx = 0, by = 0, br = 1;
  for (let i = 0; i < clumps.length; i++) {
    const c = clumps[i];
    for (const ox of offs) for (const oy of offs) {
      const dx = x + 0.5 - (c.x + ox), dy = y + 0.5 - (c.y + oy);
      const r = c.r + (edgeJitter ? edgeJitter(x, y) : 0);
      if (dx * dx + dy * dy <= r * r) { best = i; bx = c.x + ox; by = c.y + oy; br = c.r; }
    }
  }
  return best < 0 ? null : { i: best, nx: (x + 0.5 - bx) / br, ny: (y + 0.5 - by) / br };
}

/**
 * Paint leafy clumps lit from the top-left. Pixels behind a nearer clump get its shadow.
 * `only` limits painting to a mask (used by canopy tiles).
 */
export function paintFoliage(p: Pix, clumps: Clump[], ramp: Ramp, opts: {
  wrap?: number; only?: (x: number, y: number) => boolean; seed: string; jitter?: number; underside?: boolean;
}) {
  const jit = periodicNoise(opts.seed + '-jit', 2);
  const edgeJitter = opts.jitter ? (x: number, y: number) => (jit(x, y) - 0.5) * opts.jitter! : undefined;
  const owner = (x: number, y: number) => clumpAt(clumps, x, y, opts.wrap ?? 0, edgeJitter);
  const speck = periodicNoise(opts.seed + '-speck', 2);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (opts.only && !opts.only(x, y)) continue;
    const o = owner(x, y);
    if (!o) continue;
    const { nx, ny } = o;
    const lit = -(nx * 0.6 + ny * 0.8);
    const d = Math.sqrt(nx * nx + ny * ny);
    let c: Color = ramp.mid;
    if (d > 0.5 && lit > 0.25) c = ramp.light;
    if (d > 0.72 && lit > 0.55) c = ramp.hi;
    if (d > 0.55 && lit < -0.15) c = ramp.shade;
    if (d > 0.82 && lit < -0.45) c = ramp.dark;
    // Leaf speckles: small lighter marks in the lit half, darker ones in the shaded half.
    const s = speck(x * 1.7, y * 1.3);
    if (c === ramp.mid && s > 0.72 && lit > -0.2 && bayer(x, y) < 0.4) c = ramp.light;
    if (c === ramp.mid && s < 0.28 && bayer(x, y) < 0.4) c = ramp.shade;
    // Contact shadow: a nearer clump just up-left of this pixel.
    const n1 = owner(x - 1, y - 1), n2 = owner(x, y - 2);
    if ((n1 && n1.i > o.i) || (n2 && n2.i > o.i && n2.ny > 0.6)) c = c === ramp.light || c === ramp.hi ? ramp.mid : ramp.shade;
    p.set(x, y, c);
  }
  if (opts.underside) {
    // Underside: the bottom rows of the foliage mass are darker (3/4 view).
    const src = p.clone();
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      if (src.get(x, y) === null) continue;
      if (src.get(x, y + 1) === null) p.set(x, y, ramp.dark);
      else if (src.get(x, y + 2) === null && src.get(x, y) !== ramp.hi) p.set(x, y, ramp.shade);
    }
  }
}

/** Soft ground shadow ellipse using the see-through shadow tone. */
export function groundShadow(p: Pix, cx: number, cy: number, rx: number, ry: number) {
  p.ellipse(cx, cy, rx, ry, 'shadow', (x, y) => p.get(x, y) === null);
}

/** Draw a tapered blade from (x0, y0) going up `h` px, leaning `lean` px at the tip (quadratic bend). */
export function blade(p: Pix, x0: number, y0: number, h: number, lean: number, colors: { left: Color; right: Color; tip: Color }, wide = true) {
  for (let t = 0; t <= h; t++) {
    const k = t / h;
    const x = Math.round(x0 + lean * k * k);
    const y = y0 - t;
    if (k > 0.82) p.set(x, y, colors.tip);
    else {
      p.set(x, y, colors.left);
      if (wide && k < 0.5) p.set(x + 1, y, colors.right);
    }
  }
}
