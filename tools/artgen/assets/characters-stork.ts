/**
 * The silly stork (PRD §6.4, B.2). Goofy, round and friendly (SK-07): a round white body,
 * ink wing tips, long orange legs, an orange beak with a red tip and a big comic eye.
 * Built from a pose: leg joints, neck curve, head position, beak direction, wings.
 */
import { Pix } from '../lib/pixel.ts';
import type { FrameResult } from '../lib/types.ts';

const K = 'ink', K2 = 'ink-2', W = 'white', S2 = 'stone-2', S1 = 'stone-1';
const O = 'orange', OD = 'p3-dark', R = 'red';

type Pt = [number, number];

const inE = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => {
  const a = (x - cx) / rx, b = (y - cy) / ry;
  return a * a + b * b <= 1;
};

/** White feathered ellipse, shaded bottom-right with stone-2 / stone-1. */
function puffy(p: Pix, cx: number, cy: number, rx: number, ry: number, deep = true) {
  for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
    if (!inE(x, y, cx, cy, rx, ry)) continue;
    let c = W;
    if (!inE(x, y, cx - 1.5, cy - 1.5, rx, ry)) c = S2;
    if (deep && !inE(x, y, cx - 0.6, cy - 0.6, rx, ry) && (y - cy) > ry * 0.3) c = S1;
    p.set(x, y, c);
  }
}

function poly(p: Pix, pts: Pt[], c: string | ((x: number, y: number) => string | null)) {
  const ys = pts.map((q) => q[1]), xs = pts.map((q) => q[0]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) {
      let inside = false;
      const px = x + 0.5, py = y + 0.5;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) continue;
      const v = typeof c === 'string' ? c : c(x, y);
      if (v) p.set(x, y, v);
    }
  }
}

function thick(p: Pix, a: Pt, b: Pt, c: string, w = 1) {
  p.line(a[0], a[1], b[0], b[1], c);
  if (w > 1) p.line(a[0] + 1, a[1], b[0] + 1, b[1], c);
}

