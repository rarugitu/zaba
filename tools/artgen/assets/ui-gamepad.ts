/** Controller pictures, button prompts, keyboard keys and the "press any button" pictures (Appendix B.6, AR-11). */
import { Pix, type Color } from '../lib/pixel.ts';
import type { ExtraFile } from '../lib/types.ts';
import { disc, inkEdge, oval, rrect, shade, stampC } from './ui-draw.ts';

type Pos = 'south' | 'east' | 'west' | 'north';
const POS: Pos[] = ['south', 'east', 'west', 'north'];

/** Light and dark companions for button fills. */
const RAMP: Record<string, [Color, Color]> = {
  'p1-mid': ['p1-light', 'p1-dark'],
  red: ['pink', 'p3-dark'],
  'p2-mid': ['p2-light', 'p2-dark'],
  yellow: ['white', 'orange'],
  'ink-2': ['stone-0', 'ink'],
  'stone-0': ['stone-1', 'ink-2'],
  'stone-1': ['stone-2', 'stone-0'],
  'stone-2': ['white', 'stone-1'],
  white: [null, 'stone-2'],
  'p2-light': ['white', 'p2-mid'],
};

const SYMBOL: Record<string, string[]> = {
  cross: ['#.#', '.#.', '#.#'],
  circle: ['.###.', '#...#', '#...#', '#...#', '.###.'],
  square: ['###', '#.#', '###'],
  triangle: ['.#.', '#.#', '###'],
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
};

interface FaceStyle { fill: string; symbol: string | null; ink: Color }
function faceStyle(family: string, pos: Pos): FaceStyle {
  if (family === 'ps') {
    const m: Record<Pos, FaceStyle> = {
      south: { fill: 'ink-2', symbol: 'cross', ink: 'p2-light' },
      east: { fill: 'ink-2', symbol: 'circle', ink: 'red' },
      west: { fill: 'ink-2', symbol: 'square', ink: 'pink' },
      north: { fill: 'ink-2', symbol: 'triangle', ink: 'water-2' },
    };
    return m[pos];
  }
  if (family === 'xbox') {
    const m: Record<Pos, FaceStyle> = {
      south: { fill: 'p1-mid', symbol: 'A', ink: 'white' },
      east: { fill: 'red', symbol: 'B', ink: 'white' },
      west: { fill: 'p2-mid', symbol: 'X', ink: 'white' },
      north: { fill: 'yellow', symbol: 'Y', ink: 'ink' },
    };
    return m[pos];
  }
  if (family === 'nintendo') {
    const letters: Record<Pos, string> = { south: 'B', east: 'A', west: 'Y', north: 'X' };
    return { fill: 'ink-2', symbol: letters[pos], ink: 'white' };
  }
  return { fill: 'stone-0', symbol: null, ink: null };
}

/** A round face button, 7×7 including its ink ring. */
export function faceButton(family: string, pos: Pos, lit = false): Pix {
  const st = faceStyle(family, pos);
  const fill = lit ? 'yellow' : st.fill;
  const [l, d] = RAMP[fill] ?? [null, null];
  const q = new Pix(7, 7);
  disc(q, 0, 0, 7, fill);
  inkEdge(q);
  if (st.symbol && st.symbol.length === 1) {
    // Letters fill the button; keep the fill flat with one shine pixel so the letter stays clean.
    if (l) q.set(1, 2, l);
    if (d) q.set(5, 4, d);
  } else {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      if (q.get(x, y) !== fill) continue;
      const nearInk = (dx: number, dy: number) => q.get(x + dx, y + dy) === 'ink';
      if ((nearInk(0, 1) || nearInk(1, 0)) && d && x + y >= 7) q.set(x, y, d);
      else if ((nearInk(0, -1) || nearInk(-1, 0)) && l && x + y <= 5) q.set(x, y, l);
    }
  }
  if (st.symbol) {
    const rows = SYMBOL[st.symbol];
    stampC(q, rows, 3, 3, { '#': lit ? 'ink' : st.ink });
  }
  else q.set(2, 2, l ?? 'white');
  return q;
}

