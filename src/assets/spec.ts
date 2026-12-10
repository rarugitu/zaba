/**
 * Asset templates (PRD §7.3 and Appendix B) as data.
 *
 * This file is the single source of truth shared by:
 *  - the art generator (tools/artgen), which must produce sheets matching it,
 *  - the validator (AG-05), which checks generated and override PNGs against it,
 *  - the game, which uses it to find frames.
 *
 * Sheet layout (AT-07): rows are variant × animation × facing, in the order listed here;
 * columns are frames. Sheet width = cols × w, where cols = the largest frame count.
 */

export type Facing = 'D' | 'U' | 'S';

export interface AnimSpec {
  name: string;
  /** Facings drawn for this animation; empty = not directional. */
  facings: Facing[];
  frames: number;
  /** Time per frame in ms (whole 60 Hz ticks, AT-08). 0 = static. */
  ms: number;
  /** true = loop, false = play once, 'hold' = play once and hold the last frame. */
  loop: boolean | 'hold';
}

export type AssetGroup = 'character' | 'critter' | 'shadow' | 'tile' | 'prop' | 'fx' | 'ui' | 'icon';

export interface AssetSpec {
  id: string;
  group: AssetGroup;
  w: number;
  h: number;
  /** Ground contact point from the frame's top-left (AT-02). */
  anchor: [number, number];
  anims: AnimSpec[];
  /** Named variants (colors, sizes, tile indices). Each variant repeats all animation rows. */
  variants?: string[];
  /** Attachment points stored per frame in the JSON (AT-03). */
  points?: string[];
  /** Tiles fill their frame edge to edge; sprites must leave a transparent border (AG-05). */
  tile?: boolean;
  /** Optional ground hitbox ellipse [w, h] centered on the anchor. */
  hitbox?: [number, number];
  /** Version 1.1 and later assets are generated but not used by v1.0. */
  since?: '1.1';
}

const A = (name: string, facings: Facing[], frames: number, ms: number, loop: boolean | 'hold' = false): AnimSpec =>
  ({ name, facings, frames, ms, loop });
const DUS: Facing[] = ['D', 'U', 'S'];
const DS: Facing[] = ['D', 'S'];
const D: Facing[] = ['D'];
const S: Facing[] = ['S'];
const NONE: Facing[] = [];

export const PLAYER_IDS = ['p1', 'p2', 'p3', 'p4'] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];
export const PLAYER_HATS: Record<PlayerId, string> = {
  p1: 'hat-flower', p2: 'hat-acorn', p3: 'hat-leaf', p4: 'hat-mushroom',
};

/** B.1 Frog. */
const FROG_ANIMS: AnimSpec[] = [
  A('idle', DUS, 4, 183, true),
  A('blink', DS, 2, 67),
  A('hop', DUS, 4, 50),
  A('leap-crouch', DUS, 2, 67),
  A('leap-air', DUS, 2, 100, true),
  A('leap-land', DUS, 2, 67),
  A('tongue', DUS, 3, 50),
  A('croak', DUS, 4, 83),
  A('crouch', DUS, 2, 83, 'hold'),
  A('boing', DUS, 3, 67),
  A('gulp', DUS, 3, 83),
  A('high-five', DUS, 4, 83),
  A('swim', DUS, 4, 117, true),
  A('dive', D, 3, 83),
  A('surface', D, 3, 83),
  A('underwater', D, 2, 250, true),
  A('sleep', D, 4, 333, true),
  A('join', D, 6, 67),
  A('leave', D, 4, 117),
  A('carried', D, 2, 150, true),
];

const frog = (id: string): AssetSpec => ({
  id, group: 'character', w: 24, h: 24, anchor: [12, 18], anims: FROG_ANIMS,
  points: ['mouth', 'head', 'belly'], hitbox: [12, 6],
});

const hat = (id: string): AssetSpec => ({
  id, group: 'character', w: 12, h: 10, anchor: [6, 9], anims: [A('still', DUS, 1, 0)],
});

