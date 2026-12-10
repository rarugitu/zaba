/** Parses the text map (WD-05) into ground terrain, collision and props. */
import { T } from './tuning.ts';
import { rng, hashSeed } from './rng.ts';

export type Ground = 'grass' | 'water' | 'forest';

export type PropKind =
  | 'trunk' | 'canopy' | 'bush' | 'tall-grass' | 'flower' | 'dandelion' | 'mushroom'
  | 'lily-pad' | 'reeds' | 'rock-s' | 'rock-l' | 'log' | 'stump';

export interface Prop {
  id: number;
  kind: PropKind;
  /** Anchor position in map pixels (ground contact point). */
  x: number;
  y: number;
  variant: string | null;
  /** Ground collision ellipse half-sizes; 0 = no collision. */
  rx: number;
  ry: number;
  /** 'block' stops everything, 'low' stops walking/hopping but can be leapt over, 'none' passes. */
  solid: 'block' | 'low' | 'none';
  tileX: number;
  tileY: number;
}

export interface MeadowMap {
  layout: string[];
  cols: number;
  rows: number;
  width: number;
  height: number;
  ground: Ground[][];
  /** Tiles that block movement completely (forest edge, trunks, bushes, canopy band). */
  blocked: boolean[][];
  tallGrass: boolean[][];
  props: Prop[];
  spawn: { x: number; y: number };
  errors: string[];
}

export const tileCenter = (tx: number, ty: number): [number, number] => [tx * T.tile + 8, ty * T.tile + 8];

