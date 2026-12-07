/**
 * Critters (PRD §6.3, Appendix B.3): bugs, butterflies, dragonfly, snail, hedgehog, fish, ladybug.
 * Light comes from the top-left. Critters ≥ 8 px get a 1 px ink outline; tiny ones are plain pixels.
 */
import { Pix, type Color } from '../lib/pixel.ts';
import type { FrameCtx, GeneratorModule } from '../lib/types.ts';

type Key = Record<string, Color>;

const grid = (w: number, h: number, rows: string[], key: Key, x = 0, y = 0): Pix =>
  new Pix(w, h).stamp(rows, x, y, key);

// ---------------------------------------------------------------------------
// Tiny bugs (no outline)
// ---------------------------------------------------------------------------

function bugFly({ frame }: FrameCtx): Pix {
  const k: Key = { k: 'ink', i: 'ink-2', w: 'white', s: 'stone-2' };
  return frame === 0
    ? grid(4, 4, ['w..w', 'skks', '.ki.', '....'], k)
    : grid(4, 4, ['....', 'wkkw', 'skis', '....'], k);
}

function bugGnat({ frame }: FrameCtx): Pix {
  const k: Key = { k: 'ink', w: 'white' };
  return frame === 0 ? grid(3, 3, ['w.w', '.k.', '...'], k) : grid(3, 3, ['...', 'wkw', '...'], k);
}

function ladybug({ frame }: FrameCtx): Pix {
  // Seen from above: ink head on top, red shell with a highlight and spots; the shell wobbles as it walks.
  const k: Key = { k: 'ink', r: 'red', w: 'white' };
  return frame === 0
    ? grid(4, 4, ['.kk.', 'wrkr', 'rkrr', '.rr.'], k)
    : grid(4, 4, ['.kk.', 'wkrr', 'rrkr', '.rr.'], k);
}

// ---------------------------------------------------------------------------
// Butterfly (8×8, anchor 4,7): ink body, colored wings, white highlights
// ---------------------------------------------------------------------------

const BUTTERFLY: Record<string, { m: string; d: string; l: string }> = {
  yellow: { m: 'yellow', d: 'orange', l: 'white' },
  pink: { m: 'pink', d: 'red', l: 'white' },
  lilac: { m: 'lilac', d: 'purple', l: 'white' },
};

const BF_POSES: Record<string, string[]> = {
  // Wings wide open (from above).
  open: [
    '........',
    '.lm..mm.',
    '.mmkkmm.',
    '.mmkkmd.',
    '..dKKd..',
    '.ddKKdd.',
    '.dd..dd.',
    '........',
  ],
  // Wings tilting up: narrower and higher.
  half: [
    '........',
    '.lm..md.',
    '.mmkkmd.',
    '..mkkd..',
    '..dKKd..',
    '...KK...',
    '........',
    '........',
  ],
  // Wings together, seen edge-on above the body.
  closed: [
    '........',
    '...lm...',
    '...md...',
    '...kk...',
    '...KK...',
    '...KK...',
    '........',
    '........',
  ],
};

function butterfly({ variant, anim, frame }: FrameCtx): Pix {
  const c = BUTTERFLY[variant ?? 'yellow'];
  const key: Key = { k: 'ink', K: 'ink-2', m: c.m, d: c.d, l: c.l };
  // Resting butterflies slowly open and close their wings.
  const pose = anim === 'flap' ? ['open', 'half', 'closed', 'half'][frame] : ['open', 'half'][frame];
  return grid(8, 8, BF_POSES[pose], key);
}

// ---------------------------------------------------------------------------
// Dragonfly (12×8, anchor 6,7, facing right)
// ---------------------------------------------------------------------------

const DRAGON_BODY = [
  '............',
  '............',
  '............',
  '......tthh..',
  '..aAaAtthh..',
  '............',
];
const DRAGON_WINGS: Record<string, string[]> = {
  up: ['.HWW....WH..', '...WWW.WW...'],
  level: ['............', '.HWWWW.WWWH.'],
  mid: ['..HWW...WH..', '..WWWW.WWW..'],
};

function dragonfly({ anim, frame }: FrameCtx): Pix {
  const p = new Pix(12, 8);
  // Blue ringed abdomen, teal thorax, big round head.
  p.stamp(DRAGON_BODY, 0, 0, { a: 'p2-mid', A: 'p2-dark', t: 'water-2', h: 'p2-mid' });
  p.set(6, 3, 'water-3');
  p.outline('ink');
  // Big friendly eye with a glint.
  p.set(9, 3, 'ink').set(8, 3, 'p2-light');
  // Wings after the outline so they stay light and airy.
  const pose = anim === 'fly' ? (frame === 0 ? 'up' : 'level') : (frame === 0 ? 'up' : 'mid');
  p.stamp(DRAGON_WINGS[pose], 0, 1, { W: 'water-3', H: 'white' });
  return p;
}

