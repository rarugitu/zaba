/**
 * Parametric frog (PRD §7.2, B.1). One model, posed per frame.
 *
 * The frog is built from a few shaded ellipses (haunches, body, head, eye bumps, throat sac),
 * limbs drawn as short thick lines, an ink outline, and hand-placed text grids for the eyes.
 * Light comes from the top-left: every part gets a dark crescent bottom-right and a light
 * spot top-left. Colors use the swap slots frog-dark / frog-mid / frog-light (AT-06).
 */
import { Pix } from '../lib/pixel.ts';
import type { Facing } from '../../../src/assets/spec.ts';

const M = 'frog-mid', D = 'frog-dark', L = 'frog-light';
const C = 'cream', W = 'white', K = 'ink', P = 'pink';
const SKIN = new Set<string>([M, D, L]);

export const FW = 24, FH = 24, GROUND = 18;

export type Legs =
  | 'sit' | 'push' | 'air' | 'stretch' | 'splay' | 'flat' | 'tuck'
  | 'kickA' | 'kickB' | 'dangleA' | 'dangleB';
export type Eyes = 'open' | 'half' | 'closed' | 'happy' | 'wide' | 'squeeze';
export type Mouth = 'smile' | 'open' | 'wide' | 'o' | 'grin';
export type Arm = 'none' | 'up' | 'wave' | 'flailA' | 'flailB' | 'reach';

export interface Pose {
  /** Squash (+) / stretch (−), about −0.6 … 1. */
  sq: number;
  /** Whole body raised in the frame (px). */
  lift: number;
  legs: Legs;
  eyes: Eyes;
  mouth: Mouth;
  /** Throat sac radius (0 = none). */
  sac: number;
  /** Belly puff (0 … 2). */
  belly: number;
  arm: Arm;
  /** Pupil x offset (−1 … 1). */
  look: number;
  /** Extra px of chest/head rise for breathing. */
  breathe: number;
  /** Shift the whole frog down (px) — used in water. */
  sink: number;
  /** Water line row: everything at or below is clipped away (0 = dry). */
  water: number;
  /** Ripple phase for water frames. */
  ripple: number;
  /** Draw as an underwater silhouette (water-0, no outline). */
  under: boolean;
  /** Hide the hat in this frame. */
  noHat: boolean;
  /** Extra water drops (join). */
  drips: boolean;
  /** Show the submerged part as a dark water-0 shape (false = fully hidden). */
  murk: boolean;
}

export const BASE: Pose = {
  sq: 0, lift: 0, legs: 'sit', eyes: 'open', mouth: 'smile', sac: 0, belly: 0, arm: 'none',
  look: 0, breathe: 0, sink: 0, water: 0, ripple: 0, under: false, noHat: false, drips: false, murk: true,
};

export const pose = (o: Partial<Pose>): Pose => ({ ...BASE, ...o });

export interface FrogFrame {
  pix: Pix;
  points: { mouth: [number, number]; head: [number, number]; belly: [number, number] };
  /** Pixels the hat goes behind (the eyes). */
  front: Set<number>;
  hat: boolean;
}

// ---------------------------------------------------------------- primitives

const inE = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
  const a = (x - cx) / rx, b = (y - cy) / ry;
  return a * a + b * b <= 1;
};

const darkOf = (c: string) => (c === M || c === L ? D : c === C ? C : c);
const lightOf = (c: string) => (c === M ? L : c === C ? W : c);

interface BlobOpts {
  fill?: string;
  /** Dark crescent bottom-right (default on). */
  shade?: boolean;
  /** Light spot top-left. */
  hi?: boolean;
  /** Darken frog pixels just outside this part (contact shadow on parts behind it). */
  occlude?: boolean;
  /** Shading offset (default 1). */
  so?: number;
}

function blob(p: Pix, cx: number, cy: number, rx: number, ry: number, o: BlobOpts = {}) {
  if (rx <= 0.3 || ry <= 0.3) return;
  const fill = o.fill ?? M;
  const so = o.so ?? 1;
  const x0 = Math.floor(cx - rx - 2), x1 = Math.ceil(cx + rx + 2);
  const y0 = Math.floor(cy - ry - 2), y1 = Math.ceil(cy + ry + 2);
  const ins = (x: number, y: number) => inE(x, y, cx, cy, rx, ry);
  if (o.occlude) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (ins(x, y)) continue;
      const v = p.get(x, y);
      if (v === null || !SKIN.has(v)) continue;
      if (ins(x - 1, y) || ins(x, y - 1)) p.set(x, y, D);
    }
  }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!ins(x, y)) continue;
    let c = fill;
    if (o.shade === true && !inE(x, y, cx - so, cy - so, rx, ry)) c = darkOf(fill);
    p.set(x, y, c);
  }
  if (o.hi) {
    // A small glossy spot in the upper-left.
    const hx = cx - rx * 0.45, hy = cy - ry * 0.5;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!ins(x, y)) continue;
      if (inE(x, y, hx, hy, Math.max(0.6, rx * 0.32), Math.max(0.5, ry * 0.28))) p.set(x, y, lightOf(fill));
    }
  }
}

