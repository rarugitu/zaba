/**
 * Tiny palette-based pixel canvas used by every art generator.
 * Pixels hold palette color NAMES (see art/palette.json) or null (transparent).
 * Special names: 'frog-dark' | 'frog-mid' | 'frog-light' (player swap slots, AT-06) and 'shadow' (35% ink).
 */

export type Color = string | null;

export const FROG_SLOTS = ['frog-dark', 'frog-mid', 'frog-light'] as const;

export class Pix {
  readonly w: number;
  readonly h: number;
  readonly data: Color[];

  constructor(w: number, h: number, fill: Color = null) {
    this.w = w;
    this.h = h;
    this.data = new Array(w * h).fill(fill);
  }

  clone(): Pix {
    const p = new Pix(this.w, this.h);
    for (let i = 0; i < this.data.length; i++) p.data[i] = this.data[i];
    return p;
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x: number, y: number): Color {
    x = Math.round(x); y = Math.round(y);
    return this.inside(x, y) ? this.data[y * this.w + x] : null;
  }

  /** Set a pixel; silently ignores pixels outside the canvas. */
  set(x: number, y: number, c: Color): this {
    x = Math.round(x); y = Math.round(y);
    if (this.inside(x, y)) this.data[y * this.w + x] = c;
    return this;
  }

  /** Set only if the pixel is currently opaque (paint "on top of" a shape). */
  paint(x: number, y: number, c: Color): this {
    if (this.get(x, y) !== null) this.set(x, y, c);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, c: Color): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }

  /** Filled ellipse; cx/cy may be fractional (e.g. 11.5 for even widths). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Color, only?: (x: number, y: number) => boolean): this {
    if (rx <= 0 || ry <= 0) return this;
    const x0 = Math.floor(cx - rx - 1), x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1), y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - (cx + 0.5)) / rx;
        const dy = (y + 0.5 - (cy + 0.5)) / ry;
        if (dx * dx + dy * dy <= 1.0 && (!only || only(x, y))) this.set(x, y, c);
      }
    }
    return this;
  }

  /** Ellipse painted only over already-opaque pixels. */
  ellipseOn(cx: number, cy: number, rx: number, ry: number, c: Color): this {
    return this.ellipse(cx, cy, rx, ry, c, (x, y) => this.get(x, y) !== null);
  }

  /** Ellipse outline (1px ring). */
  ring(cx: number, cy: number, rx: number, ry: number, c: Color): this {
    const tmp = new Pix(this.w, this.h);
    tmp.ellipse(cx, cy, rx, ry, 'x');
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (tmp.get(x, y) === null) continue;
      if (tmp.get(x + 1, y) === null || tmp.get(x - 1, y) === null || tmp.get(x, y + 1) === null || tmp.get(x, y - 1) === null) this.set(x, y, c);
    }
    return this;
  }

  /** Bresenham line. */
  line(x0: number, y0: number, x1: number, y1: number, c: Color): this {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return this;
  }

  /**
   * Add a 1px outline around opaque pixels (4-neighborhood), drawn outside the shape.
   * Pixels whose color is in `skip` (e.g. 'shadow') neither get nor cause an outline.
   */
  outline(c: Color = 'ink', skip: Color[] = ['shadow']): this {
    const src = this.clone();
    const solid = (x: number, y: number) => {
      const v = src.get(x, y);
      return v !== null && !skip.includes(v);
    };
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (src.get(x, y) !== null) continue;
      if (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1)) this.set(x, y, c);
    }
    return this;
  }

  /** Copy another canvas onto this one (transparent pixels skipped). */
  blit(src: Pix, dx: number, dy: number, opts: { flipX?: boolean; only?: Color[] } = {}): this {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const sx = opts.flipX ? src.w - 1 - x : x;
      const v = src.get(sx, y);
      if (v === null) continue;
      if (opts.only && !opts.only.includes(v)) continue;
      this.set(dx + x, dy + y, v);
    }
    return this;
  }

  flipX(): Pix {
    const p = new Pix(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) p.set(this.w - 1 - x, y, this.get(x, y));
    return p;
  }

  /** Replace colors by name. */
  swap(map: Record<string, string>): Pix {
    const p = this.clone();
    for (let i = 0; i < p.data.length; i++) {
      const v = p.data[i];
      if (v !== null && map[v] !== undefined) p.data[i] = map[v];
    }
    return p;
  }

  /**
   * Stamp a text pixel grid. Each string is one row; characters map to colors via `key`.
   * '.' and ' ' are transparent unless mapped.
   */
  stamp(rows: string[], x: number, y: number, key: Record<string, Color>, flipX = false): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const ch = flipX ? row[row.length - 1 - i] : row[i];
        if (!(ch in key)) continue;
        const c = key[ch];
        if (c !== undefined) this.set(x + i, y + j, c);
      }
    });
    return this;
  }

  /** Bounding box of opaque pixels, or null if empty. */
  bounds(): { x0: number; y0: number; x1: number; y1: number } | null {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y) === null) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    return x0 === Infinity ? null : { x0, y0, x1, y1 };
  }

  /** Shift every pixel (used for squash/bob without runtime transforms). */
  shifted(dx: number, dy: number): Pix {
    const p = new Pix(this.w, this.h);
    p.blit(this, dx, dy);
    return p;
  }
}

/** Deterministic PRNG (mulberry32). Every generator must use this, never Math.random (AG-01). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable string hash for seeding per asset/variant/frame. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const ch of parts.join('|')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth 2D value noise in [0,1], tileable with the given period. */
export function valueNoise(seed: number, period: number) {
  const r = rng(seed);
  const grid: number[] = Array.from({ length: period * period }, () => r());
  const at = (x: number, y: number) => grid[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = smooth(x - x0), fy = smooth(y - y0);
    const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  };
}

/** Ordered 4×4 Bayer threshold in [0,1) for dithering. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)] / 16;