// ---------------------------------------------------------------------------
// Snail (12×10, anchor 6,9, facing right): pastel shell spiral
// ---------------------------------------------------------------------------

// Hand-placed frames (outline included). k ink, S/D/L shell lilac/purple/white, P pink, c/b body cream/shade, e eye.
const SNAIL_KEY: Key = { k: 'ink', S: 'lilac', D: 'purple', L: 'white', P: 'pink', c: 'cream', b: 'wood-3', e: 'ink' };
const SNAIL_SHELL = [
  '...kkk......',
  '..kSSSk.....',
  '.kSLDDSk....',
  '.kSDSDSk....',
  '.kSDDSSk....',
  '.kSPPPSk....',
];
const SNAIL: Record<string, string[]> = {
  walk: [
    '............',
    '........k.k.',
    '........k.k.',
    '........kkk.',
    '........cck.',
    '........cek.',
    '.......ccPk.',
    '.kcccccccck.',
    '..kkkkkkkk..',
  ],
  low: [
    '............',
    '............',
    '........k.k.',
    '........kkk.',
    '........cck.',
    '........cek.',
    '.......ccPk.',
    '.kcccccccck.',
    '..kkkkkkkk..',
  ],
  peek: [
    '............',
    '............',
    '............',
    '............',
    '........kk..',
    '........cek.',
    '.......ccPk.',
    '.kcccccccck.',
    '..kkkkkkkk..',
  ],
  tuck: [
    '............',
    '............',
    '............',
    '............',
    '............',
    '............',
    '........kk..',
    '........cck.',
    '........kk..',
  ],
};

function drawSnail(body: string | null, ripple = -1, shellY = 1): Pix {
  const p = new Pix(12, 10);
  if (body) p.stamp(SNAIL[body], 0, 0, SNAIL_KEY);
  p.stamp(SNAIL_SHELL, 0, shellY, SNAIL_KEY);
  // Shell alone on the ground: close it at the bottom.
  if (!body) p.stamp(['..kkkkk.'], 0, shellY + 6, SNAIL_KEY);
  // A lighter ripple travels along the foot while crawling.
  if (ripple >= 0 && p.get(ripple, 7) === 'cream') p.set(ripple, 7, 'wood-3');
  return p;
}

function snail({ anim, frame }: FrameCtx): Pix {
  if (anim === 'crawl') return drawSnail(frame === 2 ? 'low' : 'walk', [2, 4, 6, 8][frame]);
  if (anim === 'hide') return frame === 2 ? drawSnail(null, -1, 2) : drawSnail(frame === 0 ? 'low' : 'peek');
  if (anim === 'shell') return drawSnail(null, -1, 2);
  // emerge
  return drawSnail(['tuck', 'peek', 'low'][frame], -1, frame === 0 ? 2 : 1);
}

// ---------------------------------------------------------------------------
// Hedgehog (16×12, anchor 8,11, facing right): round, cute face, curls into a ball
// ---------------------------------------------------------------------------

interface HogPose {
  /** 0 = walking shape, 1 = ball. */
  t: number;
  /** Body bob in px (negative = up). */
  bob: number;
  /** Feet phase (0/1), -1 = no feet. */
  feet: number;
  /** Snout lift for sniffing (0/1). */
  sniff: number;
}