/** Thick limb segment (2 px) with dark underside. */
function limb(p: Pix, x0: number, y0: number, x1: number, y1: number, w = 2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  const steep = Math.abs(y1 - y0) >= Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    p.set(x, y, M);
    if (w > 1) {
      if (steep) p.set(x + 1, y, D);
      else p.set(x, y + 1, D);
    }
  }
}

/** Webbed foot: a little fan of toes. dir: 1 = toes point right, -1 = left, 0 = toward viewer. */
function foot(p: Pix, x: number, y: number, dir: -1 | 0 | 1, spread = 1) {
  if (dir === 0) {
    p.set(x - 1, y, M).set(x, y, M).set(x + 1, y, D);
    if (spread > 0) { p.set(x - 2, y, L); p.set(x + 2, y, D); }
  } else {
    p.set(x, y, M).set(x + dir, y, M).set(x + 2 * dir, y, dir > 0 ? D : L);
    if (spread > 0) p.set(x + dir, y - 1, M);
  }
}

/**
 * Global light pass over the flat silhouette (before the outline): a 1px dark rim where
 * the light can't reach (bottom-right), and a light rim along the top-left edge.
 */
function shadeAll(p: Pix, hiBelow: number, skip: Set<number> = new Set()) {
  const src = p.clone();
  const solid = (x: number, y: number) => src.get(x, y) !== null;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const v = src.get(x, y);
    if (v !== M) continue;
    if (skip.has(y * p.w + x)) continue;
    if (!solid(x + 1, y + 1) || !solid(x + 1, y) && !solid(x, y + 1)) p.set(x, y, D);
    else if (y <= hiBelow && !solid(x - 1, y - 1) && (!solid(x, y - 1) || !solid(x - 1, y))) p.set(x, y, L);
  }
}

// ---------------------------------------------------------------- eyes (hand-placed grids)

const EYE_KEY: Record<string, string | null> = { W, K, M, L, D, C };

/** Eye grids for the D-facing LEFT eye (5×5, eye bump area). Right eye is mirrored. */
const EYES_D: Record<Eyes, string[]> = {
  open: [
    '.WWW.',
    'WWWWW',
    'WWKKW',
    'WWKKW',
    '.WWW.',
  ],
  wide: [
    '.WWW.',
    'WWWWW',
    'WWKWW',
    'WWWWW',
    '.WWW.',
  ],
  half: [
    '.MMM.',
    'DDDDD',
    'WWKKW',
    'WWKKW',
    '.WWW.',
  ],
  closed: [
    '.LMM.',
    'LMMMM',
    'MMMMM',
    'KKKKK',
    '.MMM.',
  ],
  happy: [
    '.LMM.',
    'MKKKM',
    'KMMMK',
    'MMMMM',
    '.DMD.',
  ],
  squeeze: [
    '.WWW.',
    'WKWWW',
    'WWKKW',
    'WKWWW',
    '.WWW.',
  ],
};

/** S-facing eye grids (eye looks right). */
const EYES_S: Record<Eyes, string[]> = {
  open: [
    '.WWW.',
    'WWWWW',
    'WWWKK',
    'WWWKK',
    '.WWW.',
  ],
  wide: [
    '.WWW.',
    'WWWWW',
    'WWWKW',
    'WWWWW',
    '.WWW.',
  ],
  half: [
    '.MMM.',
    'DDDDD',
    'WWWKK',
    'WWWKK',
    '.WWW.',
  ],
  closed: EYES_D.closed,
  happy: EYES_D.happy,
  squeeze: [
    '.WWW.',
    'WWWKW',
    'WKKWW',
    'WWWKW',
    '.WWW.',
  ],
};

function stampEye(p: Pix, cx: number, cy: number, grid: string[], flip: boolean, look: number) {
  const g = grid.map((r) => r.split(''));
  // Shift pupils by `look` within the white.
  if (look !== 0) {
    for (const row of g) {
      const ks = row.map((c, i) => (c === 'K' ? i : -1)).filter((i) => i >= 0);
      if (ks.length !== 2 || row.some((c) => c === 'M')) continue;
      const shift = (flip ? -1 : 1) * Math.sign(look);
      const n = ks.map((i) => i + shift);
      if (n.every((i) => i >= 0 && i < row.length && row[i] !== '.')) {
        for (const i of ks) row[i] = 'W';
        for (const i of n) row[i] = 'K';
      }
    }
  }
  p.stamp(g.map((r) => r.join('')), cx - 2, cy - 2, EYE_KEY as Record<string, string>, flip);
}

// ---------------------------------------------------------------- mouth and sac

