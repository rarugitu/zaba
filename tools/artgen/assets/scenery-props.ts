/**
 * Scenery props (PRD Appendix B.4). No ink outlines: edges use darker ramp shades,
 * light comes from the top-left. Every frame keeps a transparent 1 px border.
 */
import { Pix, bayer, type Color } from '../lib/pixel.ts';
import type { FrameCtx } from '../lib/types.ts';
import { LEAF, blade, groundShadow, hash01, paintFoliage, periodicNoise, type Clump, type Ramp } from './scenery-lib.ts';

// ---------- Tall grass ----------

/**
 * Leaf-shaped blades (wide at the base, pointed tip), back to front. The dense lower body hides
 * a frog up to its eyes; the tips leave gaps. Spread evenly over x = 1..14 so tufts repeat side by side.
 */
interface Blade { x: number; top: number; lean: number; layer: number }

const TALL_BLADES: Blade[] = (() => {
  const out: Blade[] = [];
  const rows = [
    { n: 4, top: 2, spread: 4, layer: 0 },
    { n: 6, top: 5, spread: 4, layer: 1 },
    { n: 5, top: 9, spread: 3, layer: 2 },
  ];
  for (const r of rows) for (let i = 0; i < r.n; i++) {
    const x = 1.6 + (i + (r.layer === 1 ? 0.15 : r.layer === 2 ? 0.6 : 0.4)) * (12.4 / r.n) + (hash01('tg', r.layer, i, 'x') - 0.5) * 0.8;
    const top = r.top + Math.floor(hash01('tg', r.layer, i, 'h') * r.spread);
    const lean = (hash01('tg', r.layer, i, 'l') - 0.5) * 5 + (x - 7.5) * 0.3;
    out.push({ x, top, lean, layer: r.layer });
  }
  return out;
})();

const TALL_LAYERS: { fill: Color; edge: Color; shade: Color; tip: Color }[] = [
  { fill: 'grass-1', edge: 'grass-2', shade: 'grass-0', tip: 'grass-2' },
  { fill: 'grass-2', edge: 'grass-3', shade: 'grass-1', tip: 'grass-3' },
  { fill: 'grass-2', edge: 'grass-3', shade: 'grass-1', tip: 'grass-4' },
];

function tallGrass(anim: string, frame: number): Pix {
  const p = new Pix(16, 20);
  const sway = anim === 'sway' ? [0, 1][frame] : [-2, 2, -1][frame];
  // Dense body (hides a frog's body; the eyes stay visible between the tips above it).
  for (let y = 10; y <= 18; y++) for (let x = 1; x <= 14; x++) {
    const edge = Math.min(x - 1, 14 - x);
    if (y < 12 - edge * 2) continue;
    let c: Color = y < 13 ? 'grass-2' : 'grass-1';
    if (y >= 12 && y < 14 && bayer(x, y) < 0.5) c = 'grass-2';
    if (y > 15 && bayer(x, y) < (y - 15) / 4) c = 'grass-0';
    p.set(x, y, c);
  }
  for (const b of TALL_BLADES) {
    const L = TALL_LAYERS[b.layer];
    const base = 18;
    const lean = b.lean + sway * (b.layer === 0 ? 0.8 : 1);
    for (let y = b.top; y <= base; y++) {
      const k = (y - b.top) / (base - b.top); // 0 at the tip, 1 at the base
      const cx = b.x + lean * (1 - k) * (1 - k);
      const half = 0.15 + k * 1.1;
      const x0 = Math.max(1, Math.round(cx - half)), x1 = Math.min(14, Math.round(cx + half));
      for (let x = x0; x <= x1; x++) {
        let c: Color = L.fill;
        if (x === x0 && x1 > x0) c = L.edge;
        if (x === x1 && x1 > x0 + 1) c = L.shade;
        if (k < 0.12) c = L.tip;
        if (y > 14 && x !== x0) c = bayer(x, y) < (y - 14) / 5 ? L.shade : c;
        p.set(x, y, c);
      }
    }
  }
  return p;
}

// ---------- Flowers ----------

type Stage = 'closed' | 'half' | 'open' | 'wide';

