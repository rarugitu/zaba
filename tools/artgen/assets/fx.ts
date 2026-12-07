/**
 * Shadows (Appendix B.2) and effects (Appendix B.5).
 * Shadows use only the special 'shadow' tone. Effects use palette colors; light comes from the top-left.
 */
import { Pix, rng, hashSeed, type Color } from '../lib/pixel.ts';
import type { FrameCtx, GeneratorModule } from '../lib/types.ts';

type Key = Record<string, Color>;

/** Player color ramps (same as the frog swap in art/palette.json). */
const PLAYER: Record<string, { dark: string; mid: string; light: string }> = {
  p1: { dark: 'p1-dark', mid: 'p1-mid', light: 'p1-light' },
  p2: { dark: 'p2-dark', mid: 'p2-mid', light: 'p2-light' },
  p3: { dark: 'p3-dark', mid: 'orange', light: 'p3-light' },
  p4: { dark: 'p4-dark', mid: 'purple', light: 'lilac' },
};
const player = (v: string | null) => PLAYER[v ?? 'p1'];

// ---------------------------------------------------------------------------
// Shadows
// ---------------------------------------------------------------------------

/** A pixel ellipse exactly w×h, placed with its top-left at (x0, y0). */
function ellipseBox(p: Pix, x0: number, y0: number, w: number, h: number, c: Color): Pix {
  for (let j = 0; j < h; j++) {
    const dy = (j + 0.5 - h / 2) / (h / 2);
    const half = (w / 2) * Math.sqrt(Math.max(0, 1 - dy * dy)) + 0.5;
    for (let i = 0; i < w; i++) if (Math.abs(i + 0.5 - w / 2) <= half) p.set(x0 + i, y0 + j, c);
  }
  return p;
}

/** Shadow of size w×h centered in a W×H frame. */
const centeredShadow = (W: number, H: number, w: number, h: number) =>
  ellipseBox(new Pix(W, H), Math.round((W - w) / 2), Math.round((H - h) / 2), w, h, 'shadow');

const FROG_SHADOWS: Record<string, [number, number]> = { l: [12, 4], m: [10, 3], s: [8, 2] };
const STORK_SHADOWS: Record<string, [number, number]> = { l: [28, 7], m: [22, 6], s: [16, 4] };

function shadowFrog({ variant }: FrameCtx): Pix {
  const [w, h] = FROG_SHADOWS[variant ?? 'l'];
  return centeredShadow(12, 4, w, h);
}

function shadowStork({ variant }: FrameCtx): Pix {
  const [w, h] = STORK_SHADOWS[variant ?? 'l'];
  return centeredShadow(28, 7, w, h);
}

const shadowSmall = (): Pix => centeredShadow(6, 2, 6, 2);

/**
 * The stork seen from above with its wings spread (64×24), flying toward the top of the screen:
 * long beak and neck in front, round body, legs trailing behind, fingered wing tips.
 */
function shadowStorkFlying(): Pix {
  const p = new Pix(64, 24);
  const S = 'shadow';
  // Mirror helper: d = distance from the body's center line (columns 31 | 32).
  const both = (d: number, y: number) => { p.set(31 - d, y, S); p.set(32 + d, y, S); };
  const span = (d: number, y0: number, y1: number) => { for (let y = Math.round(y0); y <= Math.round(y1); y++) both(d, y); };
  // Wings: gently arched leading edge, scalloped trailing edge.
  for (let d = 0; d <= 23; d++) {
    const top = 8.6 - 2.1 * Math.sin((Math.PI * d) / 34);
    const bot = 15.2 - 1.5 * (d / 23) - (d > 5 && d % 4 === 1 ? 1 : 0);
    span(d, top, bot);
  }
  // Primary feathers: four fingers fanning out from the wing tip.
  for (let k = 0; k < 4; k++) {
    const len = [30, 31, 30, 28][k];
    for (let d = 24; d <= len; d++) {
      const y = 7.6 + k * 1.6 + (d - 23) * (k - 1.2) * 0.22;
      both(d, Math.round(y));
    }
  }
  // Body.
  for (let y = 7; y <= 16; y++) {
    const half = y < 9 || y > 14 ? 1 : 2;
    for (let d = 0; d <= half; d++) both(d, y);
  }
  // Long neck, head and beak (pointing to the top of the screen).
  span(0, 2, 7);
  both(1, 3); both(1, 4);
  span(0, 0, 1);
  // Tail and long trailing legs with little feet.
  both(1, 17); both(2, 17); both(0, 17);
  span(0, 18, 22);
  both(1, 23);
  return p;
}

// ---------------------------------------------------------------------------
// Dust, splashes, ripples, bubbles
// ---------------------------------------------------------------------------