function mouthD(p: Pix, cx: number, y: number, m: Mouth) {
  const l = Math.floor(cx), r = Math.ceil(cx);
  switch (m) {
    case 'smile':
      p.set(l - 3, y - 1, K).set(r + 3, y - 1, K);
      for (let x = l - 2; x <= r + 2; x++) p.set(x, y, K);
      break;
    case 'grin':
      p.set(l - 4, y - 1, K).set(r + 4, y - 1, K);
      for (let x = l - 3; x <= r + 3; x++) p.set(x, y, K);
      for (let x = l - 1; x <= r + 1; x++) p.set(x, y + 1, K);
      break;
    case 'o':
      p.rect(l - 1, y - 1, 4, 3, K);
      p.set(l, y, 'red').set(r, y, 'red');
      break;
    case 'open':
      for (let x = l - 3; x <= r + 3; x++) p.set(x, y - 1, K);
      p.rect(l - 2, y, r - l + 5, 2, K);
      p.set(l, y + 1, P).set(r, y + 1, P).set(l - 1, y + 1, P).set(r + 1, y + 1, P);
      p.set(l - 2, y + 2, null);
      for (let x = l - 1; x <= r + 1; x++) p.set(x, y + 2, K);
      break;
    case 'wide':
      for (let x = l - 4; x <= r + 4; x++) p.set(x, y - 1, K);
      p.rect(l - 3, y, r - l + 7, 3, K);
      for (let x = l - 2; x <= r + 2; x++) p.set(x, y + 1, 'red');
      for (let x = l - 1; x <= r + 1; x++) p.set(x, y + 2, P);
      for (let x = l - 2; x <= r + 2; x++) p.set(x, y + 3, K);
      break;
  }
}

function mouthS(p: Pix, x: number, y: number, m: Mouth) {
  // x = front tip of the snout, y = mouth row.
  switch (m) {
    case 'smile':
    case 'grin':
      for (let i = 0; i <= 4; i++) p.set(x - i, y, K);
      p.set(x - 5, y - 1, K);
      if (m === 'grin') p.set(x - 6, y - 1, K).set(x - 1, y + 1, K);
      break;
    case 'o':
      p.rect(x - 1, y - 1, 2, 3, K).set(x - 1, y, 'red');
      break;
    case 'open':
      for (let i = 0; i <= 4; i++) p.set(x - i, y, K);
      p.set(x - 5, y - 1, K);
      p.rect(x - 3, y + 1, 4, 1, K).set(x - 2, y + 1, P).set(x - 1, y + 1, P);
      p.set(x, y + 1, null);
      break;
    case 'wide':
      for (let i = 0; i <= 5; i++) p.set(x + 1 - i, y - 1, K);
      p.set(x - 5, y - 2, K);
      p.rect(x - 3, y, 4, 2, K).set(x - 2, y, 'red').set(x - 1, y, 'red').set(x - 2, y + 1, P).set(x - 1, y + 1, P);
      p.set(x + 1, y, null).set(x + 1, y + 1, null);
      break;
  }
}

/** Throat sac: cream bubble with a white shine. */
function sac(p: Pix, cx: number, cy: number, r: number) {
  if (r <= 0) return;
  const rx = r * 1.3, ry = r;
  p.ellipse(cx, cy, rx, ry, C);
  if (r >= 2) p.ellipse(cx - rx * 0.4, cy - ry * 0.35, Math.max(0.6, rx * 0.25), Math.max(0.5, ry * 0.25), W);
}

// ---------------------------------------------------------------- the model

interface Ctx {
  p: Pix;
  ps: Pose;
  kx: number;
  ky: number;
  g: number; // ground row for feet (after lift)
  base: number; // row the body rests on
  cx: number;
}

/** Map a model point (laid out for the sitting frog) through squash/stretch and lift. */
function T(c: Ctx, x: number, y: number): [number, number] {
  return [c.cx + (x - c.cx) * c.kx, c.base - (GROUND - y) * c.ky];
}

function makeCtx(ps: Pose): Ctx {
  const p = new Pix(FW, FH);
  const s = ps.sq;
  const kx = 1 + 0.17 * s;
  const ky = 1 - 0.2 * s;
  const base = GROUND - ps.lift + ps.sink;
  return { p, ps, kx, ky, g: base, base, cx: 11.5 };
}

const EYE_MASK_R = 2.5;

function eyeMask(front: Set<number>, cx: number, cy: number) {
  for (let y = Math.floor(cy - 4); y <= cy + 4; y++) for (let x = Math.floor(cx - 4); x <= cx + 4; x++) {
    if (inE(x, y, cx, cy, EYE_MASK_R + 0.7, EYE_MASK_R + 0.7)) front.add(y * FW + x);
  }
}

// ----- shared limb helpers

/** A raised arm from shoulder (sx, sy) to hand (tx, ty), with a little 3-finger hand. */
function armUp(p: Pix, sx: number, sy: number, tx: number, ty: number) {
  limb(p, sx, sy, tx, ty);
  p.set(tx, ty - 1, M).set(tx - 1, ty - 1, L).set(tx + 1, ty - 1, M).set(tx, ty - 2, L);
}