const FLOWER_HEADS: Record<string, Record<Stage, string[]>> = {
  buttercup: {
    closed: ['..ab..', '..gg..'],
    half: ['.a..a.', '.aaaa.', '..gg..'],
    open: ['.aaaa.', 'awabba', 'aaccba', '.abba.'],
    wide: ['a.aa.a', '.wabb.', 'aaccba', '.abba.', 'a....a'],
  },
  poppy: {
    closed: ['..rR..', '..gg..'],
    half: ['.r..R.', '.rrRR.', '..gg..'],
    open: ['.prrr.', 'prrrRR', 'rrkkRR', '.rRRR.'],
    wide: ['p.rr.R', '.prrR.', 'prkkRR', '.rRRR.', 'r....R'],
  },
  bellflower: {
    closed: ['.l.', '.uv', '.v.'],
    half: ['.l..', '.uv.', 'luuv', '.vv.'],
    open: ['.lu.', 'luuv', 'luuv', 'ukkv'],
    wide: ['.lu.', 'luuv', 'luuv', 'uuuv', 'u..v'],
  },
};

const FLOWER_KEY: Record<string, Record<string, Color>> = {
  buttercup: { a: 'yellow', b: 'orange', c: 'wood-2', w: 'white', g: 'grass-1' },
  poppy: { r: 'red', R: 'p3-dark', p: 'pink', k: 'wood-0', g: 'grass-1' },
  bellflower: { u: 'purple', v: 'p4-dark', l: 'lilac', k: 'p4-dark', g: 'grass-1' },
};

function flower(variant: string, anim: string, frame: number): Pix {
  const p = new Pix(8, 12);
  let stage: Stage = 'closed';
  if (anim === 'open') stage = (['half', 'wide', 'open'] as Stage[])[frame];
  if (anim === 'close') stage = (['open', 'half', 'closed'] as Stage[])[frame];
  const head = FLOWER_HEADS[variant][stage];
  // Leaves.
  p.set(2, 8, 'grass-3').set(1, 7, 'grass-3').set(2, 9, 'grass-2');
  p.set(4, 9, 'grass-2').set(5, 8, 'grass-2').set(6, 7, 'grass-3');
  if (variant === 'bellflower') {
    // Arched stem with the bell hanging from it.
    for (let y = 3; y <= 10; y++) p.set(2, y, 'grass-1');
    p.set(2, 2, 'grass-2').set(3, 1, 'grass-2').set(4, 1, 'grass-1');
    p.stamp(head, 3, 2, FLOWER_KEY[variant]);
    return p;
  }
  const top = stage === 'closed' ? 3 : stage === 'half' ? 2 : 1;
  for (let y = top + head.length - 1; y <= 10; y++) p.set(3, y, 'grass-1');
  p.stamp(head, 1, top, FLOWER_KEY[variant]);
  return p;
}

// ---------- Dandelion ----------

function dandelion(anim: string, frame: number): Pix {
  const p = new Pix(8, 12);
  for (let y = 6; y <= 10; y++) p.set(y < 8 ? 4 : 3, y, y > 8 ? 'grass-1' : 'grass-2');
  p.set(2, 9, 'grass-3').set(1, 8, 'grass-3').set(4, 10, 'grass-2').set(5, 9, 'grass-3');
  const stage = anim === 'puff' ? frame + 1 : 0;
  const puff = (keep: (x: number, y: number) => boolean) => {
    for (let y = 1; y <= 6; y++) for (let x = 1; x <= 6; x++) {
      const dx = x + 0.5 - 4.3, dy = y + 0.5 - 3.8;
      const d = Math.hypot(dx, dy);
      if (d > 2.9 || !keep(x, y)) continue;
      let c: Color = 'white';
      if (dx + dy > 1.6) c = 'stone-2';
      else if (d > 2.2 && bayer(x, y) < 0.5) c = 'cream';
      p.set(x, y, c);
    }
  };
  if (stage === 0) puff(() => true);
  if (stage === 1) {
    puff((x, y) => !(x >= 5 && y <= 2));
    p.set(6, 1, 'white').set(5, 2, null);
  }
  if (stage === 2) {
    puff((x, y) => x <= 4 && y >= 2);
    p.set(6, 1, 'white').set(5, 1, 'stone-2');
  }
  if (stage >= 1) p.set(4, 4, 'cream');
  if (stage === 3) {
    p.set(4, 5, 'grass-3').set(3, 5, 'cream').set(4, 4, 'cream').set(5, 5, 'cream');
    p.set(2, 4, 'stone-2');
  }
  return p;
}

// ---------- Mushrooms ----------

