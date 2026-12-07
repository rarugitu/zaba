/** App icons (Appendix B.7, APP_ICONS in spec.ts): a 32×32 frog face (+ a simplified 16×16), integer-upscaled. */
import { Pix } from '../lib/pixel.ts';
import { rgba } from '../lib/palette.ts';
import { encodeRGBA } from '../lib/palette.ts';
import { APP_ICONS } from '../../../src/assets/spec.ts';
import type { ExtraFile } from '../lib/types.ts';
import { disc, oval, shade } from './ui-draw.ts';

/** 32×32 frog face. */
export function iconArt32(): Pix {
  const p = new Pix(32, 32);
  const q = new Pix(32, 32);
  // Face and eye bumps.
  oval(q, 2, 9, 28, 20, 'p1-mid');
  disc(q, 3, 3, 12, 'p1-mid');
  disc(q, 17, 3, 12, 'p1-mid');
  shade(q, 'p1-mid', 'p1-light', 'p1-dark');
  // Soft second highlight band on the top-left of each bump.
  q.set(6, 5, 'p1-light').set(20, 5, 'p1-light');
  // Eyes
  for (const ex of [5, 19]) {
    disc(q, ex, 5, 8, 'white');
    disc(q, ex + 3, 7, 5, 'ink');
    q.set(ex + 4, 8, 'white').set(ex + 5, 8, 'white').set(ex + 4, 9, 'white');
  }
  // Cheeks
  q.rect(5, 19, 3, 2, 'pink').rect(24, 19, 3, 2, 'pink');
  // Big smile
  for (let x = 9; x <= 22; x++) {
    const t = (x - 15.5) / 6.5;
    const y = Math.round(21 + (1 - t * t) * 2.2);
    q.set(x, y, 'ink');
    if (x > 10 && x < 21) q.set(x, y + 1, x > 13 && x < 18 ? 'pink' : 'p1-dark');
  }
  q.set(8, 20, 'ink').set(23, 20, 'ink');
  // Nostrils
  q.set(14, 15, 'p1-dark').set(17, 15, 'p1-dark');
  q.outline('ink');
  p.blit(q, 0, 0);
  return p;
}

/** Simplified 16×16 frog face for the small favicon. */
export function iconArt16(): Pix {
  const p = new Pix(16, 16);
  const q = new Pix(16, 16);
  oval(q, 1, 5, 14, 10, 'p1-mid');
  disc(q, 1, 1, 7, 'p1-mid');
  disc(q, 8, 1, 7, 'p1-mid');
  shade(q, 'p1-mid', 'p1-light', 'p1-dark');
  for (const ex of [2, 9]) {
    disc(q, ex, 2, 5, 'white');
    q.set(ex + 2, 3, 'ink').set(ex + 3, 3, 'ink').set(ex + 2, 4, 'ink').set(ex + 3, 4, 'ink');
  }
  for (let x = 5; x <= 10; x++) q.set(x, x === 5 || x === 10 ? 10 : 11, 'ink');
  q.set(3, 10, 'pink').set(12, 10, 'pink');
  q.outline('ink');
  p.blit(q, 0, 0);
  return p;
}

function upscale(art: Pix, scale: number, size: number, background: boolean): Buffer {
  const data = new Uint8Array(size * size * 4);
  if (background) {
    const bg = rgba('grass-3');
    for (let i = 0; i < size * size; i++) data.set(bg, i * 4);
  }
  const off = Math.floor((size - art.w * scale) / 2);
  for (let y = 0; y < art.h; y++) for (let x = 0; x < art.w; x++) {
    const c = art.get(x, y);
    if (c === null) continue;
    const v = rgba(c);
    for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) data.set(v, ((off + y * scale + j) * size + off + x * scale + i) * 4);
  }
  return encodeRGBA(size, size, data);
}

export function appIcons(): ExtraFile[] {
  const big = iconArt32();
  const small = iconArt16();
  return APP_ICONS.map((ic) => {
    const art = 'simplified' in ic && ic.simplified ? small : big;
    const bg = 'background' in ic && ic.background === true;
    if (!bg && art.w * ic.scale !== ic.size) throw new Error(`${ic.file}: ${art.w}×${ic.scale} != ${ic.size}`);
    return { path: `public/icons/${ic.file}`, bytes: upscale(art, ic.scale, ic.size, bg) };
  });
}