function arms(p: Pix, ps: Pose, hcx: number, hcy: number, shL: [number, number], shR: [number, number]) {
  if (ps.arm === 'up') armUp(p, shR[0], shR[1], Math.round(hcx + 8), Math.round(hcy - 4));
  if (ps.arm === 'wave') armUp(p, shR[0], shR[1], Math.round(hcx + 9), Math.round(hcy - 1));
  if (ps.arm === 'flailA' || ps.arm === 'flailB') {
    const a = ps.arm === 'flailA' ? 0 : 2;
    armUp(p, shL[0], shL[1], Math.round(hcx - 8), Math.round(hcy - 1 - a));
    armUp(p, shR[0], shR[1], Math.round(hcx + 8), Math.round(hcy - 3 + a));
  }
}

// ----- D (toward viewer)

function drawD(c: Ctx, front: Set<number>): FrogFrame['points'] {
  const { p, ps } = c;
  const b = c.base;
  const [hcx, hcy] = T(c, 11.5, 11.6 - ps.breathe * 0.5);
  const hrx = 7 * c.kx, hry = 3.7 * c.ky;
  const [bcx, bcy] = T(c, 11.5, 15);
  const brx = 5.6 * c.kx + ps.belly * 1.1, bry = 3.6 * c.ky + ps.belly * 0.6;
  const eyeY = Math.round(hcy - 3);
  const eyeL = Math.round(hcx - 4.5 * c.kx), eyeR = Math.round(hcx + 4.5 * c.kx);
  const hL = T(c, 5.5, 15.6), hR = T(c, 17.5, 15.6);
  const legs = ps.legs;
  const armsUp = ps.arm !== 'none';

  // Hind legs behind the body.
  if (legs === 'air' || legs === 'stretch') {
    // Trailing behind (up and out), feet peeking at the sides.
    const reach = legs === 'stretch' ? 4 : 2;
    limb(p, hL[0], hL[1], hL[0] - 3, hL[1] - reach);
    limb(p, hR[0] - 1, hR[1], hR[0] + 2, hR[1] - reach);
    foot(p, Math.round(hL[0] - 4), Math.round(hL[1] - reach - 1), -1);
    foot(p, Math.round(hR[0] + 3), Math.round(hR[1] - reach - 1), 1);
  } else if (legs === 'push') {
    limb(p, hL[0], hL[1], hL[0] - 1, c.g + 2);
    limb(p, hR[0] - 1, hR[1], hR[0], c.g + 2);
    foot(p, Math.round(hL[0] - 2), c.g + 2, -1);
    foot(p, Math.round(hR[0] + 1), c.g + 2, 1);
  } else if (legs === 'splay' || legs === 'flat') {
    limb(p, hL[0], hL[1], hL[0] - 3, b);
    limb(p, hR[0] - 1, hR[1], hR[0] + 2, b);
    foot(p, Math.round(hL[0] - 4), b, -1);
    foot(p, Math.round(hR[0] + 3), b, 1);
  } else if (legs === 'kickA' || legs === 'kickB') {
    // Frog kick: A = legs spread wide, B = legs pulled together behind.
    if (legs === 'kickA') {
      limb(p, hL[0], hL[1], hL[0] - 4, hL[1] + 2);
      limb(p, hR[0] - 1, hR[1], hR[0] + 3, hR[1] + 2);
      foot(p, Math.round(hL[0] - 5), Math.round(hL[1] + 3), -1);
      foot(p, Math.round(hR[0] + 4), Math.round(hR[1] + 3), 1);
    } else {
      limb(p, hL[0], hL[1], hL[0] + 1, hL[1] + 4);
      limb(p, hR[0] - 1, hR[1], hR[0] - 2, hR[1] + 4);
      foot(p, Math.round(hL[0] + 1), Math.round(hL[1] + 5), 0);
      foot(p, Math.round(hR[0] - 2), Math.round(hR[1] + 5), 0);
    }
  } else if (legs === 'dangleA' || legs === 'dangleB') {
    const a = legs === 'dangleA' ? 1 : -1;
    limb(p, hL[0] + 1, hL[1], hL[0] + 1 - a, hL[1] + 4);
    limb(p, hR[0] - 2, hR[1], hR[0] - 2 - a, hR[1] + 4 - a);
    foot(p, Math.round(hL[0] + 1 - a), Math.round(hL[1] + 5), 0);
    foot(p, Math.round(hR[0] - 1 - a), Math.round(hR[1] + 5 - a), 0);
  } else if (legs === 'sit') {
    // Folded hind feet poking out beside the haunches.
    foot(p, Math.round(hL[0] - 2), b, -1, 0);
    foot(p, Math.round(hR[0] + 1), b, 1, 0);
  }

  // Haunches.
  if (legs !== 'tuck') {
    const hr = 2.6 * Math.min(c.kx, 1.25), hhy = 2.4 * c.ky;
    blob(p, hL[0], hL[1], hr, hhy);
    blob(p, hR[0], hR[1], hr, hhy);
  }
  // Body (in front of the haunches) and head.
  blob(p, bcx, bcy, brx, bry);
  blob(p, hcx, hcy, hrx, hry);
  blob(p, eyeL, eyeY, EYE_MASK_R, EYE_MASK_R);
  blob(p, eyeR, eyeY, EYE_MASK_R, EYE_MASK_R);
  shadeAll(p, Math.round(hcy));
  if (legs !== 'tuck') {
    // Knee shine on the haunches.
    const ky = Math.round(hL[1] - 2.4 * c.ky + 1);
    p.paint(Math.round(hL[0] - 1), ky, L).paint(Math.round(hL[0]), ky, L);
    p.paint(Math.round(hR[0] - 1), ky, L);
  }
  // Belly bib.
  blob(p, bcx, bcy + 0.2 * c.ky + ps.belly * 0.3, 3.3 * c.kx + ps.belly * 1.1, 2.5 * c.ky + ps.belly * 0.6, { fill: C });
  if (ps.belly > 0) p.set(Math.round(bcx - 2), Math.round(bcy - 1), W).set(Math.round(bcx - 1), Math.round(bcy - 1), W);
  // Head shine.
  p.set(Math.round(hcx - 2), Math.round(hcy - 1), L).set(Math.round(hcx - 1), Math.round(hcy - 1), L);

  // Front feet / arms.
  const armL = T(c, 8.5, 15.5), armR = T(c, 14.5, 15.5);
  const frontArms = (dy: number, skipRight: boolean) => {
    limb(p, armL[0], armL[1], armL[0] - 0.5, c.g + dy);
    foot(p, Math.round(armL[0] - 0.5), c.g + dy, 0);
    if (skipRight) return;
    limb(p, armR[0] - 1, armR[1], armR[0] - 0.5, c.g + dy);
    foot(p, Math.round(armR[0]), c.g + dy, 0);
  };
  if (legs === 'air' || legs === 'stretch') frontArms(legs === 'stretch' ? 3 : 2, armsUp);
  else if (legs === 'push') frontArms(1, armsUp);
  else if (legs === 'flat' || legs === 'splay') {
    foot(p, Math.round(armL[0] - 1), b, 0);
    foot(p, Math.round(armR[0]), b, 0);
  } else if (legs === 'sit') {
    // Sitting: just the front toes peeking out under the belly.
    const fy = Math.round(c.g);
    const lx = Math.round(armL[0] - 0.5), rx = Math.round(armR[0]);
    p.set(lx - 1, fy, L).set(lx, fy, M).set(lx + 1, fy, M).set(lx, fy - 1, M);
    if (!armsUp) p.set(rx - 1, fy, M).set(rx, fy, M).set(rx + 1, fy, D).set(rx, fy - 1, M);
  }
  arms(p, ps, hcx, hcy, [Math.round(armL[0] - 1), Math.round(armL[1] - 1)], [Math.round(armR[0] + 1), Math.round(armR[1] - 1)]);

  // Throat sac.
  const mouthY = Math.round(hcy + 1.6 * c.ky);
  if (ps.sac > 0) sac(p, hcx, mouthY + 1 + ps.sac * 0.9, ps.sac);

  p.outline(K);
  eyeMask(front, eyeL, eyeY);
  eyeMask(front, eyeR, eyeY);
  stampEye(p, eyeL, eyeY, EYES_D[ps.eyes], false, ps.look);
  stampEye(p, eyeR, eyeY, EYES_D[ps.eyes], true, ps.look);
  mouthD(p, hcx, mouthY, ps.mouth);
  if (ps.eyes !== 'squeeze' && ps.mouth !== 'wide') {
    p.paint(Math.round(hcx - 5 * c.kx) - 1, mouthY - 1, P);
    p.paint(Math.round(hcx + 5 * c.kx) + 1, mouthY - 1, P);
  }

  const headY = Math.ceil(hcy - hry + 0.01) + 1;
  return {
    mouth: [Math.round(hcx), mouthY + 1],
    head: [Math.round(hcx), headY],
    belly: [Math.round(bcx), Math.round(bcy + 1)],
  };
}