function mushroom(p: Pix, cx: number, base: number, size: number, sq: number) {
  // sq: >0 squashed (wider, lower), <0 stretched (narrower, taller).
  const rx = Math.min(size * 0.85 + sq * 0.8, cx - 1.5, 14.5 - cx);
  const capH = Math.max(2, Math.round(size * 0.62 - sq * 0.5));
  const stemH = Math.max(1, Math.round(size * 0.55 - sq * 0.8));
  const stemW = Math.max(2, Math.round(size * 0.45));
  groundShadow(p, cx - 0.5, base + 0.5, rx * 0.8, 1);
  const sx0 = Math.round(cx - stemW / 2);
  const capBottom = base - stemH;
  p.rect(sx0, capBottom, stemW, stemH + 1, 'cream');
  for (let y = capBottom + 1; y <= base; y++) p.set(sx0 + stemW - 1, y, 'wood-3');
  p.set(sx0, capBottom + 1, 'white');
  // Cap: a dome with an underside band (3/4 view).
  const cy = capBottom;
  for (let y = cy - capH; y <= cy; y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / (capH + 0.5);
    if (dx * dx + dy * dy > 1 || y > cy) continue;
    let c: Color = 'red';
    const lit = -(dx * 0.6 + dy * 0.8);
    if (lit > 0.75) c = 'pink';
    if (dx > 0.55 && dy > -0.6) c = 'p3-dark';
    if (y === cy) c = dx > 0.3 ? 'wood-3' : 'cream';
    p.set(x, y, c);
  }
  // Spots.
  const spots: [number, number][] = size >= 5
    ? [[-0.45, 0.55], [0.25, 0.75], [0.6, 0.35], [-0.05, 0.3]]
    : [[-0.35, 0.6], [0.4, 0.5]];
  for (const [fx, fy] of spots) {
    const x = Math.round(cx - 0.5 + fx * rx), y = Math.round(cy - fy * capH);
    if (p.get(x, y) === 'red' || p.get(x, y) === 'pink' || p.get(x, y) === 'p3-dark') p.set(x, y, 'white');
  }
}

function mushroomProp(variant: string, anim: string, frame: number): Pix {
  const p = new Pix(16, 16);
  const sq = anim === 'bounce' ? [2, -1, 1][frame] : 0;
  if (variant === '1') mushroom(p, 8, 13, 6, sq);
  if (variant === '2') { mushroom(p, 12, 12, 3.2, sq * 0.6); mushroom(p, 7, 13, 5, sq); }
  if (variant === '3') { mushroom(p, 4.5, 12, 3, sq * 0.6); mushroom(p, 12, 11, 3, sq * 0.6); mushroom(p, 8.5, 13, 4.2, sq); }
  return p;
}

// ---------- Lily pad ----------

function lilyPad(anim: string, frame: number): Pix {
  const p = new Pix(16, 12);
  const dip = anim === 'dip' ? [1, 1, 0][frame] : 0;
  const cx = 8, cy = 6 + dip, rx = 6, ry = 3.2;
  const norm = (x: number, y: number, oy = 0) => [(x + 0.5 - cx) / rx, (y + 0.5 - cy - oy) / ry];
  const inNotch = (x: number, y: number) => {
    const [nx, ny] = norm(x, y);
    const a = Math.atan2(ny, nx);
    return nx * nx + ny * ny > 0.02 && nx * nx + ny * ny <= 1.05 && a > 0.25 && a < 0.95;
  };
  // Ripple ring when dipping (behind the pad).
  if (anim === 'dip' && frame < 2) {
    for (let y = 0; y < 12; y++) for (let x = 1; x <= 14; x++) {
      const dx = (x + 0.5 - cx) / (rx + 1.2), dy = (y + 0.5 - cy - 1) / (ry + 1.2);
      const d = dx * dx + dy * dy;
      if (y >= 1 && y <= 10 && d <= 1 && d > 0.7 && (frame === 0 || (x + y) % 2 === 0)) p.set(x, y, frame === 0 ? 'water-3' : 'water-2');
    }
  }
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
    const [nx, ny] = norm(x, y);
    const [sx, sy] = norm(x, y, 1);
    const inPad = nx * nx + ny * ny <= 1 && !inNotch(x, y);
    if (!inPad) {
      if (sx * sx + sy * sy <= 1 && !inNotch(x, y - 1)) p.set(x, y, 'water-0'); // pad's shade on the water
      continue;
    }
    const d2 = nx * nx + ny * ny;
    const lit = -(nx * 0.6 + ny * 0.8);
    let c: Color = 'grass-3';
    if (d2 > 0.5 && lit > 0.3) c = 'grass-4';
    if (d2 > 0.55 && lit < -0.2) c = 'grass-2';
    if (d2 > 0.75 && lit < -0.5) c = 'grass-1';
    p.set(x, y, c);
  }
  // Veins radiating from the center.
  for (const a of [Math.PI * 0.95, Math.PI * 1.25, Math.PI * 1.55, Math.PI * 1.85, Math.PI * 0.6]) {
    for (let t = 1.5; t < 4.5; t += 0.5) {
      const x = Math.round(cx - 0.5 + Math.cos(a) * t * 1.3), y = Math.round(cy - 0.5 + Math.sin(a) * t * 0.7);
      if (p.get(x, y) === 'grass-3' || p.get(x, y) === 'grass-4') p.set(x, y, 'grass-2');
    }
  }
  p.set(Math.round(cx - 0.5), Math.round(cy - 0.5), 'grass-2');
  // The notch shows the water through the pad.
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) if (inNotch(x, y) && p.get(x, y) !== null && p.get(x, y)!.startsWith('grass')) p.set(x, y, null);
  return p;
}