function drawHedgehog(o: HogPose): Pix {
  const p = new Pix(16, 12);
  const t = o.t;
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const cx = lerp(6.0, 7.5), cy = lerp(5.5, 5.5) + o.bob;
  const rx = lerp(4.5, 3.6), ry = lerp(3.0, 3.1);
  // Spiny dome.
  const body = new Pix(16, 12);
  body.ellipse(cx, cy, rx, ry, 'wood-1');
  // Spike tips poking out, pointing up and back (all around once curled).
  const n = Math.round(lerp(5, 10));
  for (let i = 0; i < n; i++) {
    const a0 = lerp(Math.PI * 1.0, Math.PI * 0.75), a1 = lerp(Math.PI * 1.75, Math.PI * 2.25);
    const a = a0 + (a1 - a0) * (i / (n - 1));
    const sx = Math.round(cx + Math.cos(a) * (rx + 0.6) - 0.3);
    const sy = Math.round(cy + Math.sin(a) * (ry + 0.6));
    if (sy >= 2 && sy <= 9 && sx >= 2 && sx <= 13) body.set(sx, sy, 'wood-1');
  }
  // Spine streaks sloping back, lit from the top-left.
  for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
    if (body.get(x, y) === null) continue;
    const lx = (x - cx) / rx, ly = (y - cy) / ry;
    const light = -(lx + ly * 1.2);
    const streak = (((x - y) % 3) + 3) % 3 === 0;
    let c: string;
    if (light > 0.7) c = streak ? 'wood-3' : 'wood-2';
    else if (light > -0.4) c = streak ? 'wood-2' : 'wood-1';
    else c = streak ? 'wood-1' : 'wood-0';
    body.set(x, y, c);
  }
  p.blit(body, 0, 0);

  // Face on the right: it tucks away as the hedgehog curls.
  const face = Math.max(0, 1 - t * 1.5);
  if (face > 0) {
    const fx = 10.0 - (1 - face) * 1.6, fy = cy + 1.0;
    p.ellipse(fx, fy, 1.4 + face * 0.9, 1.2 + face * 0.6, 'cream');
    if (face > 0.5) {
      p.set(Math.round(fx) - 1, Math.round(fy) - 1, 'white');
      p.set(Math.round(fx), Math.round(fy) - 1, 'white');
      // Pointy snout ending in a little ink nose.
      const sy = Math.round(fy) - o.sniff;
      p.set(Math.round(fx) + 2, sy, 'cream');
      p.set(Math.round(fx) + 3, sy, 'ink');
    }
  }
  // Little feet.
  if (o.feet >= 0) {
    // Feet stay on the ground (row 9) even when the body bobs up.
    for (const x of o.feet === 0 ? [4, 8] : [5, 9]) for (let y = Math.round(cy + ry + 0.5); y <= 9; y++) p.set(x, y, 'wood-0');
  }
  p.outline('ink');
  if (face > 0.5) {
    const fx = Math.round(10.0 - (1 - face) * 1.6), ey = Math.round(cy);
    p.set(fx, ey, 'ink');
    p.set(fx + 1, ey + 1, 'pink');
  } else if (face > 0) {
    // Peeking out: a sleepy closed eye.
    p.set(Math.round(cx + rx - 1), Math.round(cy + 1), 'ink');
  }
  return p;
}

function hedgehog({ anim, frame }: FrameCtx): Pix {
  if (anim === 'walk') return drawHedgehog({ t: 0, bob: [0, -1, 0, -1][frame], feet: frame % 2, sniff: 0 });
  if (anim === 'sniff') return drawHedgehog({ t: 0, bob: 0, feet: 0, sniff: frame });
  if (anim === 'curl') return drawHedgehog({ t: [0.25, 0.55, 0.8][frame], bob: 0, feet: frame === 0 ? 0 : -1, sniff: 0 });
  if (anim === 'ball') return drawHedgehog({ t: 1, bob: 0, feet: -1, sniff: 0 });
  return drawHedgehog({ t: [0.8, 0.5, 0.2][frame], bob: 0, feet: frame === 2 ? 0 : -1, sniff: 0 });
}

// ---------------------------------------------------------------------------
// Fish (12×8, anchor 6,7, facing right): an orange fish jumping out of the pond
// ---------------------------------------------------------------------------

// Hand-placed poses (8×4, head on the right): rising nose-up, arched at the top, nose-down, diving.
const FISH_POSES = [
  [
    '.....loo',
    '...looeo',
    'r.oooco.',
    'rrocc...',
  ],
  [
    '...llo..',
    'r.loooeo',
    'rrooooo.',
    'r..ccc..',
  ],
  [
    'r.ll....',
    'rlooo...',
    '..oooeo.',
    '...cccoo',
  ],
  [
    'r.......',
    'rlo.....',
    '.looo...',
    '..ccoeoo',
  ],
];
const FISH_KEY: Key = { r: 'red', o: 'orange', l: 'p3-light', e: 'ink', c: 'cream' };

function fish({ frame }: FrameCtx): Pix {
  const p = new Pix(12, 8).stamp(FISH_POSES[frame], 2, 2, FISH_KEY);
  p.outline('ink');
  // Water drops flying off.
  const drops: [number, number][][] = [[[1, 6], [3, 6]], [[1, 1], [10, 6]], [[10, 1], [1, 4]], [[1, 4], [6, 1]]];
  for (const [x, y] of drops[frame]) if (p.get(x, y) === null) p.set(x, y, 'water-3');
  return p;
}

export const module: GeneratorModule = {
  generators: {
    'bug-fly': bugFly,
    'bug-gnat': bugGnat,
    butterfly,
    dragonfly,
    snail,
    hedgehog,
    fish,
    ladybug,
  },
};