// ----- U (away from viewer)

function drawU(c: Ctx, front: Set<number>): FrogFrame['points'] {
  const { p, ps } = c;
  const b = c.base;
  const [hcx, hcy] = T(c, 11.5, 11.6 - ps.breathe * 0.5);
  const hrx = 6.8 * c.kx, hry = 3.6 * c.ky;
  const [bcx, bcy] = T(c, 11.5, 15);
  const brx = 6 * c.kx, bry = 3.6 * c.ky;
  const eyeY = Math.round(hcy - 3);
  const eyeL = Math.round(hcx - 4.5 * c.kx), eyeR = Math.round(hcx + 4.5 * c.kx);
  const hL = T(c, 6, 16), hR = T(c, 17, 16);
  const legs = ps.legs;

  if (ps.sac > 0) sac(p, hcx, hcy + 2, ps.sac * 0.9 + 0.5);
  blob(p, hcx, hcy, hrx, hry);
  blob(p, bcx, bcy, brx, bry);
  // Eye bumps on top of the head, seen from behind.
  blob(p, eyeL, eyeY, EYE_MASK_R, EYE_MASK_R);
  blob(p, eyeR, eyeY, EYE_MASK_R, EYE_MASK_R);
  // Hind legs: toward the viewer.
  const hr = 2.8 * Math.min(c.kx, 1.25), hhy = 2.6 * c.ky;
  if (legs === 'air' || legs === 'stretch' || legs === 'push') {
    const reach = legs === 'stretch' ? 5 : legs === 'air' ? 4 : 0;
    const gy = legs === 'push' ? c.g + 2 : Math.round(hL[1] + reach);
    const out = legs === 'stretch' ? 1 : 2;
    limb(p, hL[0] + 1, hL[1], hL[0] + 1 - out, gy);
    limb(p, hR[0] - 2, hR[1], hR[0] - 2 + out, gy);
    foot(p, Math.round(hL[0] + 1 - out), gy + 1, 0);
    foot(p, Math.round(hR[0] - 1 + out), gy + 1, 0);
    blob(p, hL[0] + 1, hL[1] - 1, hr * 0.8, hhy * 0.8, { occlude: true });
    blob(p, hR[0] - 1, hR[1] - 1, hr * 0.8, hhy * 0.8, { occlude: true });
  } else if (legs === 'tuck') {
    blob(p, hL[0] + 1, hL[1] - 0.5, hr * 0.9, hhy * 0.9);
    blob(p, hR[0] - 1, hR[1] - 0.5, hr * 0.9, hhy * 0.9);
  } else {
    const sp = legs === 'splay' || legs === 'flat' ? 2 : legs === 'kickA' ? 1 : legs === 'kickB' ? -1 : 0;
    // Feet first (behind haunches), toes toward the viewer.
    foot(p, Math.round(hL[0] - 2 - sp), b, -1, 0);
    foot(p, Math.round(hR[0] + 2 + sp), b, 1, 0);
    blob(p, hL[0] - (sp > 0 ? 1 : 0), hL[1], hr, hhy);
    blob(p, hR[0] + (sp > 0 ? 1 : 0), hR[1], hr, hhy);
  }
  shadeAll(p, Math.round(hcy + 1));
  // Back spots.
  const spot = (x: number, y: number) => {
    const X = Math.round(x), Y = Math.round(y);
    if (p.get(X, Y) === M || p.get(X, Y) === L) p.set(X, Y, D);
  };
  // A soft crease under each eye bump, and two back spots.
  for (const ex of [eyeL, eyeR]) { spot(ex, eyeY + 3); spot(ex + 1, eyeY + 3); }
  spot(bcx - 3, bcy); spot(bcx - 2, bcy); spot(bcx + 2, bcy - 1); spot(bcx + 3, bcy - 1); spot(bcx, bcy + 2);
  // Knee shine on the haunches.
  p.paint(Math.round(hL[0] - 1), Math.round(hL[1] - 2 * c.ky), L).paint(Math.round(hL[0]), Math.round(hL[1] - 2 * c.ky), L);
  p.paint(Math.round(hR[0] - 1), Math.round(hR[1] - 2 * c.ky), L);
  // Eye-bump shine.
  p.paint(eyeL - 1, eyeY - 1, L).paint(eyeR - 1, eyeY - 1, L);
  arms(p, ps, hcx, hcy, [Math.round(hcx - 5), Math.round(hcy + 2)], [Math.round(hcx + 5), Math.round(hcy + 2)]);

  p.outline(K);
  // Eyes seen from behind: a sliver of white on the outer side.
  if (ps.eyes === 'wide' || ps.eyes === 'open' || ps.eyes === 'half') {
    p.paint(eyeL - 2, eyeY, W).paint(eyeL - 2, eyeY + 1, W);
    p.paint(eyeR + 2, eyeY, W).paint(eyeR + 2, eyeY + 1, W);
  }
  void front;
  const headY = Math.ceil(hcy - hry + 0.01) + 1;
  return {
    mouth: [Math.round(hcx), headY + 1],
    head: [Math.round(hcx), headY],
    belly: [Math.round(bcx), Math.round(bcy)],
  };
}