// ---------- Reeds ----------

interface Reed { x: number; h: number; lean: number; head: boolean; color: number }
const REEDS: Reed[] = [
  { x: 4, h: 15, lean: -2, head: false, color: 0 },
  { x: 6, h: 19, lean: -1, head: true, color: 1 },
  { x: 8, h: 14, lean: 1, head: false, color: 2 },
  { x: 9, h: 20, lean: 1, head: true, color: 1 },
  { x: 11, h: 16, lean: 2, head: false, color: 0 },
  { x: 7, h: 11, lean: -3, head: false, color: 2 },
  { x: 12, h: 12, lean: 1, head: true, color: 2 },
];

function reeds(frame: number): Pix {
  const p = new Pix(16, 24);
  const sway = [0, 1.2, -0.8][frame];
  // Water ripple ring at the base (the reeds stand in shallow water).
  for (let x = 3; x <= 13; x++) {
    const y = 21 + (x === 3 || x === 13 ? -1 : 0);
    p.set(x, y, x % 3 === frame ? 'water-3' : 'water-2');
  }
  const cols = [
    { left: 'grass-1', right: 'grass-0', tip: 'grass-2' },
    { left: 'grass-2', right: 'grass-1', tip: 'grass-3' },
    { left: 'grass-3', right: 'grass-2', tip: 'grass-4' },
  ];
  for (const r of REEDS) {
    const lean = r.lean + sway * (r.h / 20);
    blade(p, r.x, 21, r.h, lean, cols[r.color], false);
    if (r.head) {
      // Cattail head near the top.
      const k = (r.h - 5) / r.h;
      const hx = Math.round(r.x + lean * k * k), hy = 21 - (r.h - 5);
      p.rect(hx, hy - 3, 2, 4, 'wood-1');
      p.set(hx, hy - 3, 'wood-2').set(hx, hy - 2, 'wood-2');
      p.set(hx + 1, hy, 'wood-0');
    }
  }
  return p;
}

// ---------- Rocks ----------

const rockNoise = periodicNoise('rock', 2);

function rockBlob(p: Pix, cx: number, cy: number, rx: number, ry: number, moss: boolean, seed: number) {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
    // Flat bottom, rounded top.
    const d = dx * dx + (dy > 0 ? dy * dy * 1.6 : dy * dy);
    if (d > 1) continue;
    const n = rockNoise(x + seed, y);
    const lit = -(dx * 0.6 + dy * 0.8) + (n - 0.5) * 0.5;
    let c: Color = 'stone-1';
    if (lit > 0.35) c = 'stone-2';
    if (lit < -0.3 || dy > 0.55) c = 'stone-0';
    if (lit > 0.75 && bayer(x, y) < 0.5) c = 'white';
    if (moss && dy < -0.5 && n > 0.42 && dx > -0.7 && dx < 0.5) c = lit > 0.5 ? 'grass-4' : n > 0.6 ? 'grass-3' : 'grass-2';
    p.set(x, y, c);
  }
}

