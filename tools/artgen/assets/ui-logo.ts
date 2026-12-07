/** logo (96×40): "Żaba" in chunky green letters; the dot over the Ż is a little fly (AR-12). */
import { Pix } from '../lib/pixel.ts';
import { brush, oval, rrect } from './ui-draw.ts';

const W = 96, H = 40;

/** Letter shapes as a mask ('m'). */
function letters(dx: number): Pix {
  const m = new Pix(W, H);
  // Ż
  const zx = 4 + dx, zy = 12, zw = 22, zh = 24;
  rrect(m, zx, zy, zw, 6, 2, 'm');
  rrect(m, zx, zy + zh - 6, zw, 6, 2, 'm');
  brush(m, zx + zw - 4.5, zy + 4.5, zx + 3.5, zy + zh - 5, 7, 'm');
  // a, b, a: bowls are rings, stems are rounded bars.
  const bowl = (x: number, y: number, w: number, h: number, t: number) => {
    oval(m, x, y, w, h, 'm');
    oval(m, x + t, y + t, w - t * 2, h - t * 2, null);
  };
  const a = (x: number) => {
    bowl(x, 19, 17, 17, 5);
    rrect(m, x + 12, 19, 6, 17, 2, 'm');
  };
  const b = (x: number) => {
    rrect(m, x, 8, 6, 28, 2, 'm');
    bowl(x + 1, 19, 17, 17, 5);
  };
  a(29 + dx);
  b(50 + dx);
  a(71 + dx);
  return m;
}

function fly(p: Pix, x: number, y: number): void {
  const f = new Pix(W, H);
  // Wings (behind), body, head.
  oval(f, x - 1, y, 5, 4, 'water-3');
  oval(f, x + 4, y - 1, 5, 4, 'water-3');
  oval(f, x + 1, y + 3, 6, 4, 'ink-2');
  f.set(x + 2, y + 4, 'stone-0');
  oval(f, x + 6, y + 3, 3, 3, 'ink-2');
  f.outline('ink');
  f.set(x + 7, y + 3, 'red');
  f.set(x, y + 1, 'white').set(x + 5, y, 'white');
  p.blit(f, 0, 0);
  // Little flight squiggle.
  for (const [sx, sy] of [[x - 4, y + 6], [x - 6, y + 5], [x - 8, y + 6]] as [number, number][]) p.set(sx, sy, 'white');
}

export function logo(): Pix {
  const p = new Pix(W, H);
  const m = letters(2);
  const body = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (m.get(x, y) === null) continue;
    const up = m.get(x, y - 1) === null || m.get(x, y - 2) === null;
    const left = m.get(x - 1, y) === null;
    const down = m.get(x, y + 1) === null || m.get(x, y + 2) === null;
    const right = m.get(x + 1, y) === null;
    let c = 'p1-mid';
    if (down || right) c = 'p1-dark';
    else if (up || left) c = 'p1-light';
    body.set(x, y, c);
  }
  // Shine dots near each letter's top-left.
  for (const [x, y] of [[8, 14], [35, 21], [54, 10], [77, 21]] as [number, number][]) if (body.get(x, y)) body.set(x, y, 'white');
  // Chunky outline + a 2 px drop shadow below.
  const o = body.clone();
  o.outline('ink');
  const shadow = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o.get(x, y) !== null) { shadow.set(x, y + 1, 'ink'); shadow.set(x, y + 2, 'grass-0'); }
  p.blit(shadow, 0, 0).blit(o, 0, 0);
  fly(p, 14, 3);
  return p;
}
