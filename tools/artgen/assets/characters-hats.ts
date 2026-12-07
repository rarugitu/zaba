/**
 * Player hats (PRD MP-03, AR-05, B.1): 12×10, anchor (6, 9), facings D U S.
 * Hand-placed fill grids (8×4, rows 4–7) plus an ink outline, so the art stays in rows 3–8. Row 8 of the frame
 * (the outline under the art) lands on the frog's top outline row.
 */
import { Pix } from '../lib/pixel.ts';
import type { Facing } from '../../../src/assets/spec.ts';

const KEY: Record<string, string> = {
  Y: 'yellow', O: 'orange', W: 'white', w: 'cream', P: 'pink',
  '0': 'wood-0', '1': 'wood-1', '2': 'wood-2', '3': 'wood-3',
  g: 'grass-1', G: 'grass-3', h: 'grass-4', d: 'grass-2',
  R: 'red', K: 'ink',
};

type Grids = Record<Facing, string[]>;

export const HATS: Record<string, Grids> = {
  // Yellow flower with an orange heart and a white shine (on the green frog).
  'hat-flower': {
    D: [
      '.Y.YY.Y.',
      'YYYOOYYY',
      'YYYOOYYY',
      '.Y.YY.Y.',
    ],
    U: [
      '.Y.YY.W.',
      'YYYYYYYW',
      'YYYOOYYY',
      '.Y.YY.Y.',
    ],
    S: [
      '...WY...',
      '.WYOOYY.',
      'YYYOOYYY',
      '.Y.YY.Y.',
    ],
  },
  // Acorn cap: brown, cross-hatched, with a little stalk (on the blue frog).
  'hat-acorn': {
    D: [
      '...00...',
      '.231221.',
      '23121212',
      '.111110.',
    ],
    U: [
      '...00...',
      '.212121.',
      '21212120',
      '.111110.',
    ],
    S: [
      '....00..',
      '.231221.',
      '23121212',
      '.111110.',
    ],
  },
  // A green two-leaf sprout (on the orange frog).
  'hat-leaf': {
    D: [
      'hG....Gh',
      'hGGggGGd',
      '.GGgGGd.',
      '...gg...',
    ],
    U: [
      'hG....Gh',
      'hGGddGGd',
      '.GGgGGd.',
      '...gg...',
    ],
    S: [
      '.hG..hG.',
      'hGGd.GGd',
      '.GGggGd.',
      '...gg...',
    ],
  },
  // Red mushroom cap with white dots and a cream rim (on the purple frog).
  'hat-mushroom': {
    D: [
      '..RWRR..',
      '.RRRRWR.',
      'RWRRRRRR',
      'wwwwwwww',
    ],
    U: [
      '..RRWR..',
      '.RWRRRR.',
      'RRRRRWRR',
      'wwwwwwww',
    ],
    S: [
      '..RWRR..',
      '.RRRRWR.',
      'RWRRRRRR',
      '.wwwwww.',
    ],
  },
};

export function drawHat(id: string, facing: Facing): Pix {
  const g = HATS[id][facing];
  const p = new Pix(12, 10);
  // Bottom-align the grid so the art's lowest fill row is row 7 (outline on row 8).
  let last = g.length - 1;
  while (last > 0 && /^\.+$/.test(g[last])) last--;
  p.stamp(g, 2, 7 - last, KEY);
  p.outline('ink');
  return p;
}