function bez(a: Pt, c: Pt, b: Pt, t: number): Pt {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

// ---------------------------------------------------------------- pose

interface Leg { hip: Pt; knee: Pt; foot: Pt; toes: number /* toe direction: 1 forward, 0 dangling */ }

type Wings = 'fold' | 'half' | 'up' | 'spread' | 'puff';
type Eye = 'open' | 'wide' | 'happy' | 'closed';
type Head = 'side' | 'front' | 'back';

interface StorkPose {
  /** Body center. */
  body: Pt;
  puff: number;
  legs: [Leg, Leg]; // far, near
  head: Pt;
  /** Neck control point (relative bend). */
  neckBend: Pt;
  /** Beak tip relative to the head center. */
  beak: Pt;
  beakOpen: number;
  eye: Eye;
  turn: Head;
  wings: Wings;
}

const GROUND = 45;

function standLegs(dx = 0, dy = 0): [Leg, Leg] {
  return [
    { hip: [18 + dx, 30 + dy], knee: [19 + dx, 38 + dy / 2], foot: [18, GROUND], toes: 1 },
    { hip: [22 + dx, 30 + dy], knee: [23 + dx, 38 + dy / 2], foot: [22, GROUND], toes: 1 },
  ];
}

const STAND: StorkPose = {
  body: [20, 25.5], puff: 0, legs: standLegs(), head: [33, 9], neckBend: [1, 0],
  beak: [12, 3.5], beakOpen: 0, eye: 'open', turn: 'side', wings: 'fold',
};

const sp = (o: Partial<StorkPose>): StorkPose => ({ ...STAND, ...o });

/** A walking leg at phase t (0..1): stance 0..0.5, swing 0.5..1 with a goofy high knee. */
function walkLeg(hip: Pt, t: number, stride = 7): Leg {
  t = ((t % 1) + 1) % 1;
  if (t < 0.5) {
    const s = t / 0.5; // foot slides back under the body
    const fx = hip[0] + stride / 2 - stride * s;
    return { hip, knee: [(hip[0] + fx) / 2 + 1, (hip[1] + GROUND) / 2], foot: [Math.round(fx), GROUND], toes: 1 };
  }
  // Goofy high step: the knee swings up to belly height, the foot dangles below it.
  const s = (t - 0.5) / 0.5;
  const lift = Math.sin(s * Math.PI);
  const kx = hip[0] + 1 + 6 * lift + (s - 0.5) * 2, ky = hip[1] + 8 - 7 * lift;
  const fx = kx - 1 - 2 * lift, fy = Math.min(GROUND, ky + 7);
  return { hip, knee: [kx, ky], foot: [fx, fy], toes: lift > 0.3 ? 0 : 1 };
}

function walkPose(f: number, carry: boolean): StorkPose {
  const t = f / 6;
  const bob = [0, -1, -1, 0, -1, -1][f];
  const body: Pt = [20, 25.5 + bob];
  const hipY = 30 + bob;
  const legs: [Leg, Leg] = [walkLeg([18, hipY], t + 0.5), walkLeg([22, hipY], t)];
  const nod = [0, 1, 2, 0, 1, 2][f];
  if (carry) {
    return sp({ body, legs, head: [33 + nod * 0.5, 8 + bob * 0.5], beak: [11, 2], neckBend: [2, 0], eye: f % 3 === 2 ? 'happy' : 'open' });
  }
  return sp({ body, legs, head: [32 + nod, 9 + bob * 0.5 + (nod === 2 ? 1 : 0)], beak: [12, 3.5 + nod * 0.5] });
}

const POSES: Record<string, (f: number) => StorkPose> = {
  walk: (f) => walkPose(f, false),
  'carry-walk': (f) => walkPose(f, true),
  look: (f) => [
    sp({ head: [32, 8], beak: [12, 2] }),
    sp({ head: [31, 8], turn: 'front', beak: [0, 6], eye: 'open' }),
    sp({ head: [29, 8], turn: 'back', beak: [-11, 3], neckBend: [-1, 0] }),
    sp({ head: [31, 8], turn: 'front', beak: [0, 6], eye: 'wide' }),
  ][f],
  pick: (f) => [
    sp({ head: [35, 14], beak: [10, 7], neckBend: [1, -1] }),
    sp({ head: [37, 23], beak: [6, 9], neckBend: [2, -2], body: [20, 26.5] }),
    sp({ head: [38, 33], beak: [2, 10], neckBend: [2, -3], body: [20, 27.5], beakOpen: 1, eye: 'wide' }),
    sp({ head: [36, 21], beak: [9, 7], neckBend: [2, -2], body: [20, 26.5], eye: 'happy' }),
  ][f],
  'one-leg': (f) => sp({
    legs: [
      { hip: [21, 30], knee: [27, 33], foot: [26, 39], toes: 0 },
      { hip: [19, 30], knee: [20, 38], foot: [19, GROUND], toes: 1 },
    ],
    body: [20, 25 + f * 0.5], puff: 0.5 - f * 0.5, head: [32, 8 + f], beak: [12, 2 + f], eye: f === 0 ? 'happy' : 'closed',
  }),
  startled: (f) => [
    sp({ puff: 2, eye: 'wide', beakOpen: 2, head: [31, 7], beak: [12, 1], wings: 'puff' }),
    sp({ puff: 2, eye: 'wide', beakOpen: 2, head: [31, 4], beak: [12, 0], body: [20, 22], wings: 'half',
      legs: [{ hip: [18, 27], knee: [17, 34], foot: [18, 41], toes: 0 }, { hip: [22, 27], knee: [22, 34], foot: [23, 41], toes: 0 }] }),
    sp({ puff: 1.5, eye: 'wide', beakOpen: 1, head: [31, 5], beak: [12, 1], body: [20, 23], wings: 'up',
      legs: [{ hip: [18, 28], knee: [17, 35], foot: [18, 42], toes: 0 }, { hip: [22, 28], knee: [22, 35], foot: [23, 43], toes: 0 }] }),
    sp({ puff: 1, eye: 'wide', beakOpen: 0, head: [32, 8], beak: [12, 2], wings: 'half' }),
  ][f],
  takeoff: (f) => [
    sp({ body: [20, 28], legs: [
      { hip: [18, 32], knee: [22, 38], foot: [18, GROUND], toes: 1 },
      { hip: [22, 32], knee: [26, 38], foot: [22, GROUND], toes: 1 }], head: [34, 13], beak: [12, 3], wings: 'half' }),
    sp({ body: [21, 23], head: [35, 10], beak: [11, 2], wings: 'up', legs: [
      { hip: [19, 28], knee: [17, 35], foot: [15, 42], toes: 0 },
      { hip: [23, 28], knee: [21, 35], foot: [19, 43], toes: 0 }] }),
    sp({ body: [21, 21], head: [35, 10], beak: [11, 3], wings: 'spread', legs: [
      { hip: [19, 26], knee: [14, 30], foot: [9, 33], toes: 0 },
      { hip: [23, 26], knee: [18, 31], foot: [13, 35], toes: 0 }] }),
  ][f],
  land: (f) => [
    sp({ body: [20, 21], head: [32, 8], beak: [12, 3], wings: 'up', eye: 'wide', legs: [
      { hip: [18, 26], knee: [20, 33], foot: [21, 40], toes: 1 },
      { hip: [22, 26], knee: [24, 33], foot: [25, 41], toes: 1 }] }),
    sp({ body: [20, 27], head: [33, 12], beak: [12, 3], wings: 'half', legs: [
      { hip: [18, 31], knee: [22, 38], foot: [18, GROUND], toes: 1 },
      { hip: [22, 31], knee: [26, 38], foot: [22, GROUND], toes: 1 }] }),
    sp({ head: [33, 9], beak: [12, 3.5], eye: 'happy' }),
  ][f],
};

// ---------------------------------------------------------------- drawing

function drawLeg(p: Pix, l: Leg, c: string) {
  thick(p, l.hip, l.knee, c);
  thick(p, l.knee, l.foot, c);
  // Knee joint knob.
  p.set(Math.round(l.knee[0]), Math.round(l.knee[1]), c);
  const [fx, fy] = [Math.round(l.foot[0]), Math.round(l.foot[1])];
  if (l.toes === 1) p.set(fx + 1, fy, c).set(fx + 2, fy, c).set(fx - 1, fy, c);
  else p.set(fx, fy + 1, c).set(fx + 1, fy + 1, c);
}

function drawWings(p: Pix, body: Pt, wings: Wings, front: boolean) {
  const [bx, by] = body;
  if (wings === 'fold' || wings === 'puff') {
    if (!front) return;
    // Folded wing over the body side; black primaries trail to the back.
    poly(p, [[bx - 4, by - 5], [bx + 7, by - 4], [bx + 6, by + 1], [bx - 2, by + 3], [bx - 12, by + 3], [bx - 13, by + 1]], (x) =>
      x < bx - 4 ? K2 : x < bx - 2 ? S2 : null);
    // Wing edge line.
    p.line(bx - 3, by + 2, bx + 5, by + 1, S2);
    for (let x = bx - 12; x < bx - 4; x += 2) p.set(x, by + 2, K);
    if (wings === 'puff') {
      // ruffled feathers sticking out
      for (const [dx, dy] of [[-8, -6], [-3, -8], [3, -8], [8, -5], [10, 2], [-10, 5]] as Pt[]) p.set(bx + dx, by + dy, W);
    }
    return;
  }
  // Open wings use the same tapered wing as the flying stork.
  const tips: Record<string, { near: Pt; far: Pt }> = {
    half: { near: [-12, -8], far: [-6, -11] },
    up: { near: [-5, -17], far: [1, -16] },
    spread: { near: [-17, -4], far: [-9, -13] },
  };
  const t = tips[wings];
  if (front) wing(p, bx + 2, by - 2, t.near[0], t.near[1], 10, 7, false);
  else wing(p, bx + 4, by - 4, t.far[0], t.far[1], 9, 6, true);
}

function drawStorkPose(ps: StorkPose): { pix: Pix; beak: Pt; eye: Pt } {
  const p = new Pix(48, 48);
  const [bx, by] = ps.body;
  // Far leg, far wing.
  drawLeg(p, ps.legs[0], OD);
  if (ps.wings !== 'fold' && ps.wings !== 'puff') {
    const farLayer = new Pix(48, 48);
    drawWings(farLayer, ps.body, ps.wings, false);
    farLayer.outline(K);
    p.blit(farLayer, 0, 0);
  }
  // Tail.
  poly(p, [[bx - 6, by - 3], [bx - 14, by - 1], [bx - 13, by + 2], [bx - 6, by + 3]], W);
  p.set(bx - 13, by + 2, S2).set(bx - 12, by + 2, S2);
  // Body.
  const pr = ps.puff;
  puffy(p, bx, by, 9 + pr, 6.8 + pr * 0.7);
  if (pr > 0) {
    // Fluffed feather tufts along the back.
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (1.1 + i * 0.2);
      const x = Math.round(bx + Math.cos(a) * (10.5 + pr)), y = Math.round(by + Math.sin(a) * (7 + pr));
      p.set(x, y, W).set(x + 1, y + 1, W);
    }
  }
  // Neck: chain of circles from the shoulders to the head along a curve.
  const base: Pt = [bx + 6, by - 3];
  const [hx, hy] = ps.head;
  const ctrl: Pt = [(base[0] + hx) / 2 + ps.neckBend[0] * 2, (base[1] + hy) / 2 + ps.neckBend[1] * 2];
  for (let i = 0; i <= 14; i++) {
    const [x, y] = bez(base, ctrl, [hx, hy], i / 14);
    const r = 2.1 - i * 0.03;
    for (let yy = Math.floor(y - r); yy <= y + r; yy++) for (let xx = Math.floor(x - r); xx <= x + r; xx++) {
      if (!inE(xx, yy, x, y, r, r)) continue;
      p.set(xx, yy, inE(xx, yy, x - 1, y, r, r) ? W : S2);
    }
  }
  // Near leg (in front of the body's lower edge).
  drawLeg(p, ps.legs[1], O);
  // Head.
  const turn = ps.turn;
  puffy(p, hx, hy, 3.6, 3.4, false);
  // Beak.
  const [dx, dy] = ps.beak;
  const tip: Pt = [hx + dx, hy + dy];
  let beakPt: Pt = tip;
  if (turn === 'front') {
    // Beak pointing at the viewer: a short wedge below the head.
    poly(p, [[hx - 1.5, hy + 1], [hx + 2.5, hy + 1], [hx + 1, hy + 6]], O);
    p.set(Math.round(hx + 0.5), Math.round(hy + 5), R).set(Math.round(hx + 0.5), Math.round(hy + 6), R);
    beakPt = [Math.round(hx + 0.5), Math.round(hy + 5)];
  } else {
    const sgn = dx >= 0 ? 1 : -1;
    const root: Pt = [hx + sgn * 2.5, hy + 0.5];
    const len = Math.hypot(tip[0] - root[0], tip[1] - root[1]);
    const nx = (tip[0] - root[0]) / len, ny = (tip[1] - root[1]) / len;
    // Upper and lower mandibles; open spreads them.
    const open = ps.beakOpen;
    const upTip: Pt = [tip[0], tip[1] - open * 0.6];
    const loTip: Pt = [tip[0] - nx * 1.5, tip[1] + open * 1.4];
    poly(p, [[root[0], root[1] - 1.6], upTip, [root[0], root[1] + 0.6]], O);
    poly(p, [[root[0], root[1] + 0.4], loTip, [root[0], root[1] + 1.8]], OD);
    thick(p, [root[0], root[1] - 1], upTip, O);
    if (open < 0.5) thick(p, [root[0], root[1] + 1], loTip, O);
    // Red tip.
    p.set(Math.round(upTip[0]), Math.round(upTip[1]), R).set(Math.round(upTip[0] - nx), Math.round(upTip[1] - ny), R);
    if (open >= 0.5) p.set(Math.round(loTip[0]), Math.round(loTip[1]), R);
    beakPt = [Math.round(tip[0] - nx * 2), Math.round(tip[1] - ny * 2 + 1)];
  }
  p.outline(K);
  // Eye(s) after the outline.
  const eye = (ex: number, ey: number, mode: Eye, lookX: number) => {
    if (mode === 'happy') { p.set(ex - 1, ey, K).set(ex, ey - 1, K).set(ex + 1, ey, K); return; }
    if (mode === 'closed') { p.set(ex - 1, ey, K).set(ex, ey + 1, K).set(ex + 1, ey, K); return; }
    // Comic round eye: ink ring, white, small pupil.
    for (const [ox, oy] of [[-1, -2], [0, -2], [1, -2], [-2, -1], [2, -1], [-2, 0], [2, 0], [-2, 1], [2, 1], [-1, 2], [0, 2], [1, 2]] as Pt[]) p.set(ex + ox, ey + oy, K);
    for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) p.set(ex + xx, ey + yy, W);
    if (mode === 'wide') p.set(ex, ey, K);
    else p.set(ex + lookX, ey, K).set(ex + lookX, ey + 1, K);
  };
  let eyePt: Pt;
  if (turn === 'front') {
    eye(Math.round(hx - 2), Math.round(hy - 1), ps.eye, 0);
    eye(Math.round(hx + 3), Math.round(hy - 1), ps.eye, 0);
    eyePt = [Math.round(hx), Math.round(hy - 1)];
  } else if (turn === 'back') {
    eye(Math.round(hx - 1), Math.round(hy - 1), ps.eye, -1);
    eyePt = [Math.round(hx - 1), Math.round(hy - 1)];
  } else {
    eye(Math.round(hx + 1), Math.round(hy - 1), ps.eye, 1);
    eyePt = [Math.round(hx + 1), Math.round(hy - 1)];
  }
  // Front wing over the body.
  const wingLayer = new Pix(48, 48);
  drawWings(wingLayer, ps.body, ps.wings, true);
  if (ps.wings !== 'fold' && ps.wings !== 'puff') wingLayer.outline(K);
  p.blit(wingLayer, 0, 0);
  // Keep border clear.
  for (let i = 0; i < 48; i++) { p.set(i, 0, null).set(i, 47, null).set(0, i, null).set(47, i, null); }
  return { pix: p, beak: beakPt, eye: eyePt };
}