/** Soft round puff: shaded body with a lit top-left. */
function puff(p: Pix, cx: number, cy: number, r: number, base: string, light: string) {
  if (r < 0.75) { p.set(cx, cy, light); return; }
  p.ellipse(cx, cy, r, r * 0.85, base);
  p.ellipse(cx - r * 0.3, cy - r * 0.3, r * 0.65, r * 0.55, light);
}

function fxDust({ frame }: FrameCtx): Pix {
  const p = new Pix(8, 6);
  const B = 'wood-3', L = 'cream';
  if (frame === 0) {
    puff(p, 2.5, 4, 1.3, B, L); puff(p, 4.5, 4, 1.3, B, L);
  } else if (frame === 1) {
    puff(p, 1.5, 3.5, 1.6, B, L); puff(p, 5.5, 3.5, 1.6, B, L); p.set(3, 5, B).set(4, 5, B);
  } else if (frame === 2) {
    puff(p, 1, 3, 1.4, B, L); puff(p, 6, 3, 1.4, B, L); p.set(3, 4, L);
  } else {
    p.set(0, 2, L).set(1, 3, B).set(7, 2, L).set(6, 3, B).set(4, 4, B);
  }
  return p;
}

/**
 * Clean 1px ellipse ring; the far (top) half catches the light, the near half is foam.
 * `dash` > 0 breaks the ring into segments (a fading ripple).
 */
function ring(p: Pix, cx: number, cy: number, rx: number, ry: number, near: string, far: string, dash = 0) {
  const tmp = new Pix(p.w, p.h).ring(cx, cy, rx, ry, 'x');
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (tmp.get(x, y) === null) continue;
    if (dash && Math.floor((x + (y < cy + 0.5 ? 0 : dash)) / dash) % 2 === 1) continue;
    p.set(x, y, y + 0.5 < cy + 0.5 ? far : near);
  }
}

interface Drop { vx: number; up: number; big?: boolean }
interface SplashCfg { w: number; h: number; ax: number; ay: number; frames: number; drops: Drop[]; rings: [number, number][] }

/**
 * Splash: water droplets thrown up in arcs (a crown that breaks into drops), with a foam ring spreading on the water.
 * Each drop follows a real arc: `up` is its peak height in px, `vx` its sideways speed in px per frame.
 */
function splash(cfg: SplashCfg, frame: number): Pix {
  const p = new Pix(cfg.w, cfg.h);
  const cx = cfg.ax - 0.5, base = cfg.ay - 0.5;
  const F = 'water-3', W = 'white';
  const [rx, ry] = cfg.rings[frame];
  // Keep the ring inside the frame's transparent border.
  if (rx > 0) ring(p, cx, base - 1, rx, Math.min(ry, cfg.h - 2 - (base - 1) + 0.4), F, W, frame === cfg.frames - 1 ? 2 : 0);
  // Gravity chosen so the tallest drop lands just as the animation ends.
  const T = cfg.frames - 0.3;
  const tau = frame + 0.8;
  for (const d of cfg.drops) {
    // up = vy² / 2g and flight time 2·vy/g, scaled so taller drops fly longer.
    const flight = T * Math.sqrt(d.up / Math.max(...cfg.drops.map((q) => q.up)));
    const g = (8 * d.up) / (flight * flight);
    const vy = (g * flight) / 2;
    const y = base - (vy * tau - (g * tau * tau) / 2);
    const x = cx + d.vx * tau;
    if (y > base - 0.5) continue;
    const px = Math.round(x), py = Math.round(y);
    const rising = vy - g * tau > 0;
    // While rising early on, a sheet of water still connects the drop to the surface (the crown).
    if (frame <= 1 && rising) p.line(Math.round(cx + d.vx * 0.4), Math.round(base - 1), px, py + 1, F);
    p.set(px, py, W);
    if (d.big) p.set(px, py + (rising ? 1 : -1), F);
  }
  return p;
}

const SPLASH_S: SplashCfg = {
  w: 16, h: 12, ax: 8, ay: 10, frames: 5,
  drops: [
    { vx: 0, up: 7.5, big: true }, { vx: -0.7, up: 5.5 }, { vx: 0.8, up: 6 },
    { vx: -1.3, up: 3.5, big: true }, { vx: 1.4, up: 4 }, { vx: -0.3, up: 4.5 }, { vx: 0.4, up: 3 },
  ],
  rings: [[2, 0.9], [3, 1.2], [4.5, 1.5], [5.5, 1.7], [6.4, 1.9]],
};
const SPLASH_L: SplashCfg = {
  w: 24, h: 16, ax: 12, ay: 14, frames: 6,
  drops: [
    { vx: 0, up: 11.5, big: true }, { vx: -0.8, up: 9, big: true }, { vx: 0.9, up: 9.5 },
    { vx: -1.6, up: 6.5, big: true }, { vx: 1.7, up: 7, big: true }, { vx: -2.2, up: 4 }, { vx: 2.3, up: 4.5 },
    { vx: -0.4, up: 7 }, { vx: 0.5, up: 5.5 }, { vx: -1.1, up: 3 }, { vx: 1.2, up: 2.5 },
  ],
  rings: [[3, 1.3], [4.5, 1.6], [6, 2], [7.2, 2.3], [8.2, 2.5], [8.8, 2.6]],
};