/** Thumbstick seen from above, diameter d (7 or 9). */
function stick(d: number): Pix {
  const p = new Pix(d, d);
  disc(p, 0, 0, d, 'ink');
  disc(p, 1, 1, d - 2, 'stone-0');
  disc(p, 1, 1, d - 3, 'stone-1');
  disc(p, 2, 2, d - 5, 'stone-2');
  if (d >= 9) p.set(3, 3, 'white');
  else p.set(2, 2, 'white');
  return p;
}

/** D-pad, size 7 or 9. */
function dpad(n: number): Pix {
  const p = new Pix(n, n);
  const arm = n === 9 ? 3 : 1;
  const a0 = Math.floor((n - arm) / 2);
  const q = new Pix(n, n);
  q.rect(a0, 1, arm, n - 2, 'stone-0').rect(1, a0, n - 2, arm, 'stone-0');
  if (n === 9) {
    shade(q, 'stone-0', 'stone-1', 'ink-2');
    q.set(a0 + 1, a0 + 1, 'ink-2');
  } else {
    q.rect(a0, 1, arm, n - 2, 'stone-2').rect(1, a0, n - 2, arm, 'stone-2');
    q.set(a0, a0, 'stone-1');
  }
  q.outline('ink');
  p.blit(q, 0, 0);
  return p;
}

// ---------- ui-prompt ----------

function promptButtonShape(kind: 'start' | 'select' | 'shoulder', family: string): Pix {
  const p = new Pix(9, 9);
  const q = new Pix(9, 9);
  if (kind === 'shoulder') {
    // A bumper seen from the front: rounded tab, lit from the top.
    rrect(q, 2, 3, 5, 3, 1, 'stone-1');
    q.set(2, 3, null).set(6, 3, null);
    q.rect(3, 2, 3, 1, 'stone-1');
    shade(q, 'stone-1', 'stone-2', 'stone-0');
    q.outline('ink');
    p.blit(q, 0, 0);
    // Little "press" lines under it.
    return p;
  }
  // Start / select: a small dark rounded button with a white mark (☰ menu, ⧉ view; + / − on Nintendo).
  rrect(q, 1, 1, 7, 7, 2.2, 'ink-2');
  inkEdge(q);
  q.set(2, 2, 'stone-0');
  p.blit(q, 0, 0);
  const W = 'white';
  if (family === 'nintendo') {
    if (kind === 'start') p.rect(2, 4, 5, 1, W).rect(4, 2, 1, 5, W);
    else p.rect(2, 4, 5, 1, W);
  } else if (kind === 'start') {
    p.rect(3, 2, 3, 1, W).rect(3, 4, 3, 1, W).rect(3, 6, 3, 1, W);
  } else {
    p.stamp(['###..', '#.#..', '#####', '..#.#', '..###'], 2, 2, { '#': W });
  }
  return p;
}

function diamond(pos: Pos | null): Pix {
  const p = new Pix(9, 9);
  // A dark round base so the dots read on any background.
  const base = new Pix(9, 9);
  disc(base, 1, 1, 7, 'ink-2');
  inkEdge(base);
  p.blit(base, 0, 0);
  const C: Record<Pos, [number, number]> = { north: [4, 2], south: [4, 6], west: [2, 4], east: [6, 4] };
  for (const k of POS) {
    const [cx, cy] = C[k];
    const lit = k === pos;
    const c = lit ? 'yellow' : 'stone-1';
    p.set(cx, cy, c).set(cx - 1, cy, c).set(cx + 1, cy, c).set(cx, cy - 1, c).set(cx, cy + 1, c);
    if (lit) p.set(cx, cy, 'white').set(cx, cy + 1, 'orange').set(cx + 1, cy, 'orange');
  }
  return p;
}

export function prompt(family: string, anim: string): Pix {
  if ((POS as string[]).includes(anim)) {
    if (family === 'diamond') return diamond(anim as Pos);
    const p = new Pix(9, 9);
    p.blit(faceButton(family, anim as Pos), 1, 1);
    return p;
  }
  if (anim === 'stick') { const p = new Pix(9, 9); p.blit(stick(7), 1, 1); return p; }
  if (anim === 'dpad') { const p = new Pix(9, 9); p.blit(dpad(7), 1, 1); return p; }
  return promptButtonShape(anim as 'start' | 'select' | 'shoulder', family);
}