// ----- S (side, facing right)

function drawS(c: Ctx, front: Set<number>): FrogFrame['points'] {
  const { p, ps } = c;
  const b = c.base;
  // Side view: stretch is horizontal (along the jump), squash is vertical.
  const st = Math.max(0, -ps.sq);
  const sqz = Math.max(0, ps.sq);
  const kx = 1 + 0.12 * sqz + 0.18 * st;
  const ky = 1 - 0.22 * sqz - 0.08 * st;
  const cx = 11;
  const tr = (x: number, y: number): [number, number] => [cx + (x - cx) * kx, b - (GROUND - y) * ky];
  const legs = ps.legs;
  const flying = legs === 'air' || legs === 'stretch';
  const tilt = flying ? (legs === 'stretch' ? 1.5 : 1) : 0; // head up in flight

  const [bcx, bcy] = tr(10.5, 13.8);
  const brx = 6.3 * kx * (1 + ps.belly * 0.06), bry = 4.3 * ky + ps.belly * 0.5;
  const [hcx, hcy0] = tr(15, 11.4 - ps.breathe * 0.5);
  const hcy = hcy0 - tilt;
  const hrx = 4.6 * kx, hry = 3.4 * ky;
  const eyeX = Math.round(hcx - 0.5), eyeY = Math.round(hcy - 2.5);
  const [tx, ty] = tr(7.5, 15.3);

  // Far eye bump (behind).
  blob(p, eyeX - 3, eyeY + 0.5, 1.8, 1.8);
  const tucked = legs === 'sit' || legs === 'splay' || legs === 'flat' || legs === 'tuck';
  if (!tucked) {
    // Hind leg extended behind the body.
    const reach = legs === 'stretch' ? 8 : legs === 'air' ? 6 : legs === 'push' ? 4 : 3;
    if (legs === 'kickA' || legs === 'kickB') {
      const k = legs === 'kickA' ? 0 : 3;
      limb(p, tx, ty + 1, tx - 5 + k, ty + 3);
      foot(p, Math.round(tx - 6 + k), Math.round(ty + 3), -1);
    } else if (legs === 'dangleA' || legs === 'dangleB') {
      const k = legs === 'dangleA' ? 0 : 1;
      limb(p, tx, ty + 1, tx - 1 + k, ty + 5);
      foot(p, Math.round(tx - 1 + k), Math.round(ty + 6), 1);
    } else {
      const ex = Math.round(tx - reach), ey = legs === 'push' ? c.g + 1 : Math.round(ty + (legs === 'stretch' ? 1 : 2));
      const mx = (tx + ex) / 2, my = legs === 'push' ? (ty + ey) / 2 + 1 : ey - 1;
      limb(p, tx, ty, mx, my);
      limb(p, mx, my, ex, ey);
      foot(p, ex - 1, ey, -1);
    }
  }
  blob(p, bcx, bcy, brx, bry);
  if (tucked) {
    blob(p, tx, ty, 3.6 * Math.min(kx, 1.2), 2.8 * ky, { occlude: true });
  } else {
    blob(p, tx + 0.5, ty - 0.3, 2.8, 2.2 * ky, { occlude: true });
  }
  blob(p, hcx, hcy, hrx, hry);
  blob(p, eyeX, eyeY, EYE_MASK_R, EYE_MASK_R);
  shadeAll(p, Math.round(hcy));
  // Thigh shine.
  p.paint(Math.round(tx - 1), Math.round(ty - 2 * ky), L).paint(Math.round(tx), Math.round(ty - 2 * ky), L);
  // Belly and chin in cream.
  blob(p, bcx + 1.8, bcy + 1.6 * ky, brx * 0.5, bry * 0.5, { fill: C });
  blob(p, hcx + 0.5, hcy + hry * 0.8, hrx * 0.68, hry * 0.32, { fill: C });

  if (tucked && legs !== 'tuck') {
    // Folded foot forward along the ground.
    const fx0 = Math.round(tx - 2), fx1 = Math.round(tx + 4);
    for (let x = fx0; x <= fx1; x++) p.set(x, b, x === fx0 ? L : M);
    p.set(fx1 + 1, b, D);
    if (legs === 'splay' || legs === 'flat') p.set(fx0 - 1, b, M).set(fx0 - 2, b, L);
  }

  // Front arm.
  const [ax, ay] = tr(15.5, 15);
  if (ps.arm === 'up' || ps.arm === 'wave') {
    const ux = Math.round(ax + (ps.arm === 'up' ? 3 : 5)), uy = Math.round(hcy - (ps.arm === 'up' ? 6 : 3));
    armUp(p, ax, ay, ux, uy);
  } else if (flying) {
    limb(p, ax, ay, ax + 3, ay + 2);
    foot(p, Math.round(ax + 4), Math.round(ay + 2), 1);
  } else if (legs === 'push') {
    limb(p, ax, ay, ax + 1, c.g + 1);
    foot(p, Math.round(ax + 1), c.g + 1, 1);
  } else if (legs === 'kickA' || legs === 'kickB' || legs === 'dangleA' || legs === 'dangleB') {
    limb(p, ax, ay, ax + 2, ay + 2);
  } else if (legs !== 'tuck') {
    const o = legs === 'splay' || legs === 'flat' ? 2 : 1;
    limb(p, ax, ay, ax + o, b);
    foot(p, Math.round(ax + o), b, 1);
  }

  const mouthX = Math.round(hcx + hrx - 0.5), mouthY = Math.round(hcy + 1);
  if (ps.sac > 0) sac(p, hcx + 1.5, hcy + 2 + ps.sac * 0.8, ps.sac);

  p.outline(K);
  eyeMask(front, eyeX, eyeY);
  stampEye(p, eyeX, eyeY, EYES_S[ps.eyes], false, ps.look);
  mouthS(p, mouthX, mouthY, ps.mouth);
  if (ps.eyes !== 'squeeze' && ps.mouth !== 'wide') p.paint(mouthX - 4, mouthY - 1, P);

  const headY = Math.ceil(hcy - hry + 0.01) + 1;
  return {
    mouth: [Math.min(FW - 1, mouthX + 1), mouthY],
    head: [Math.round(hcx - 2), headY],
    belly: [Math.round(bcx + 1), Math.round(bcy + 1)],
  };
}