function rockS(): Pix {
  const p = new Pix(16, 12);
  groundShadow(p, 8, 9.5, 6.5, 1.2);
  rockBlob(p, 7.8, 7.3, 6, 4.2, false, 3);
  return p;
}

function rockL(): Pix {
  const p = new Pix(32, 24);
  groundShadow(p, 16, 20, 14, 1.8);
  rockBlob(p, 20, 14.5, 9, 7, false, 5);
  rockBlob(p, 13, 13, 11, 9.5, true, 0);
  // A crack.
  p.set(15, 15, 'stone-0').set(16, 16, 'stone-0').set(16, 17, 'stone-0').set(15, 14, 'stone-1');
  return p;
}

// ---------- Log and stump ----------

function logProp(): Pix {
  const p = new Pix(32, 16);
  groundShadow(p, 16, 13.2, 14, 1.2);
  const top = 4, bot = 12; // body rows
  for (let y = top; y <= bot; y++) for (let x = 5; x <= 29; x++) {
    const t = (y - top) / (bot - top);
    let c: Color = 'wood-1';
    if (t < 0.18) c = 'wood-2';
    if (t > 0.75) c = 'wood-0';
    if (x === 29 || (x === 28 && (y === top || y === bot))) c = t < 0.5 ? 'wood-1' : 'wood-0';
    // Bark streaks.
    if (t > 0.25 && t < 0.75 && ((x + y * 5) % 9 < 3) && (y * 3 + Math.floor(x / 9)) % 4 === 0) c = 'wood-0';
    p.set(x, y, c);
  }
  p.set(29, top, null).set(29, bot, null);
  // Cut face on the left end, facing the light.
  p.ellipse(4.5, 8, 2.8, 4.6, 'wood-3');
  p.ring(4.5, 8, 2.8, 4.6, 'wood-2');
  p.set(4, 7, 'wood-2').set(4, 8, 'wood-2').set(5, 8, 'wood-1');
  p.set(3, 5, 'cream');
  // Moss and a little sprout on top.
  for (const x of [10, 11, 12, 13, 19, 20, 21]) p.set(x, top, 'grass-3');
  p.set(11, top - 1, 'grass-3').set(12, top - 1, 'grass-4').set(20, top - 1, 'grass-3');
  p.set(12, top + 1, 'grass-2').set(20, top + 1, 'grass-2');
  // Branch stub.
  p.set(24, top - 1, 'wood-1').set(24, top - 2, 'wood-2').set(25, top - 1, 'wood-0');
  return p;
}

function stump(): Pix {
  const p = new Pix(16, 16);
  groundShadow(p, 8, 13.5, 6.5, 1);
  // Roots.
  p.rect(2, 12, 2, 2, 'wood-1').set(2, 13, 'wood-0').set(1, 13, 'wood-1');
  p.rect(12, 12, 2, 2, 'wood-0').set(14, 13, 'wood-0');
  // Bark side.
  for (let y = 5; y <= 13; y++) for (let x = 3; x <= 12; x++) {
    let c: Color = 'wood-1';
    if (x <= 4) c = 'wood-2';
    if (x >= 11) c = 'wood-0';
    if ((x === 6 || x === 9) && y > 6 && y < 13) c = 'wood-0';
    if (y === 13 && (x === 5 || x === 10)) c = 'wood-0';
    p.set(x, y, c);
  }
  // Top: cut face with rings.
  p.ellipse(7.5, 5, 5, 2.6, 'wood-3');
  p.ring(7.5, 5, 5, 2.6, 'wood-2');
  p.ring(7.5, 5, 2.8, 1.4, 'wood-2');
  p.set(7, 5, 'wood-1').set(8, 5, 'wood-2');
  p.set(5, 3, 'cream').set(6, 3, 'cream');
  return p;
}

// ---------- Bush ----------

const BUSH_CLUMPS: Clump[] = [
  { x: 16, y: 8, r: 7 }, { x: 9, y: 11, r: 6 }, { x: 23, y: 11, r: 6 },
  { x: 5.5, y: 16.5, r: 4.5 }, { x: 26.5, y: 16.5, r: 4.5 }, { x: 12, y: 16, r: 5.5 }, { x: 20, y: 16, r: 5.5 },
];
const BUSH_RAMP: Ramp = { dark: 'grass-0', shade: 'grass-1', mid: 'grass-2', light: 'grass-3', hi: 'grass-4' };