const fxSplashS = ({ frame }: FrameCtx) => splash(SPLASH_S, frame);
const fxSplashL = ({ frame }: FrameCtx) => splash(SPLASH_L, frame);

function fxRipple({ frame }: FrameCtx): Pix {
  const p = new Pix(16, 8);
  const cx = 7.5, cy = 3.5;
  const outer: [number, number][] = [[3, 1.6], [4.6, 1.9], [5.9, 2.3], [6.5, 2.5]];
  const [rx, ry] = outer[frame];
  // The last frame breaks up as the ripple fades.
  ring(p, cx, cy, rx, ry, 'water-3', 'white', frame === 3 ? 2 : 0);
  return p;
}

function fxBubble({ frame }: FrameCtx): Pix {
  const k: Key = { a: 'water-3', w: 'white' };
  const rows = [['...', '...', '.w.'], ['.a.', 'w.a', '.a.'], ['w.a', '...', 'a.w']][frame];
  return new Pix(3, 3).stamp(rows, 0, 0, k);
}

// ---------------------------------------------------------------------------
// Sparkles, pollen, seeds
// ---------------------------------------------------------------------------

function fxSparkle({ frame }: FrameCtx): Pix {
  const k: Key = { y: 'yellow', w: 'white' };
  const rows = [
    ['.....', '.....', '..w..', '.....', '.....'],
    ['.....', '..y..', '.ywy.', '..y..', '.....'],
    ['..y..', '..y..', 'yywyy', '..y..', '..y..'],
    ['.y...', '....y', '..w..', 'y....', '...y.'],
  ][frame];
  return new Pix(5, 5).stamp(rows, 0, 0, k);
}

const fxPollen = (): Pix => new Pix(2, 2).stamp(['wy', 'yy'], 0, 0, { y: 'yellow', w: 'white' });

function fxSeed({ frame }: FrameCtx): Pix {
  // Dandelion seed: a white fluffy tuft on a thin stalk with a brown seed, swaying.
  const k: Key = { w: 'white', s: 'stone-2', n: 'wood-2' };
  return new Pix(3, 3).stamp(frame === 0 ? ['w.w', '.w.', '.n.'] : ['ww.', '.w.', '..n'], 0, 0, k);
}

// ---------------------------------------------------------------------------
// Notes, hearts, Zzz
// ---------------------------------------------------------------------------

function fxNote({ variant }: FrameCtx): Pix {
  const c = player(variant);
  // An eighth note: head at the bottom-left, stem, and a flag hanging to the right.
  const p = new Pix(6, 8).stamp(
    ['......', '..mmm.', '..m.m.', '..m...', '..m...', '.lm...', '.md...', '......'],
    0, 0, { m: c.mid, l: c.light, d: c.dark },
  );
  return p.outline('ink');
}

function fxHeart({ frame }: FrameCtx): Pix {
  const k: Key = { k: 'ink', p: 'pink', w: 'white', r: 'red' };
  const rows = frame === 0
    ? ['.kk.kk.', 'kwpkppk', 'kpppprk', '.kpprk.', '..kpk..', '...k...']
    : ['.......', '..k.k..', '.kwkpk.', '.kpprk.', '..kpk..', '...k...'];
  return new Pix(7, 6).stamp(rows, 0, 0, k);
}

function fxZzz({ frame }: FrameCtx): Pix {
  const p = new Pix(8, 8);
  const z = ['www', '..w', '.w.', 'www'];
  const Z = ['wwww', '..w.', '.w..', 'wwww'];
  // A small z drifting up and to the right, then a big Z; white with an ink outline.
  if (frame === 0) p.stamp(z, 2, 2, { w: 'white' });
  else if (frame === 1) p.stamp(z, 3, 2, { w: 'white' });
  else p.stamp(Z, 2, 2, { w: 'white' });
  p.outline('ink');
  return p;
}

// ---------------------------------------------------------------------------
// "This is me" markers
// ---------------------------------------------------------------------------