// ---------------------------------------------------------------- water post-processing

function waterline(f: Pix, wy: number, phase: number, murk: boolean) {
  const bb = f.bounds();
  if (!bb) return;
  // Clip.
  let l = Infinity, r = -Infinity;
  for (let x = 0; x < FW; x++) if (f.get(x, wy - 1) !== null) { l = Math.min(l, x); r = Math.max(r, x); }
  const src = f.clone();
  for (let y = wy; y < FH; y++) for (let x = 0; x < FW; x++) {
    const v = src.get(x, y);
    if (v === null) continue;
    const ring = v === K && [src.get(x + 1, y), src.get(x - 1, y), src.get(x, y + 1), src.get(x, y - 1)].some((n) => n === null);
    f.set(x, y, ring || !murk || y >= FH - 1 ? null : 'water-0');
  }
  if (l === Infinity) { l = 10; r = 13; }
  // Ripple line hugging the body.
  const o = phase % 2;
  for (let x = l; x <= r; x++) f.set(x, wy, 'water-3');
  f.set(l - 1, wy, 'water-3').set(r + 1, wy, 'water-3');
  f.set(l - 3 - o, wy, 'water-3').set(l - 4 - o, wy, 'water-3');
  f.set(r + 3 + o, wy, 'water-3').set(r + 4 + o, wy, 'water-3');
  if (phase % 4 === 1 || phase % 4 === 3) {
    f.set(l - 2 - o, wy + 1, 'water-3');
    f.set(r + 2 + o, wy + 1, 'water-3');
  }
}