export function parseMap(layout: string[]): MeadowMap {
  const errors: string[] = [];
  const rows = layout.length;
  const cols = layout[0]?.length ?? 0;
  if (rows < T.mapRows || cols < T.mapCols) errors.push(`map must be at least ${T.mapCols}×${T.mapRows}, got ${cols}×${rows}`);
  layout.forEach((r, i) => { if (r.length !== cols) errors.push(`row ${i} has ${r.length} columns`); });

  const ground: Ground[][] = [];
  const blocked: boolean[][] = [];
  const tallGrass: boolean[][] = [];
  const props: Prop[] = [];
  let spawn: { x: number; y: number } | null = null;
  // Ids come from the tile position, so props keep their id (and state) when the meadow grows (WD-07).
  let tileId = 0;
  const add = (p: Omit<Prop, 'id'>) => props.push({ id: tileId++, ...p });

  for (let ty = 0; ty < rows; ty++) {
    ground.push([]); blocked.push([]); tallGrass.push([]);
    for (let tx = 0; tx < cols; tx++) {
      const ch = layout[ty][tx];
      tileId = 1 + (ty * 1024 + tx) * 4;
      const [cx, cy] = tileCenter(tx, ty);
      const bottom = ty * T.tile + 15;
      const r = rng(hashSeed('tile', tx, ty));
      let g: Ground = 'grass';
      let block = false;
      let tall = false;
      switch (ch) {
        case '^': g = 'forest'; block = true; break;
        case 'T':
          g = 'forest'; block = true;
          add({ kind: 'trunk', x: cx, y: ty * T.tile + 14, variant: null, rx: 6, ry: 3, solid: 'block', tileX: tx, tileY: ty });
          add({ kind: 'canopy', x: cx, y: ty * T.tile + 14, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          break;
        case 'B':
          block = true;
          add({ kind: 'bush', x: cx, y: bottom, variant: null, rx: 12, ry: 5, solid: 'block', tileX: tx, tileY: ty });
          break;
        case ',': break;
        case '"':
          tall = true;
          add({ kind: 'tall-grass', x: cx, y: bottom, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          // Fill-in tuft over the seam between two neighbouring tall-grass cells.
          if (layout[ty][tx + 1] === '"') add({ kind: 'tall-grass', x: cx + 8, y: bottom, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          break;
        case '*': {
          const kinds = ['buttercup', 'poppy', 'bellflower'];
          const n = 2;
          for (let i = 0; i < n; i++) {
            add({ kind: 'flower', x: tx * T.tile + (i === 0 ? 5 : 11), y: ty * T.tile + (i === 0 ? 9 : 14), variant: kinds[Math.floor(r() * 3)], rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          }
          break;
        }
        case 'd':
          add({ kind: 'dandelion', x: cx, y: ty * T.tile + 12, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          break;
        case 'm':
          add({ kind: 'mushroom', x: cx, y: ty * T.tile + 13, variant: String(1 + Math.floor(r() * 3)), rx: 5, ry: 3, solid: 'none', tileX: tx, tileY: ty });
          break;
        case '~': g = 'water'; break;
        case 'S': g = 'water'; spawn = { x: cx, y: cy }; break;
        case 'o':
          g = 'water';
          add({ kind: 'lily-pad', x: cx, y: ty * T.tile + 9, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          break;
        case '|':
          g = 'water';
          add({ kind: 'reeds', x: cx, y: ty * T.tile + 14, variant: null, rx: 0, ry: 0, solid: 'none', tileX: tx, tileY: ty });
          break;
        case 'r':
          add({ kind: 'rock-s', x: cx, y: ty * T.tile + 12, variant: null, rx: 6, ry: 3, solid: 'low', tileX: tx, tileY: ty });
          break;
        case 'R':
          add({ kind: 'rock-l', x: cx, y: ty * T.tile + 14, variant: null, rx: 13, ry: 5, solid: 'block', tileX: tx, tileY: ty });
          break;
        case '=': {
          // A log spans two "=" tiles: add one prop at the first.
          if (layout[ty][tx - 1] !== '=') add({ kind: 'log', x: cx + 8, y: ty * T.tile + 12, variant: null, rx: 14, ry: 4, solid: 'low', tileX: tx, tileY: ty });
          break;
        }
        case 's':
          add({ kind: 'stump', x: cx, y: ty * T.tile + 12, variant: null, rx: 6, ry: 3, solid: 'low', tileX: tx, tileY: ty });
          break;
        default:
          errors.push(`unknown symbol "${ch}" at ${tx},${ty}`);
      }
      ground[ty].push(g);
      blocked[ty].push(block);
      tallGrass[ty].push(tall);
    }
  }
  if (!spawn) errors.push('the map has no spawn point (S)');
  return {
    layout, cols, rows, width: cols * T.tile, height: rows * T.tile,
    ground, blocked, tallGrass, props, spawn: spawn ?? { x: 0, y: 0 }, errors,
  };
}

/** Corner-based Wang index (1 TL, 2 TR, 4 BL, 8 BR) for any terrain predicate, sampled at tile corners. */
export function wangIndex(map: MeadowMap, tx: number, ty: number, is: (gx: number, gy: number) => boolean): number {
  // A corner counts when all four tiles around it match (keeps shores tidy).
  const corner = (cx: number, cy: number) => {
    let all = true;
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
      const gx = Math.max(0, Math.min(map.cols - 1, cx + dx));
      const gy = Math.max(0, Math.min(map.rows - 1, cy + dy));
      if (!is(gx, gy)) all = false;
    }
    return all;
  };
  return (corner(tx, ty) ? 1 : 0) | (corner(tx + 1, ty) ? 2 : 0) | (corner(tx, ty + 1) ? 4 : 0) | (corner(tx + 1, ty + 1) ? 8 : 0);
}

/**
 * Validation rules for any map (also used by a future editor, §6.5).
 * Returns a list of problems; empty means the map is fine.
 */
export function validateMap(map: MeadowMap): string[] {
  const problems = [...map.errors];
  // Closed forest edge: left/right columns and rows 0–1 must be blocked, except tall grass on the bottom row.
  for (let ty = 0; ty < map.rows; ty++) {
    if (!map.blocked[ty][0] || !map.blocked[ty][map.cols - 1]) problems.push(`edge open at row ${ty}`);
  }
  for (let tx = 0; tx < map.cols; tx++) if (!map.blocked[0][tx] || !map.blocked[1][tx]) problems.push(`top edge open at column ${tx}`);
  const spawns = map.props.filter((p) => p.kind === 'lily-pad').length;
  if (spawns < 3) problems.push('the pond needs at least 3 lily pads');
  const tall = map.tallGrass.flat().filter(Boolean).length;
  if (tall < 2) problems.push('needs tall grass to hide in');
  if (!map.props.some((p) => p.kind === 'mushroom')) problems.push('needs a mushroom ring');
  // Pond connectivity.
  const water: [number, number][] = [];
  for (let ty = 0; ty < map.rows; ty++) for (let tx = 0; tx < map.cols; tx++) if (map.ground[ty][tx] === 'water') water.push([tx, ty]);
  if (water.length) {
    const seen = new Set<string>([water[0].join(',')]);
    const q = [water[0]];
    while (q.length) {
      const [x, y] = q.pop()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = `${x + dx},${y + dy}`;
        if (!seen.has(k) && map.ground[y + dy]?.[x + dx] === 'water') { seen.add(k); q.push([x + dx, y + dy]); }
      }
    }
    if (seen.size !== water.length) problems.push('the pond is not one connected area');
  }
  // Every walkable tile reachable from the spawn (through land and water).
  const walk = (x: number, y: number) => x >= 0 && y >= 0 && x < map.cols && y < map.rows && !map.blocked[y][x];
  const sx = Math.floor(map.spawn.x / T.tile), sy = Math.floor(map.spawn.y / T.tile);
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: [number, number][] = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = `${x + dx},${y + dy}`;
      if (!seen.has(k) && walk(x + dx, y + dy)) { seen.add(k); q.push([x + dx, y + dy]); }
    }
  }
  for (let ty = 0; ty < map.rows; ty++) for (let tx = 0; tx < map.cols; tx++) {
    if (walk(tx, ty) && !seen.has(`${tx},${ty}`)) problems.push(`tile ${tx},${ty} can't be reached`);
  }
  return problems;
}
