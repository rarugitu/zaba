/** Small drawing helpers shared by the UI generators (ui*.ts). */
import { Pix, type Color } from '../lib/pixel.ts';

/** Filled disc of integer diameter d whose bounding box starts at (x0, y0). */
export function disc(p: Pix, x0: number, y0: number, d: number, c: Color): Pix {
  p.ellipse(x0 + (d - 1) / 2, y0 + (d - 1) / 2, d / 2, d / 2, c);
  return p;
}

/** Filled ellipse inside the box (x0, y0, w, h). */
export function oval(p: Pix, x0: number, y0: number, w: number, h: number, c: Color, only?: (x: number, y: number) => boolean): Pix {
  p.ellipse(x0 + (w - 1) / 2, y0 + (h - 1) / 2, w / 2, h / 2, c, only);
  return p;
}

/** Inset distance of a pixel inside a rounded rectangle (negative = outside). */
export function rrDist(x: number, y: number, x0: number, y0: number, w: number, h: number, r: number): number {
  const px = x - x0 + 0.5, py = y - y0 + 0.5;
  const ax = px < r ? r - px : px > w - r ? px - (w - r) : 0;
  const ay = py < r ? r - py : py > h - r ? py - (h - r) : 0;
  if (ax > 0 && ay > 0) return r - Math.hypot(ax, ay);
  return Math.min(px, w - px, py, h - py);
}

/** Filled rounded rectangle. */
export function rrect(p: Pix, x0: number, y0: number, w: number, h: number, r: number, c: Color): Pix {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (rrDist(x, y, x0, y0, w, h, r) > 0) p.set(x, y, c);
  }
  return p;
}

/** Thick line drawn by stamping a disc of diameter d along it. */
export function brush(p: Pix, x0: number, y0: number, x1: number, y1: number, d: number, c: Color): Pix {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
    p.ellipse(cx, cy, d / 2, d / 2, c);
  }
  return p;
}

/**
 * Light from the top-left: pixels of color `c` whose upper or left neighbor is not `c` (and not another
 * protected color) get `light`; pixels whose lower or right neighbor is not `c` get `dark`.
 */
export function shade(p: Pix, c: Color, light: Color | null, dark: Color | null, opts: { leftLight?: boolean; rightDark?: boolean } = {}): Pix {
  const src = p.clone();
  const out = (x: number, y: number) => src.get(x, y) === null;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (src.get(x, y) !== c) continue;
    if (dark && (out(x, y + 1) || (opts.rightDark !== false && out(x + 1, y)))) p.set(x, y, dark);
    else if (light && (out(x, y - 1) || (opts.leftLight !== false && out(x - 1, y)))) p.set(x, y, light);
  }
  return p;
}

/** Stamp rows with a key, centered on (cx, cy). */
export function stampC(p: Pix, rows: string[], cx: number, cy: number, key: Record<string, Color>): Pix {
  const w = Math.max(...rows.map((r) => r.length));
  return p.stamp(rows, Math.round(cx - (w - 1) / 2), Math.round(cy - (rows.length - 1) / 2), key);
}

/** Player body ramps (dark, mid, light), Appendix E swap table. */
export const PLAYER_RAMP: Record<string, [string, string, string]> = {
  p1: ['p1-dark', 'p1-mid', 'p1-light'],
  p2: ['p2-dark', 'p2-mid', 'p2-light'],
  p3: ['p3-dark', 'orange', 'p3-light'],
  p4: ['p4-dark', 'purple', 'lilac'],
};

/**
 * A friendly frog head seen from the front, w×h including its ink outline, drawn at (x0, y0).
 * Works from about 10×8 up. `sleep` draws closed eyes.
 */
export function frogHead(p: Pix, x0: number, y0: number, w: number, h: number, ramp: [string, string, string], opts: { sleep?: boolean; blush?: boolean } = {}): Pix {
  const [dk, md, lt] = ramp;
  const q = new Pix(w, h);
  const iw = w - 2, ih = h - 2; // inside the outline
  const eyeD = Math.max(4, Math.round(iw * 0.42));
  const faceTop = 1 + Math.round(eyeD * 0.55);
  // Face
  oval(q, 1, faceTop, iw, ih - faceTop + 1, md);
  // Eye bumps
  disc(q, 1, 1, eyeD, md);
  disc(q, w - 1 - eyeD, 1, eyeD, md);
  shade(q, md, lt, dk);
  // Eyes
  const ey = 1 + Math.floor((eyeD - 1) / 2);
  const exL = 1 + Math.floor((eyeD - 1) / 2), exR = w - 2 - Math.floor((eyeD - 1) / 2) - (eyeD % 2 === 0 ? 1 : 0);
  for (const ex of [exL, exR]) {
    if (opts.sleep) {
      q.set(ex - 1, ey, 'ink').set(ex, ey + 1, 'ink').set(ex + 1, ey, 'ink');
      if (eyeD < 5) q.set(ex + 1, ey, md);
    } else if (eyeD >= 6) {
      disc(q, ex - 1, ey - 1, 3, 'white');
      q.set(ex, ey, 'ink').set(ex + 1, ey, 'ink').set(ex, ey + 1, 'ink').set(ex + 1, ey + 1, 'ink');
      q.set(ex, ey, 'white');
    } else {
      q.set(ex, ey, 'white').set(ex, ey + 1, 'ink').set(ex + 1, ey, 'ink').set(ex + 1, ey + 1, 'ink');
      if (eyeD < 5) { q.set(ex + 1, ey, 'white'); q.set(ex, ey, 'ink'); }
    }
  }
  // Smile
  const my = Math.min(h - 3, faceTop + Math.round((ih - faceTop) * 0.55));
  const mw = Math.max(2, Math.round(iw * 0.4));
  const mx0 = Math.round((w - mw) / 2);
  for (let i = 0; i < mw; i++) q.set(mx0 + i, my, dk);
  q.set(mx0 - 1, my - 1, dk).set(mx0 + mw, my - 1, dk);
  if (opts.blush && w >= 12) {
    q.set(mx0 - 2, my, 'pink').set(mx0 + mw + 1, my, 'pink');
  }
  q.outline('ink');
  p.blit(q, x0, y0);
  return p;
}

/** Inner outline: opaque pixels that touch transparency (4-neighborhood) become `c`. Keeps the shape's size. */
export function inkEdge(p: Pix, c: Color = 'ink'): Pix {
  const src = p.clone();
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (src.get(x, y) === null) continue;
    if (src.get(x + 1, y) === null || src.get(x - 1, y) === null || src.get(x, y + 1) === null || src.get(x, y - 1) === null) p.set(x, y, c);
  }
  return p;
}
