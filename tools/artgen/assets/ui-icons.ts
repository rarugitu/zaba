/** 16×16 menu pictograms (ui-icon variants). Drawn inside 2..13, then outlined in ink (1..14), border stays clear. */
import { Pix } from '../lib/pixel.ts';
import { disc, oval, rrect, shade } from './ui-draw.ts';

const N = 16;

function finish(p: Pix): Pix {
  p.outline('ink');
  return p;
}

function speaker(p: Pix): void {
  p.rect(2, 6, 3, 4, 'stone-2');
  for (let x = 5; x <= 8; x++) {
    const h = x - 4; // grows to the right
    p.rect(x, 6 - h, 1, 4 + h * 2, 'stone-2');
  }
  shade(p, 'stone-2', 'white', 'stone-1');
}

const ICONS: Record<string, () => Pix> = {
  resume() {
    const p = new Pix(N, N);
    for (let y = 2; y <= 13; y++) {
      const w = Math.floor((6 - Math.abs(y - 7.5)) * 1.55);
      p.rect(4, y, w + 1, 1, 'p1-mid');
    }
    shade(p, 'p1-mid', 'p1-light', 'p1-dark');
    return finish(p);
  },
  settings() {
    const p = new Pix(N, N);
    disc(p, 3, 3, 10, 'stone-1');
    // Eight teeth.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const cx = 7.5 + Math.cos(a) * 5.2, cy = 7.5 + Math.sin(a) * 5.2;
      p.rect(Math.round(cx - 0.5), Math.round(cy - 0.5), 2, 2, 'stone-1');
    }
    disc(p, 6, 6, 4, null);
    shade(p, 'stone-1', 'stone-2', 'stone-0');
    return finish(p);
  },
  controls() {
    const p = new Pix(N, N);
    rrect(p, 2, 5, 12, 6, 3, 'stone-2');
    oval(p, 2, 7, 5, 6, 'stone-2');
    oval(p, 9, 7, 5, 6, 'stone-2');
    shade(p, 'stone-2', 'white', 'stone-1');
    p.rect(3, 7, 3, 1, 'ink-2').rect(4, 6, 1, 3, 'ink-2');
    p.set(10, 6, 'p1-mid').set(11, 7, 'red').set(9, 7, 'p2-mid').set(10, 8, 'yellow');
    return finish(p);
  },
  'send-home'() {
    const p = new Pix(N, N);
    // Walls and roof.
    p.rect(3, 7, 10, 6, 'wood-3');
    shade(p, 'wood-3', null, 'wood-2');
    for (let y = 2; y <= 7; y++) {
      const half = y - 1;
      p.rect(8 - half, y, half * 2, 1, 'red');
    }
    p.rect(2, 7, 12, 1, 'red');
    shade(p, 'red', 'pink', null, { leftLight: false });
    // Door with a little frog peeking out.
    p.rect(6, 9, 4, 4, 'ink-2');
    p.set(6, 10, 'p1-mid').set(7, 10, 'p1-mid').set(8, 10, 'p1-mid').set(9, 10, 'p1-mid');
    p.set(6, 9, 'p1-mid').set(9, 9, 'p1-mid');
    p.set(6, 11, 'p1-mid').set(7, 11, 'p1-light').set(8, 11, 'p1-light').set(9, 11, 'p1-mid');
    p.set(6, 9, 'white').set(9, 9, 'white');
    finish(p);
    p.set(6, 8, 'ink').set(9, 8, 'ink');
    return p;
  },
  parent() {
    const p = new Pix(N, N);
    // Grown-up
    disc(p, 3, 2, 5, 'p3-light');
    rrect(p, 2, 8, 7, 6, 2, 'p2-mid');
    p.rect(2, 11, 7, 3, 'p2-mid');
    shade(p, 'p2-mid', 'p2-light', 'p2-dark');
    // Child
    disc(p, 10, 6, 4, 'p3-light');
    rrect(p, 9, 10, 5, 4, 1, 'orange');
    p.rect(9, 12, 5, 2, 'orange');
    shade(p, 'orange', 'p3-light', 'p3-dark');
    p.set(4, 2, 'wood-1').set(5, 2, 'wood-1').set(6, 2, 'wood-1').set(3, 3, 'wood-1').set(7, 3, 'wood-1');
    p.set(11, 6, 'wood-2').set(12, 6, 'wood-2').set(10, 7, 'wood-2');
    finish(p);
    return p;
  },
  'sound-on'() {
    const p = new Pix(N, N);
    speaker(p);
    p.set(10, 6, 'yellow').set(11, 7, 'yellow').set(11, 8, 'yellow').set(10, 9, 'yellow');
    p.set(12, 3, 'yellow').set(13, 4, 'yellow').set(13, 5, 'yellow').set(13, 6, 'yellow').set(13, 7, 'yellow').set(13, 8, 'yellow')
      .set(13, 9, 'yellow').set(13, 10, 'yellow').set(13, 11, 'yellow').set(12, 12, 'yellow');
    return finish(p);
  },
  'sound-off'() {
    const p = new Pix(N, N);
    speaker(p);
    for (let i = 0; i < 4; i++) { p.set(10 + i, 6 + i, 'red'); p.set(13 - i, 6 + i, 'red'); }
    return finish(p);
  },
  music() {
    const p = new Pix(N, N);
    oval(p, 2, 10, 5, 4, 'purple');
    oval(p, 9, 9, 5, 4, 'purple');
    p.rect(6, 4, 1, 7, 'purple').rect(13, 3, 1, 7, 'purple');
    p.line(6, 3, 13, 2, 'purple').line(6, 4, 13, 3, 'purple');
    shade(p, 'purple', 'lilac', 'p4-dark');
    return finish(p);
  },
  effects() {
    const p = new Pix(N, N);
    // An eight-point "pop" burst.
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x - 7.5, dy = y - 7.5;
      const a = Math.atan2(dy, dx);
      const r = Math.hypot(dx, dy);
      const spike = 3.6 + 2.6 * Math.max(0, Math.cos(a * 4)) ** 2;
      if (r <= spike) p.set(x, y, 'yellow');
    }
    shade(p, 'yellow', 'white', 'orange');
    p.set(6, 6, 'white').set(7, 6, 'white').set(6, 7, 'white');
    return finish(p);
  },
  language() {
    const p = new Pix(N, N);
    disc(p, 2, 2, 12, 'water-2');
    // Continents
    const land = [[4, 4, 3, 2], [3, 6, 4, 2], [5, 8, 2, 3], [9, 3, 3, 2], [9, 6, 4, 3], [11, 9, 2, 2]];
    for (const [x, y, w, h] of land) p.rect(x, y, w, h, 'grass-3');
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (p.get(x, y) === 'grass-3' && Math.hypot(x - 7.5, y - 7.5) > 5.6) p.set(x, y, 'water-2');
    }
    shade(p, 'water-2', 'water-3', 'water-1');
    shade(p, 'grass-3', null, 'grass-2');
    p.set(5, 4, 'white');
    return finish(p);
  },
  bumping() {
    const p = new Pix(N, N);
    disc(p, 2, 7, 6, 'p1-mid');
    disc(p, 9, 7, 5, 'p2-mid');
    shade(p, 'p1-mid', 'p1-light', 'p1-dark');
    shade(p, 'p2-mid', 'p2-light', 'p2-dark');
    finish(p);
    for (let y = 7; y <= 12; y++) if (p.get(8, y) !== null) p.set(8, y, 'ink');
    // Eyes looking at each other.
    p.set(5, 9, 'white').set(6, 9, 'ink');
    p.set(11, 9, 'white').set(10, 9, 'ink');
    // Spark of the bump.
    p.set(7, 3, 'yellow').set(8, 3, 'yellow').set(7, 4, 'yellow').set(8, 4, 'yellow');
    p.set(5, 3, 'yellow').set(10, 3, 'yellow').set(4, 2, 'yellow').set(11, 2, 'yellow');
    p.set(7, 2, 'white').set(8, 2, 'yellow');
    return p;
  },
  stork() {
    const p = new Pix(N, N);
    // Neck and head (white), long orange beak pointing left.
    disc(p, 7, 2, 6, 'white');
    p.rect(9, 7, 3, 7, 'white');
    p.rect(10, 12, 3, 2, 'white');
    shade(p, 'white', null, 'stone-2');
    p.rect(2, 5, 6, 2, 'orange');
    p.set(2, 6, 'red').set(3, 6, 'red').set(4, 6, 'red').set(5, 6, 'red').set(6, 6, 'red');
    // Black wing tip at the bottom right.
    p.rect(12, 11, 2, 3, 'ink-2');
    finish(p);
    p.set(10, 4, 'ink');
    return p;
  },
  rumble() {
    const p = new Pix(N, N);
    rrect(p, 4, 5, 8, 5, 2, 'stone-2');
    oval(p, 4, 7, 3, 5, 'stone-2');
    oval(p, 9, 7, 3, 5, 'stone-2');
    shade(p, 'stone-2', 'white', 'stone-1');
    p.set(6, 7, 'ink-2').set(9, 6, 'red').set(10, 7, 'p1-mid');
    finish(p);
    // Shake lines (no outline, so they stay inside the frame).
    for (const [x, y0] of [[1, 4], [2, 5], [13, 4], [14, 5]]) for (let y = y0; y <= y0 + 6; y += 2) p.set(x, y, 'orange');
    return p;
  },
  fullscreen() {
    const p = new Pix(N, N);
    const c = 'white';
    for (const [x, y, sx, sy] of [[2, 2, 1, 1], [13, 2, -1, 1], [2, 13, 1, -1], [13, 13, -1, -1]]) {
      for (let i = 0; i < 4; i++) { p.set(x + i * sx, y, c); p.set(x, y + i * sy, c); }
      p.set(x + sx, y + sy, c);
    }
    finish(p);
    // A soft screen in the middle.
    p.rect(6, 6, 4, 4, 'water-2').set(6, 6, 'water-3');
    return p;
  },
  back() {
    const p = new Pix(N, N);
    // A U-turn arrow pointing left.
    for (let y = 2; y <= 10; y++) {
      const half = 4 - Math.abs(y - 6);
      if (half >= 0) p.rect(2 + (4 - half), y, 1, 1, 'orange');
    }
    for (let x = 2; x <= 6; x++) {
      const h = x - 2;
      p.rect(x, 6 - h, 1, h * 2 + 1, 'orange');
    }
    p.rect(6, 5, 4, 3, 'orange');
    oval(p, 7, 5, 7, 9, 'orange');
    oval(p, 8, 8, 3, 3, null);
    p.rect(6, 8, 4, 3, null);
    p.rect(6, 11, 3, 3, 'orange');
    shade(p, 'orange', 'p3-light', 'p3-dark');
    return finish(p);
  },
  reset() {
    const p = new Pix(N, N);
    // A clockwise circular arrow: a thick ring open at the top right, with a big arrow head at the top.
    disc(p, 2, 3, 11, 'p2-mid');
    disc(p, 5, 6, 5, null);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const a = Math.atan2(y - 8, x - 7) * 180 / Math.PI;
      if (x >= 7 && a < -20 && a > -100) p.set(x, y, null);
    }
    // Arrow head pointing right, centered on the ring's top.
    for (let i = 0; i < 4; i++) p.rect(7 + i, 2 + i, 1, 7 - i * 2, 'p2-mid');
    shade(p, 'p2-mid', 'p2-light', 'p2-dark');
    return finish(p);
  },
  motion() {
    const p = new Pix(N, N);
    disc(p, 7, 4, 7, 'red');
    shade(p, 'red', 'pink', 'p3-dark');
    p.set(9, 6, 'white');
    // Speed lines trailing to the left.
    p.rect(3, 5, 3, 1, 'white').rect(2, 8, 4, 1, 'white').rect(3, 11, 3, 1, 'white');
    return finish(p);
  },
};

export function icon(name: string): Pix {
  const f = ICONS[name];
  if (!f) throw new Error(`ui-icon: no drawing for "${name}"`);
  return f();
}