// Ground ring around a frog (hand-placed ellipses): l = far side (light), m = near side (body color), w = twinkle.
const ME_RING = [
  [
    '....................',
    '......lllllwll......',
    '...lll........lll...',
    '.ll..............ll.',
    '.mm..............mm.',
    '...mmm........mmm...',
    '......mmwmmmmm......',
    '....................',
  ],
  [
    '....................',
    '....................',
    '.....llllllllwl.....',
    '..lll..........lll..',
    '..mmm..........mmm..',
    '.....mmmmwmmmmm.....',
    '....................',
    '....................',
  ],
];

function fxMeRing({ variant, frame }: FrameCtx): Pix {
  const c = player(variant);
  // Breathes in and out: big ring, then a slightly smaller one.
  return new Pix(20, 8).stamp(ME_RING[frame], 0, 0, { l: c.light, m: c.mid, w: 'white' });
}

function fxMeArrow({ variant, frame }: FrameCtx): Pix {
  const c = player(variant);
  const k: Key = { k: 'ink', l: c.light, m: c.mid, d: c.dark };
  const rows = frame === 0
    ? ['kkkkkkk', 'klmmmdk', '.kmmdk.', '..kdk..', '...k...']
    : ['.......', 'kkkkkkk', 'klmmmdk', '.kmmdk.', '..kkk..'];
  return new Pix(7, 5).stamp(rows, 0, 0, k);
}

// ---------------------------------------------------------------------------
// Fly Feast jar (v1.1): 8 fill levels
// ---------------------------------------------------------------------------

/** Bug slots from the bottom up (x, y of the bug's body), filled in a stable order. */
function jarSlots(): [number, number][] {
  const r = rng(hashSeed('fx-jar'));
  const slots: [number, number][] = [];
  for (let layer = 0; layer < 6; layer++) {
    const y = 16 - layer * 2;
    const row: [number, number][] = [];
    for (let x = 3 + (layer % 2); x <= 11; x += 3) row.push([x, y]);
    // Shuffle within the layer so it fills unevenly, like real bugs.
    for (let i = row.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [row[i], row[j]] = [row[j], row[i]]; }
    slots.push(...row);
  }
  return slots;
}
const JAR_SLOTS = jarSlots();

function fxJar({ frame }: FrameCtx): Pix {
  const p = new Pix(16, 20);
  // Glass body (rounded), neck and lid.
  p.rect(4, 5, 8, 1, 'water-3');
  p.rect(3, 6, 10, 1, 'water-3');
  p.rect(2, 7, 12, 10, 'water-3');
  p.rect(3, 17, 10, 1, 'water-3');
  p.outline('ink');
  // Lid on top of the glass: wood with a lit top.
  p.rect(3, 2, 10, 1, 'wood-3');
  p.rect(3, 3, 10, 1, 'wood-2');
  p.set(3, 3, 'wood-1').set(12, 3, 'wood-1');
  p.rect(2, 1, 12, 1, 'ink').rect(2, 4, 12, 1, 'ink').set(2, 2, 'ink').set(2, 3, 'ink').set(13, 2, 'ink').set(13, 3, 'ink');
  // Inside shading on the right.
  for (let y = 7; y <= 16; y++) p.set(12, y, 'water-2');
  p.set(11, 17, 'water-2').set(12, 6, 'water-2');
  // Bugs: level 0 is empty, level 7 is full.
  const n = Math.round((frame / 7) * JAR_SLOTS.length);
  for (let i = 0; i < n; i++) {
    const [x, y] = JAR_SLOTS[i];
    p.set(x, y, 'ink').set(x + 1, y, 'ink');
    p.set(x + ((i % 2) ? 1 : 0), y - 1, 'stone-2');
  }
  // Glass shine over everything.
  for (let y = 8; y <= 13; y++) p.set(3, y, 'white');
  p.set(4, 7, 'white').set(3, 15, 'white');
  return p;
}

export const module: GeneratorModule = {
  generators: {
    'shadow-frog': shadowFrog,
    'shadow-stork': shadowStork,
    'shadow-small': shadowSmall,
    'shadow-stork-flying': shadowStorkFlying,
    'fx-dust': fxDust,
    'fx-splash-s': fxSplashS,
    'fx-splash-l': fxSplashL,
    'fx-ripple': fxRipple,
    'fx-bubble': fxBubble,
    'fx-sparkle': fxSparkle,
    'fx-pollen': fxPollen,
    'fx-seed': fxSeed,
    'fx-note': fxNote,
    'fx-heart': fxHeart,
    'fx-zzz': fxZzz,
    'fx-me-ring': fxMeRing,
    'fx-me-arrow': fxMeArrow,
    'fx-jar': fxJar,
  },
};
