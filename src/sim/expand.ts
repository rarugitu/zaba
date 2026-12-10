/**
 * Grows the hand-made meadow so it covers any screen (WD-07): new meadow is added to the right and at the
 * bottom, and the forest edge moves outwards.
 *
 * - The hand-made inner meadow never moves, so everything in it (pond, mushroom ring, paths) keeps its coordinates.
 * - Added tiles depend only on their position, never on the map size: when the window changes, tiles that were
 *   already meadow stay exactly as they were.
 * - Growing to the original size returns the original map.
 */
import { hashSeed } from './rng.ts';

const PATCH_W = 6, PATCH_H = 4;

/**
 * Hand-made 6 × 4 pieces of meadow (same symbols as src/data/meadow.ts; no water, trees or bushes).
 * Rocks, logs and stumps stay in the second row: patches then never wall anything in, and the
 * hedgehog's path (map row 11, the third row of a patch) stays clear.
 */
export const PATCHES: string[][] = [
  [',"""",', '""""""', ',,""",', ',,,,*,'],
  [',*,,,,', ',,*,d,', '*,,*,,', ',,,,,,'],
  [',,,,,,', ',,==,,', ',,,,d,', ',*,,,,'],
  [',,,,*,', ',r,,R,', ',,,,,,', ',,*,,,'],
  [',,,,,,', ',,m,,,', ',,,,""', ',*,,""'],
  [',d,,,,', ',,,s,,', ',,,,,*', '"",,,,'],
  [',,,,,,', ',,,,d,', ',*,,,,', ',,,,,,'],
];

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Returns a `cols` × `rows` layout (never smaller than `core`) with `core` in the top-left corner. */
export function expandLayout(core: string[], cols: number, rows: number): string[] {
  const coreCols = core[0].length, coreRows = core.length;
  cols = Math.max(coreCols, cols);
  rows = Math.max(coreRows, rows);
  if (cols === coreCols && rows === coreRows) return core;
  const lastCol = cols - 1, lastRow = rows - 1;
  // Edge rows 2 … next-to-last repeat down the sides.
  const sideRow = (ty: number) => core[2 + mod(ty - 2, coreRows - 3)];

  const meadow = (tx: number, ty: number): string => {
    if (tx < coreCols - 1 && ty < coreRows - 1) return core[ty][tx];
    const px = tx - (coreCols - 1), py = ty - (coreRows - 1);
    const cx = Math.floor(px / PATCH_W), cy = Math.floor(py / PATCH_H);
    // These steps never put the same patch next to itself.
    const patch = PATCHES[mod(cx * 3 + cy * 5 + (hashSeed('patch', cx, cy) % 2), PATCHES.length)];
    const row = patch[mod(py, PATCH_H)], col = mod(px, PATCH_W);
    // A log needs both of its tiles; don't let the forest edge cut it in half.
    if (row[col] === '=' && row[col + 1] === '=' && tx + 1 >= lastCol) return ',';
    return row[col];
  };

  const tile = (tx: number, ty: number): string => {
    const side = tx === 0 || tx === lastCol;
    if (ty === 0) return '^';
    if (ty === 1) return side ? '^' : core[1][1 + mod(tx - 1, coreCols - 3)];
    if (ty === lastRow) {
      // Bushes with gaps of tall grass; the corners are always closed.
      if (tx < 2 || tx >= cols - 2) return 'B';
      return core[coreRows - 1][2 + mod(tx - 2, 9)];
    }
    if (tx === 0) return sideRow(ty)[0];
    if (tx === lastCol) return sideRow(ty)[coreCols - 1];
    return meadow(tx, ty);
  };

  return Array.from({ length: rows }, (_, ty) => Array.from({ length: cols }, (_, tx) => tile(tx, ty)).join(''));
}