// ---------------------------------------------------------------- entry

export function drawFrog(facing: Facing, ps: Pose): FrogFrame {
  const c = makeCtx(ps);
  const front = new Set<number>();
  const pts = facing === 'D' ? drawD(c, front) : facing === 'U' ? drawU(c, front) : drawS(c, front);
  // Keep headroom for the hat (art up to 6 rows above `head`): stretch downward instead.
  const MIN_HEAD = 7;
  if (pts.head[1] < MIN_HEAD) {
    const d = MIN_HEAD - pts.head[1];
    c.p = c.p.shifted(0, d);
    for (const k of ['mouth', 'head', 'belly'] as const) pts[k] = [pts[k][0], pts[k][1] + d];
    const moved = new Set<number>();
    for (const i of front) moved.add(i + d * FW);
    front.clear();
    for (const i of moved) front.add(i);
  }
  let pix = c.p;
  if (ps.under) {
    pix = pix.swap(Object.fromEntries(['ink', M, D, L, C, W, P, 'red'].map((k) => [k, 'water-0'])));
    // Drop the outline ring for a softer silhouette.
    const src = c.p;
    for (let i = 0; i < pix.data.length; i++) if (src.data[i] === K) {
      const x = i % FW, y = Math.floor(i / FW);
      // keep ink pixels that are inside the shape (eyes/mouth), drop the outer ring
      const n = [src.get(x + 1, y), src.get(x - 1, y), src.get(x, y + 1), src.get(x, y - 1)];
      if (n.some((v) => v === null)) pix.data[i] = null;
    }
  }
  if (ps.water > 0) waterline(pix, ps.water, ps.ripple, ps.murk);
  if (ps.drips) {
    const bb = pix.bounds();
    if (bb) {
      pix.set(bb.x0 + 1, bb.y1 + 2, 'water-3').set(bb.x1 - 1, bb.y1 + 1, 'water-3').set(bb.x0 + 4, bb.y1 + 3, 'water-3');
      pix.set(bb.x1 - 3, bb.y1 + 3, 'water-2');
    }
  }
  // Keep the transparent border.
  for (let i = 0; i < FW; i++) { pix.set(i, 0, null); pix.set(i, FH - 1, null); pix.set(0, i, null); pix.set(FW - 1, i, null); }
  const clamp = (v: [number, number]): [number, number] => [Math.max(0, Math.min(FW - 1, v[0])), Math.max(0, Math.min(FH - 1, v[1]))];
  return {
    pix,
    points: { mouth: clamp(pts.mouth), head: clamp(pts.head), belly: clamp(pts.belly) },
    front,
    hat: !ps.under && !ps.noHat,
  };
}