function bush(anim: string, frame: number): Pix {
  const p = new Pix(32, 24);
  groundShadow(p, 16, 20.5, 14, 1.2);
  const dx = anim === 'shake' ? [1, -1][frame] : 0;
  const clumps = BUSH_CLUMPS.map((c) => ({ ...c, x: c.x + (c.y < 14 ? dx : dx * 0.5) }));
  const f = new Pix(32, 24);
  paintFoliage(f, clumps, BUSH_RAMP, { seed: 'bush', underside: true, jitter: 0.9 });
  // Keep the 1px border.
  for (let y = 0; y < 24; y++) for (let x = 0; x < 32; x++) if (x === 0 || y === 0 || x === 31 || y === 23 || y > 21) f.set(x, y, null);
  p.blit(f, 0, 0);
  // Berries.
  for (const [bx, by] of [[12, 8], [20, 11], [9, 14], [24, 16], [16, 15]] as [number, number][]) {
    const x = bx + dx;
    if (p.get(x, by) && p.get(x, by) !== 'shadow') { p.set(x, by, 'red'); if (p.get(x - 1, by - 1) !== null) p.set(x - 1, by - 1, 'pink'); }
  }
  return p;
}

// ---------- Tree ----------

function treeTrunk(): Pix {
  const p = new Pix(16, 32);
  groundShadow(p, 8, 29.5, 6.5, 1);
  for (let y = 1; y <= 29; y++) {
    const flare = y > 24 ? Math.round((y - 24) * 0.7) : 0;
    const x0 = 5 - flare, x1 = 10 + flare;
    for (let x = x0; x <= x1; x++) {
      let c: Color = 'wood-1';
      if (x <= x0 + 1) c = 'wood-2';
      if (x >= x1 - 1) c = 'wood-0';
      if (x === 7 && y % 5 !== 0 && y < 26) c = 'wood-0';
      if (x === 9 && (y + 2) % 7 < 3 && y < 26) c = 'wood-0';
      p.set(x, y, c);
    }
  }
  p.set(4, 29, 'wood-1').set(12, 29, 'wood-0');
  // Knot hole.
  p.set(7, 14, 'wood-0').set(8, 14, 'wood-0').set(7, 13, 'wood-0').set(8, 15, 'wood-2');
  return p;
}

const TREE_CLUMPS: Clump[] = [
  { x: 15, y: 9, r: 7.5 }, { x: 33, y: 9, r: 7.5 }, { x: 24, y: 7.5, r: 7.5 },
  { x: 9, y: 16, r: 7 }, { x: 39, y: 16, r: 7 }, { x: 19, y: 15, r: 7 }, { x: 29, y: 15, r: 7 },
  { x: 13, y: 22, r: 6.5 }, { x: 35, y: 22, r: 6.5 }, { x: 24, y: 22.5, r: 7 },
];

function treeCanopy(anim: string, frame: number): Pix {
  const p = new Pix(48, 40);
  const sway = anim === 'sway' ? [0, 1][frame] : 0;
  const clumps = TREE_CLUMPS.map((c) => ({ ...c, x: c.x + (c.y < 14 ? sway : 0) }));
  paintFoliage(p, clumps, LEAF, { seed: 'tree', underside: true, jitter: 1.2 });
  for (let y = 0; y < 40; y++) for (let x = 0; x < 48; x++) if (x === 0 || y === 0 || x === 47 || y === 39) p.set(x, y, null);
  return p;
}

export const propGenerators = {
  'prop-tall-grass': (c: FrameCtx) => tallGrass(c.anim, c.frame),
  'prop-flower': (c: FrameCtx) => flower(c.variant ?? 'buttercup', c.anim, c.frame),
  'prop-dandelion': (c: FrameCtx) => dandelion(c.anim, c.frame),
  'prop-mushroom': (c: FrameCtx) => mushroomProp(c.variant ?? '1', c.anim, c.frame),
  'prop-lily-pad': (c: FrameCtx) => lilyPad(c.anim, c.frame),
  'prop-reeds': (c: FrameCtx) => reeds(c.frame),
  'prop-rock-s': () => rockS(),
  'prop-rock-l': () => rockL(),
  'prop-log': () => logProp(),
  'prop-stump': () => stump(),
  'prop-bush': (c: FrameCtx) => bush(c.anim, c.frame),
  'tree-trunk': () => treeTrunk(),
  'tree-canopy': (c: FrameCtx) => treeCanopy(c.anim, c.frame),
};