// ---------- ui-controller ----------

interface BodyStyle { body: string; light: Color; dark: Color; body2?: string; light2?: Color; dark2?: Color }
const BODY: Record<string, BodyStyle> = {
  ps: { body: 'white', light: null, dark: 'stone-2' },
  xbox: { body: 'stone-1', light: 'stone-2', dark: 'stone-0' },
  nintendo: { body: 'p2-mid', light: 'p2-light', dark: 'p2-dark', body2: 'red', light2: 'pink', dark2: 'p3-dark' },
  generic: { body: 'stone-2', light: 'white', dark: 'stone-1' },
};

type Layout = Record<string, [number, number]>;
/** Button centers per controller family (pixel coordinates inside the 64×40 frame). */
export function controllerLayout(family: string): Layout {
  const face: [number, number] = [48, 15];
  const sym = family === 'ps';
  const L: Layout = {
    north: [face[0], face[1] - 5], south: [face[0], face[1] + 5], west: [face[0] - 5, face[1]], east: [face[0] + 5, face[1]],
    lstick: sym ? [24, 26] : [15, 15],
    dpad: sym ? [15, 15] : [24, 26],
    rstick: [39, 26],
    select: sym ? [22, 8] : [27, 14],
    start: sym ? [41, 8] : [36, 14],
    lb: [15, 4], rb: [48, 4],
  };
  return L;
}

export function controller(family: string): Pix {
  const st = BODY[family] ?? BODY.generic;
  const L = controllerLayout(family);
  const p = new Pix(64, 40);
  // Shoulder buttons (behind the body).
  const sh = new Pix(64, 40);
  rrect(sh, 8, 2, 14, 8, 3, 'stone-1');
  rrect(sh, 42, 2, 14, 8, 3, 'stone-1');
  shade(sh, 'stone-1', 'stone-2', 'stone-0');
  // Body: a wide rounded bar plus two grips.
  const b = new Pix(64, 40);
  rrect(b, 4, 6, 56, 25, 10, 'body');
  oval(b, 4, 14, 20, 24, 'body');
  oval(b, 40, 14, 20, 24, 'body');
  // Split coloring for the two-tone family.
  const split = st.body2 ? 32 : 99;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
    if (b.get(x, y) === 'body') b.set(x, y, x < split ? st.body : st.body2!);
  }
  shade(b, st.body, st.light, st.dark);
  if (st.body2) shade(b, st.body2, st.light2 ?? null, st.dark2 ?? null);
  const all = new Pix(64, 40);
  all.blit(sh, 0, 0).blit(b, 0, 0);
  // Ink outline around the whole silhouette, and a line where body meets the shoulders.
  all.outline('ink');
  for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
    const v = b.get(x, y);
    if (v !== null && sh.get(x, y - 1) !== null && b.get(x, y - 1) === null) all.set(x, y - 1, 'ink');
  }
  p.blit(all, 0, 0);
  // Center details.
  if (family === 'ps') {
    rrect(p, 25, 6, 14, 9, 3, 'stone-2');
    for (let x = 27; x < 37; x++) p.set(x, 14, 'stone-1');
    for (let x = 27; x < 37; x++) p.set(x, 6, 'white');
    p.set(25, 8, 'stone-1').set(25, 9, 'stone-1').set(38, 8, 'stone-1').set(38, 9, 'stone-1');
  } else if (family === 'nintendo') {
    // Center seam in a neutral grey so the two halves read as one pad.
    for (let y = 7; y < 31; y++) if (p.get(31, y) !== 'ink' && p.get(31, y) !== null) { p.set(31, y, 'stone-0'); p.set(32, y, 'stone-0'); }
  } else {
    // A plain round center button (no logo).
    disc(p, 30, 19, 4, 'stone-0');
    p.set(30, 19, 'stone-1');
  }
  // Sockets under sticks and d-pad (a darker well).
  const darkOf: Record<string, Color> = { [st.body]: st.dark ?? 'stone-1' };
  if (st.body2) darkOf[st.body2] = st.dark2 ?? 'stone-1';
  const well = (cx: number, cy: number, d: number) => {
    const w = new Pix(64, 40);
    disc(w, cx - (d - 1) / 2, cy - (d - 1) / 2, d, 'x');
    for (let y = 0; y < 40; y++) for (let x = 0; x < 64; x++) {
      const v = p.get(x, y);
      if (w.get(x, y) !== null && v !== null && darkOf[v]) p.set(x, y, darkOf[v]);
    }
  };
  well(L.lstick[0], L.lstick[1] + 1, 11);
  well(L.rstick[0], L.rstick[1] + 1, 11);
  const put = (img: Pix, c: [number, number]) => p.blit(img, Math.round(c[0] - (img.w - 1) / 2), Math.round(c[1] - (img.h - 1) / 2));
  put(stick(9), L.lstick);
  put(stick(9), L.rstick);
  put(dpad(9), L.dpad);
  for (const pos of POS) put(faceButton(family, pos), L[pos]);
  // Start / select: small pills.
  for (const k of ['select', 'start']) {
    const [cx, cy] = L[k];
    p.rect(cx - 1, cy, 3, 2, 'ink-2').set(cx - 1, cy, 'stone-0');
    if (family === 'nintendo') {
      p.rect(cx - 1, cy, 3, 2, null);
      if (k === 'start') p.set(cx, cy - 1, 'ink').rect(cx - 1, cy, 3, 1, 'ink').set(cx, cy + 1, 'ink');
      else p.rect(cx - 1, cy, 3, 1, 'ink');
    }
  }
  return p;
}