export function drawStork(anim: string, frame: number): FrameResult {
  const fn = POSES[anim];
  if (!fn) throw new Error(`No stork pose for "${anim}"`);
  const r = drawStorkPose(fn(frame));
  const cl = (v: Pt): [number, number] => [Math.max(0, Math.min(47, Math.round(v[0]))), Math.max(0, Math.min(47, Math.round(v[1])))];
  return { pix: r.pix, points: { beak: cl(r.beak), eye: cl(r.eye) } };
}

// ---------------------------------------------------------------- flying

/**
 * A tapered wing from the shoulder: white in front, black primaries at the tip and a black
 * trailing edge, like a real white stork. (dx, dy) = tip offset from the shoulder.
 */
function wing(p: Pix, sx: number, sy: number, dx: number, dy: number, rootW: number, tipW: number, dark: boolean) {
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  // Perpendicular pointing toward the back of the bird (left).
  let px = -uy, py = ux;
  if (px > 0) { px = -px; py = -py; }
  const f = 0.35; // part of the root width in front of the shoulder line
  const pts: Pt[] = [
    [sx - px * rootW * f, sy - py * rootW * f],
    [sx + dx - px * tipW * 0.3, sy + dy - py * tipW * 0.3],
    [sx + dx + ux * 1.5 + px * tipW * 0.3, sy + dy + uy * 1.5 + py * tipW * 0.3],
    [sx + dx + px * tipW * 0.8, sy + dy + py * tipW * 0.8],
    [sx + px * rootW * (1 - f), sy + py * rootW * (1 - f)],
  ];
  poly(p, pts, (x, y) => {
    const rx = x + 0.5 - sx, ry = y + 0.5 - sy;
    const t = (rx * ux + ry * uy) / len; // 0 at the shoulder, 1 at the tip
    const w = rootW + (tipW - rootW) * Math.max(0, Math.min(1, t));
    const u = (rx * px + ry * py) / w + f; // 0 front edge … 1 back edge
    if (t > 0.66) return (Math.round(rx * px + ry * py) % 3 === 0 && t > 0.8) ? K : K2;
    if (u > 0.78) return K2;
    if (dark) return u > 0.5 ? S1 : S2;
    return u > 0.55 ? S2 : W;
  });
}