export const ASSETS: AssetSpec[] = [
  // ---------- B.1 Frog ----------
  frog('frog'),
  frog('frog-p1'), frog('frog-p2'), frog('frog-p3'), frog('frog-p4'),
  hat('hat-flower'), hat('hat-acorn'), hat('hat-leaf'), hat('hat-mushroom'),
  { id: 'tongue-tip', group: 'fx', w: 4, h: 4, anchor: [2, 2], anims: [A('still', NONE, 1, 0)] },

  // ---------- B.2 Stork and shadows ----------
  {
    id: 'stork', group: 'character', w: 48, h: 48, anchor: [24, 46], points: ['beak', 'eye'], hitbox: [16, 6],
    anims: [
      A('walk', S, 6, 133, true), A('look', S, 4, 200), A('pick', S, 4, 100), A('carry-walk', S, 6, 133, true),
      A('one-leg', S, 2, 417, true), A('startled', S, 4, 83), A('takeoff', S, 3, 100), A('land', S, 3, 100),
    ],
  },
  { id: 'stork-fly', group: 'character', w: 64, h: 40, anchor: [32, 39], anims: [A('fly', S, 4, 100, true)] },
  { id: 'shadow-stork-flying', group: 'shadow', w: 64, h: 24, anchor: [32, 12], anims: [A('still', NONE, 1, 0)] },
  { id: 'shadow-frog', group: 'shadow', w: 12, h: 4, anchor: [6, 2], variants: ['l', 'm', 's'], anims: [A('still', NONE, 1, 0)] },
  { id: 'shadow-stork', group: 'shadow', w: 28, h: 7, anchor: [14, 3], variants: ['l', 'm', 's'], anims: [A('still', NONE, 1, 0)] },
  { id: 'shadow-small', group: 'shadow', w: 6, h: 2, anchor: [3, 1], anims: [A('still', NONE, 1, 0)] },

  // ---------- B.3 Critters ----------
  { id: 'bug-fly', group: 'critter', w: 4, h: 4, anchor: [2, 2], anims: [A('fly', NONE, 2, 33, true)] },
  { id: 'bug-gnat', group: 'critter', w: 3, h: 3, anchor: [1, 1], anims: [A('fly', NONE, 2, 33, true)] },
  {
    id: 'butterfly', group: 'critter', w: 8, h: 8, anchor: [4, 7], variants: ['yellow', 'pink', 'lilac'],
    anims: [A('flap', NONE, 4, 83, true), A('rest', NONE, 2, 400, true)],
  },
  { id: 'dragonfly', group: 'critter', w: 12, h: 8, anchor: [6, 7], anims: [A('fly', S, 2, 33, true), A('hover', S, 2, 50, true)] },
  {
    id: 'snail', group: 'critter', w: 12, h: 10, anchor: [6, 9], hitbox: [8, 4],
    anims: [A('crawl', S, 4, 200, true), A('hide', S, 3, 83), A('shell', S, 1, 0), A('emerge', S, 3, 117)],
  },
  {
    id: 'hedgehog', group: 'critter', w: 16, h: 12, anchor: [8, 11], hitbox: [12, 5],
    anims: [A('walk', S, 4, 133, true), A('sniff', S, 2, 250), A('curl', S, 3, 83), A('ball', S, 1, 0), A('uncurl', S, 3, 117)],
  },
  { id: 'fish', group: 'critter', w: 12, h: 8, anchor: [6, 7], anims: [A('jump', S, 4, 100)] },
  { id: 'ladybug', group: 'critter', w: 4, h: 4, anchor: [2, 3], anims: [A('crawl', NONE, 2, 150, true)] },

  // ---------- B.4 Scenery: tiles ----------
  { id: 'tile-grass', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0], variants: ['0', '1', '2', '3', '4', '5'], anims: [A('still', NONE, 1, 0)] },
  { id: 'tile-clover', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0], variants: ['0', '1', '2', '3'], anims: [A('still', NONE, 1, 0)] },
  { id: 'tile-forest-floor', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0], variants: ['0', '1', '2', '3'], anims: [A('still', NONE, 1, 0)] },
  { id: 'tile-water', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0], anims: [A('ripple', NONE, 3, 250, true)] },
  {
    // Corner-based Wang set. Variant index = bitmask of water corners: 1 = top-left, 2 = top-right, 4 = bottom-left, 8 = bottom-right.
    id: 'tile-shore', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0],
    variants: Array.from({ length: 16 }, (_, i) => String(i)), anims: [A('ripple', NONE, 3, 250, true)],
  },
  {
    // Same corner bitmask as tile-shore; set bits are canopy. Variant 0 is fully transparent.
    id: 'tile-canopy', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0],
    variants: Array.from({ length: 16 }, (_, i) => String(i)), anims: [A('still', NONE, 1, 0)],
  },
  { id: 'letterbox', group: 'tile', tile: true, w: 16, h: 16, anchor: [0, 0], anims: [A('still', NONE, 1, 0)] },

  // ---------- B.4 Scenery: props ----------
  { id: 'prop-tall-grass', group: 'prop', w: 16, h: 20, anchor: [8, 19], anims: [A('sway', NONE, 2, 500, true), A('rustle', NONE, 3, 83)] },
  {
    id: 'prop-flower', group: 'prop', w: 8, h: 12, anchor: [4, 11], variants: ['buttercup', 'poppy', 'bellflower'],
    anims: [A('closed', NONE, 1, 0), A('open', NONE, 3, 83, 'hold'), A('close', NONE, 3, 167, 'hold')],
  },
  { id: 'prop-dandelion', group: 'prop', w: 8, h: 12, anchor: [4, 11], anims: [A('still', NONE, 1, 0), A('puff', NONE, 3, 83, 'hold')] },
  { id: 'prop-mushroom', group: 'prop', w: 16, h: 16, anchor: [8, 15], variants: ['1', '2', '3'], anims: [A('still', NONE, 1, 0), A('bounce', NONE, 3, 67)] },
  { id: 'prop-lily-pad', group: 'prop', w: 16, h: 12, anchor: [8, 8], anims: [A('idle', NONE, 1, 0), A('dip', NONE, 3, 100)] },
  { id: 'prop-reeds', group: 'prop', w: 16, h: 24, anchor: [8, 23], anims: [A('sway', NONE, 3, 333, true)] },
  { id: 'prop-rock-s', group: 'prop', w: 16, h: 12, anchor: [8, 11], hitbox: [12, 6], anims: [A('still', NONE, 1, 0)] },
  { id: 'prop-rock-l', group: 'prop', w: 32, h: 24, anchor: [16, 22], hitbox: [28, 10], anims: [A('still', NONE, 1, 0)] },
  { id: 'prop-log', group: 'prop', w: 32, h: 16, anchor: [16, 14], hitbox: [28, 8], anims: [A('still', NONE, 1, 0)] },
  { id: 'prop-stump', group: 'prop', w: 16, h: 16, anchor: [8, 15], hitbox: [12, 6], anims: [A('still', NONE, 1, 0)] },
  { id: 'prop-bush', group: 'prop', w: 32, h: 24, anchor: [16, 22], hitbox: [28, 10], anims: [A('still', NONE, 1, 0), A('shake', NONE, 2, 83)] },
  { id: 'tree-trunk', group: 'prop', w: 16, h: 32, anchor: [8, 30], hitbox: [12, 6], anims: [A('still', NONE, 1, 0)] },
  { id: 'tree-canopy', group: 'prop', w: 48, h: 40, anchor: [24, 39], anims: [A('still', NONE, 1, 0), A('sway', NONE, 2, 600, true)] },

  // ---------- B.5 Effects ----------
  { id: 'fx-dust', group: 'fx', w: 8, h: 6, anchor: [4, 5], anims: [A('play', NONE, 4, 50)] },
  { id: 'fx-splash-s', group: 'fx', w: 16, h: 12, anchor: [8, 10], anims: [A('play', NONE, 5, 50)] },
  { id: 'fx-splash-l', group: 'fx', w: 24, h: 16, anchor: [12, 14], anims: [A('play', NONE, 6, 50)] },
  { id: 'fx-ripple', group: 'fx', w: 16, h: 8, anchor: [8, 4], anims: [A('play', NONE, 4, 100)] },
  { id: 'fx-bubble', group: 'fx', w: 3, h: 3, anchor: [1, 2], anims: [A('play', NONE, 3, 100)] },
  { id: 'fx-sparkle', group: 'fx', w: 5, h: 5, anchor: [2, 2], anims: [A('play', NONE, 4, 67)] },
  { id: 'fx-pollen', group: 'fx', w: 2, h: 2, anchor: [1, 1], anims: [A('still', NONE, 1, 0)] },
  { id: 'fx-seed', group: 'fx', w: 3, h: 3, anchor: [1, 1], anims: [A('drift', NONE, 2, 200, true)] },
  { id: 'fx-note', group: 'fx', w: 6, h: 8, anchor: [3, 7], variants: ['p1', 'p2', 'p3', 'p4'], anims: [A('still', NONE, 1, 0)] },
  { id: 'fx-heart', group: 'fx', w: 7, h: 6, anchor: [3, 5], anims: [A('beat', NONE, 2, 200, true)] },
  { id: 'fx-zzz', group: 'fx', w: 8, h: 8, anchor: [4, 7], anims: [A('play', NONE, 3, 333, true)] },
  { id: 'fx-me-ring', group: 'fx', w: 20, h: 8, anchor: [10, 4], variants: ['p1', 'p2', 'p3', 'p4'], anims: [A('pulse', NONE, 2, 250, true)] },
  { id: 'fx-me-arrow', group: 'fx', w: 7, h: 5, anchor: [3, 4], variants: ['p1', 'p2', 'p3', 'p4'], anims: [A('bob', NONE, 2, 250, true)] },
  { id: 'fx-jar', group: 'fx', w: 16, h: 20, anchor: [8, 19], since: '1.1', anims: [A('fill', NONE, 8, 0)] },

  // ---------- B.6 UI ----------
  { id: 'ui-panel', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-focus', group: 'ui', w: 24, h: 24, anchor: [0, 0], anims: [A('pulse', NONE, 2, 250, true)] },
  { id: 'ui-controller', group: 'ui', w: 64, h: 40, anchor: [32, 20], variants: ['ps', 'xbox', 'nintendo', 'generic'], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-keyboard', group: 'ui', w: 64, h: 24, anchor: [32, 12], anims: [A('still', NONE, 1, 0)] },
  {
    // Face buttons by family, in the order south, east, west, north; then the neutral position diamond; then sticks, D-pad, start, select.
    id: 'ui-prompt', group: 'ui', w: 9, h: 9, anchor: [4, 4],
    variants: ['ps', 'xbox', 'nintendo', 'diamond'],
    anims: [A('south', NONE, 1, 0), A('east', NONE, 1, 0), A('west', NONE, 1, 0), A('north', NONE, 1, 0),
      A('stick', NONE, 1, 0), A('dpad', NONE, 1, 0), A('start', NONE, 1, 0), A('select', NONE, 1, 0), A('shoulder', NONE, 1, 0)],
  },
  { id: 'ui-slot', group: 'ui', w: 20, h: 12, anchor: [10, 6], variants: ['empty', 'p1', 'p2', 'p3', 'p4', 'asleep'], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-full', group: 'ui', w: 48, h: 16, anchor: [24, 8], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-press-any', group: 'ui', w: 48, h: 32, anchor: [24, 16], anims: [A('pulse', NONE, 2, 400, true)] },
  { id: 'ui-press-keys', group: 'ui', w: 48, h: 32, anchor: [24, 16], anims: [A('pulse', NONE, 2, 400, true)] },
  // On-screen controls for the iPad (IN-16).
  { id: 'ui-touch-wheel', group: 'ui', w: 66, h: 66, anchor: [33, 33], variants: ['none', 'up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-touch-button', group: 'ui', w: 32, h: 32, anchor: [16, 16], variants: ['up', 'pressed'], anims: [A('still', NONE, 1, 0)] },
  { id: 'ui-touch-pause', group: 'ui', w: 24, h: 24, anchor: [12, 12], anims: [A('still', NONE, 1, 0)] },
  /** A blank keycap, 9-slice; the game writes the key's name on it. */
  { id: 'ui-key', group: 'ui', w: 14, h: 15, anchor: [0, 0], anims: [A('still', NONE, 1, 0)] },
  { id: 'logo', group: 'ui', w: 96, h: 40, anchor: [48, 20], anims: [A('still', NONE, 1, 0)] },
  {
    id: 'ui-icon', group: 'icon', w: 16, h: 16, anchor: [8, 8],
    variants: ['resume', 'settings', 'controls', 'send-home', 'parent', 'sound-on', 'sound-off', 'music', 'effects',
      'language', 'bumping', 'stork', 'rumble', 'fullscreen', 'back', 'reset', 'motion'],
    anims: [A('still', NONE, 1, 0)],
  },
];

/** Font (B.6): fixed cells, generated as a bitmap font. */
export const FONT = {
  id: 'font',
  cellW: 6,
  cellH: 11,
  capHeight: 7,
  xHeight: 5,
  /** Baseline row (0-based) inside the cell: caps occupy rows 2..8, descenders rows 9..10, accents rows 0..1. */
  baseline: 8,
  chars:
    ' !"#%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[]_abcdefghijklmnopqrstuvwxyz' +
    'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ…–—·•→←↑↓×©',
  /** Glyphs per row in the sheet. */
  perRow: 16,
} as const;

/** App icons (B.7): integer upscales of 32×32 art. */
export const APP_ICONS = [
  { file: 'icon-192.png', size: 192, scale: 6 },
  { file: 'icon-512.png', size: 512, scale: 16 },
  { file: 'icon-maskable-512.png', size: 512, scale: 12, background: true },
  { file: 'apple-touch-icon.png', size: 180, scale: 5, background: true },
  { file: 'favicon-32.png', size: 32, scale: 1 },
  { file: 'favicon-16.png', size: 16, scale: 1, simplified: true },
] as const;

// ---------- Helpers shared by generator, validator and game ----------

export function getSpec(id: string): AssetSpec {
  const s = ASSETS.find((a) => a.id === id);
  if (!s) throw new Error(`Unknown asset id: ${id}`);
  return s;
}

export interface Row { variant: string | null; anim: AnimSpec; facing: Facing | null; row: number }

/** Every row of a sheet, in layout order (AT-07). */
export function sheetRows(spec: AssetSpec): Row[] {
  const rows: Row[] = [];
  const variants = spec.variants ?? [null];
  for (const variant of variants) {
    for (const anim of spec.anims) {
      const facings = anim.facings.length ? anim.facings : [null];
      for (const facing of facings) rows.push({ variant, anim, facing, row: rows.length });
    }
  }
  return rows;
}

export function sheetCols(spec: AssetSpec): number {
  return Math.max(...spec.anims.map((a) => a.frames));
}

export function sheetSize(spec: AssetSpec): { w: number; h: number; cols: number; rows: number } {
  const cols = sheetCols(spec);
  const rows = sheetRows(spec).length;
  return { w: cols * spec.w, h: rows * spec.h, cols, rows };
}

/** Frame index (row-major) of a given animation frame. Facing L uses S (mirrored by the renderer, AT-04). */
export function frameIndex(spec: AssetSpec, anim: string, frame = 0, facing: Facing | null = null, variant: string | null = null): number {
  const cols = sheetCols(spec);
  const r = sheetRows(spec).find((x) =>
    x.anim.name === anim &&
    (x.facing === null || x.facing === facing || (facing === null && x.facing === x.anim.facings[0])) &&
    (spec.variants ? x.variant === (variant ?? spec.variants[0]) : true),
  );
  if (!r) throw new Error(`No row for ${spec.id}:${anim}:${facing ?? '-'}:${variant ?? '-'}`);
  const f = Math.max(0, Math.min(r.anim.frames - 1, frame));
  return r.row * cols + f;
}

/** Animation key as used in JSON and code: `<id>:<animation>:<facing>` (AT-09). */
export const animKey = (id: string, anim: string, facing: Facing | null) => `${id}:${anim}:${facing ?? '-'}`;

/** Sound and music IDs (Appendix C). */
export const MUSIC_IDS = ['mus-meadow', 'mus-meadow-b', 'mus-stork', 'mus-chorus', 'mus-fly-feast'] as const;
export const SFX_IDS = [
  'sfx-hop', 'sfx-leap', 'sfx-land', 'sfx-splash-in', 'sfx-splash-out', 'sfx-swim', 'sfx-dive', 'sfx-surface',
  'sfx-tongue', 'sfx-gulp',
  'sfx-croak-p1', 'sfx-croak-p2', 'sfx-croak-p3', 'sfx-croak-p4',
  'sfx-croak-p1-short', 'sfx-croak-p2-short', 'sfx-croak-p3-short', 'sfx-croak-p4-short',
  'sfx-chorus', 'sfx-boing', 'sfx-high-five', 'sfx-crouch', 'sfx-snore', 'sfx-wake',
  'sfx-join-p1', 'sfx-join-p2', 'sfx-join-p3', 'sfx-join-p4', 'sfx-leave',
  'sfx-flower-open', 'sfx-mushroom', 'sfx-grass-rustle', 'sfx-lily-pad', 'sfx-dandelion', 'sfx-reeds', 'sfx-bush',
  'sfx-fish', 'sfx-snail', 'sfx-hedgehog', 'sfx-dragonfly',
  'sfx-stork-shadow', 'sfx-stork-clack', 'sfx-stork-step', 'sfx-stork-pick', 'sfx-stork-drop', 'sfx-stork-startled', 'sfx-stork-fly',
  'amb-breeze', 'amb-water', 'amb-birds',
  'ui-move', 'ui-confirm', 'ui-back', 'ui-pause', 'ui-resume', 'ui-full', 'ui-sound-on',
] as const;
export type SfxId = (typeof SFX_IDS)[number];
export type MusicId = (typeof MUSIC_IDS)[number];