export function controllerLayoutFile(): ExtraFile[] {
  const families = ['ps', 'xbox', 'nintendo', 'generic'];
  const json: Record<string, Layout> = {};
  for (const f of families) json[f] = controllerLayout(f);
  return [{ path: 'public/assets/gen/ui-controller-layout.json', json: { id: 'ui-controller', w: 64, h: 40, buttons: json } }];
}

// ---------- ui-keyboard ----------

export function keyboard(): Pix {
  const p = new Pix(64, 24);
  const b = new Pix(64, 24);
  rrect(b, 2, 2, 60, 20, 3, 'stone-0');
  shade(b, 'stone-0', 'stone-1', 'ink-2');
  b.outline('ink');
  p.blit(b, 0, 0);
  const key = (x: number, y: number, w: number, top: string = 'white', side: string = 'stone-2') => {
    p.rect(x, y, w, 2, top).rect(x, y + 2, w, 1, side);
  };
  const x0 = 4;
  // Rows of 4×3 keys on a 5 px pitch.
  for (let i = 0; i < 11; i++) key(x0 + i * 5, 4, 4, i === 0 ? 'stone-2' : 'white', i === 0 ? 'stone-1' : 'stone-2');
  for (let i = 0; i < 11; i++) key(x0 + i * 5, 8, 4);
  for (let i = 0; i < 9; i++) key(x0 + i * 5, 12, 4);
  key(x0 + 45, 12, 4, 'p3-light', 'orange'); // up arrow
  key(x0 + 50, 8, 4, 'yellow', 'orange'); // Enter: taller
  p.rect(x0 + 50, 8, 4, 6, 'yellow').rect(x0 + 50, 14, 4, 1, 'orange');
  // Bottom row: two keys, space bar, arrows.
  key(x0, 16, 4); key(x0 + 5, 16, 4);
  key(x0 + 10, 16, 29, 'p1-light', 'p1-dark'); // space
  key(x0 + 40, 16, 4, 'p3-light', 'orange');
  key(x0 + 45, 16, 4, 'p3-light', 'orange');
  key(x0 + 50, 16, 4, 'p3-light', 'orange');
  // Arrow marks.
  p.set(x0 + 46, 12, 'p3-dark').set(x0 + 47, 12, 'p3-dark');
  p.set(x0 + 41, 17, 'p3-dark').set(x0 + 47, 17, 'p3-dark').set(x0 + 52, 17, 'p3-dark');
  return p;
}

// ---------- ui-press-any ----------