export function drawStorkFly(frame: number): Pix {
  const p = new Pix(64, 40);
  const bob = [1, 0, -1, 0][frame];
  const bx = 29, by = 20 + bob;
  // Wing tips per frame (relative to the shoulder): far wing (behind, up) and near wing (front, down).
  const far: Pt[] = [[-7, -15], [-5, -12], [-2, -5], [-5, -11]];
  const nearW: Pt[] = [[-9, -14], [-6, 14], [-3, 16], [-6, 13]];
  // Far wing behind everything.
  const fw = new Pix(64, 40);
  wing(fw, bx + 1, by - 2, far[frame][0], far[frame][1], 11, 8, true);
  fw.outline(K);
  p.blit(fw, 0, 0);
  // Legs trailing behind.
  p.line(bx - 6, by + 2, bx - 21, by + 4, O);
  p.line(bx - 6, by + 3, bx - 20, by + 5, OD);
  p.set(bx - 22, by + 4, O).set(bx - 21, by + 5, O);
  // Tail.
  poly(p, [[bx - 6, by - 2], [bx - 13, by - 1], [bx - 12, by + 2], [bx - 6, by + 2]], W);
  // Body.
  puffy(p, bx, by, 9, 4.8);
  // Neck stretched forward, head and beak.
  for (let i = 0; i <= 10; i++) p.ellipse(bx + 7 + i, by - 1 - i * 0.25, 1.8, 1.6, W);
  const hx = bx + 19, hy = by - 4;
  puffy(p, hx, hy, 3, 2.8, false);
  poly(p, [[hx + 2, hy - 1.2], [hx + 13, hy + 2], [hx + 2, hy + 1.6]], O);
  p.line(hx + 3, hy + 1, hx + 11, hy + 2, OD);
  p.set(hx + 12, hy + 2, R).set(hx + 11, hy + 2, R);
  p.outline(K);
  // Comic eye.
  for (const [ox, oy] of [[0, -2], [1, -2], [-1, -1], [2, -1], [-1, 0], [2, 0], [0, 1], [1, 1]] as Pt[]) p.set(hx + ox, hy + oy, K);
  p.set(hx, hy - 1, W).set(hx + 1, hy - 1, W).set(hx, hy, W).set(hx + 1, hy, K);
  // Near wing in front.
  const nw = new Pix(64, 40);
  wing(nw, bx + 1, by, nearW[frame][0], nearW[frame][1], 12, 9, false);
  nw.outline(K);
  p.blit(nw, 0, 0);
  for (let i = 0; i < 64; i++) { p.set(i, 0, null).set(i, 39, null); }
  for (let i = 0; i < 40; i++) { p.set(0, i, null).set(63, i, null); }
  return p;
}