export function pressAny(frame: number): Pix {
  const p = new Pix(48, 32);
  const b = new Pix(48, 32);
  rrect(b, 5, 9, 38, 15, 6, 'stone-2');
  oval(b, 5, 13, 14, 16, 'stone-2');
  oval(b, 29, 13, 14, 16, 'stone-2');
  shade(b, 'stone-2', 'white', 'stone-1');
  const sh = new Pix(48, 32);
  rrect(sh, 8, 6, 9, 5, 2, 'stone-1');
  rrect(sh, 31, 6, 9, 5, 2, 'stone-1');
  shade(sh, 'stone-1', 'stone-2', 'stone-0');
  const all = new Pix(48, 32);
  all.blit(sh, 0, 0).blit(b, 0, 0);
  all.outline('ink');
  p.blit(all, 0, 0);
  // D-pad and sticks.
  p.rect(12, 16, 5, 1, 'ink-2').rect(14, 14, 1, 5, 'ink-2');
  disc(p, 18, 20, 5, 'ink-2'); p.set(19, 21, 'stone-1').set(20, 21, 'stone-1');
  disc(p, 25, 20, 5, 'ink-2'); p.set(26, 21, 'stone-1').set(27, 21, 'stone-1');
  // Face buttons: four dots in a diamond; all light up on the pulse frame.
  const lit = frame === 1;
  const C: [number, number][] = [[33, 12], [33, 19], [29, 15], [37, 15]];
  const fills = ['yellow', 'p1-mid', 'p2-mid', 'red'];
  C.forEach(([x, y], i) => {
    const btn = new Pix(5, 5);
    disc(btn, 1, 1, 3, lit ? 'yellow' : fills[i]);
    btn.set(1, 1, null);
    btn.set(2, 2, lit ? 'white' : fills[i]);
    if (!lit) btn.set(1, 2, i === 0 ? 'white' : RAMP[fills[i]][0]);
    btn.outline('ink');
    p.blit(btn, x - 2, y - 2);
  });
  if (lit) {
    // Little rays around the button cluster.
    const rays: [number, number, number, number][] = [[33, 3, 33, 5], [42, 9, 44, 7], [24, 9, 22, 7], [44, 15, 46, 15]];
    for (const [ax, ay, bx, by] of rays) p.line(ax, ay, bx, by, 'yellow');
  }
  return p;
}

// ---------- ui-key, ui-press-keys ----------

/** One keycap seen slightly from the front: a light top and a 2 px front edge. A pressed key is lit and sits lower. */
export function keycap(w: number, h: number, pressed = false): Pix {
  const p = new Pix(w, h);
  const top = pressed ? 1 : 0, front = pressed ? 1 : 2;
  rrect(p, 0, top, w, h - top, 2.5, 'ink');
  rrect(p, 1, top + 1, w - 2, h - top - 2, 1.5, pressed ? 'orange' : 'stone-1');
  rrect(p, 1, top + 1, w - 2, h - top - 2 - front, 1.5, pressed ? 'yellow' : 'stone-2');
  rrect(p, 2, top + 1, w - 4, h - top - 3 - front, 1, pressed ? 'yellow' : 'white');
  return p;
}

const ARROW: Record<'up' | 'down' | 'left' | 'right', string[]> = {
  up: ['..#..', '.###.', '#####'],
  down: ['#####', '.###.', '..#..'],
  left: ['..#', '.##', '###', '.##', '..#'],
  right: ['#..', '##.', '###', '##.', '#..'],
};

/** The arrow keys, all pressed on the pulse frame: "the keyboard works too" (UI-02). */
export function pressKeys(frame: number): Pix {
  const p = new Pix(48, 32);
  const lit = frame === 1;
  const keys: [keyof typeof ARROW, number, number][] = [['up', 17, 2], ['left', 4, 16], ['down', 17, 16], ['right', 30, 16]];
  for (const [dir, x, y] of keys) {
    p.blit(keycap(14, 15, lit), x, y);
    stampC(p, ARROW[dir], x + 6.5, y + (lit ? 7 : 6), { '#': 'ink' });
  }
  if (lit) {
    // Little rays, like on the controller.
    const rays: [number, number, number, number][] = [[13, 8, 11, 6], [34, 8, 36, 6], [8, 13, 6, 11], [39, 13, 41, 11]];
    for (const [ax, ay, bx, by] of rays) p.line(ax, ay, bx, by, 'yellow');
  }
  return p;
}
