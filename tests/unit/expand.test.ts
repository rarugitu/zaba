import { describe, expect, it } from 'vitest';
import { expandLayout, PATCHES } from '../../src/sim/expand.ts';
import { parseMap, validateMap } from '../../src/sim/map.ts';
import { MEADOW_LAYOUT } from '../../src/data/meadow.ts';
import { T } from '../../src/sim/tuning.ts';
import { World } from '../../src/sim/world.ts';
import { run, worldWith } from './helpers.ts';

describe('growing the meadow (WD-07)', () => {
  it('gives back the hand-made map at its own size or smaller', () => {
    expect(expandLayout(MEADOW_LAYOUT, 24, 14)).toEqual(MEADOW_LAYOUT);
    expect(expandLayout(MEADOW_LAYOUT, 10, 5)).toEqual(MEADOW_LAYOUT);
  });

  it('patches are all 6 × 4 with obstacles only in the second row', () => {
    for (const p of PATCHES) {
      expect(p.map((r) => r.length)).toEqual([6, 6, 6, 6]);
      [0, 2, 3].forEach((i) => expect(p[i]).not.toMatch(/[rR=s]/));
    }
  });

  it('passes every map check at every size, and keeps logs whole', () => {
    for (let cols = T.mapCols; cols <= T.maxMapCols; cols += cols < 50 ? 1 : 7) for (let rows = T.mapRows; rows <= T.maxMapRows; rows += rows < 40 ? cols % 3 + 1 : 9) {
      const layout = expandLayout(MEADOW_LAYOUT, cols, rows);
      const map = parseMap(layout);
      expect([map.cols, map.rows]).toEqual([cols, rows]);
      const problems = validateMap(map);
      if (problems.length) throw new Error(`${cols}×${rows}: ${problems.join('; ')}`);
      for (const r of layout) for (const run of r.match(/=+/g) ?? []) expect(run).toBe('==');
    }
  });

  it('keeps the hand-made inner meadow, and tiles that were meadow stay the same when it grows', () => {
    const small = expandLayout(MEADOW_LAYOUT, 30, 20), big = expandLayout(MEADOW_LAYOUT, 50, 40);
    for (let y = 1; y < 13; y++) for (let x = 1; x < 23; x++) expect(big[y][x]).toBe(MEADOW_LAYOUT[y][x]);
    // Up to a log that is too close to the edge of the smaller map.
    for (let y = 2; y < 19; y++) for (let x = 1; x < 28; x++) expect(big[y][x]).toBe(small[y][x]);
  });
});

describe('changing the meadow size while playing (WD-07)', () => {
  it('does nothing at the same size', () => {
    const w = worldWith(1);
    const map = w.map;
    expect(w.resize(24, 14)).toBe(false);
    expect(w.resize(1, 1)).toBe(false);
    expect(w.map).toBe(map);
  });

  it('frogs in the hand-made part stay put, with the same lily pad and flower states', () => {
    const w = worldWith(2);
    const pad = w.map.props.find((p) => p.kind === 'lily-pad')!;
    const flower = w.map.props.find((p) => p.kind === 'flower')!;
    Object.assign(w.frogs[0], { x: pad.x, y: pad.y, medium: 'pad', padId: pad.id });
    w.propState.get(flower.id)!.open = true;
    const before = w.frogs.map((f) => [f.x, f.y]);
    expect(w.resize(36, 20)).toBe(true);
    expect(w.frogs.map((f) => [f.x, f.y])).toEqual(before);
    expect(w.map.props.find((p) => p.id === pad.id)).toMatchObject({ kind: 'lily-pad', x: pad.x, y: pad.y });
    expect(w.propState.get(flower.id)!.open).toBe(true);
    expect(w.propState.size).toBe(w.map.props.length);
  });

  it('frogs can hop into the new meadow', () => {
    const w = worldWith(1);
    w.resize(40, 14);
    const f = w.frogs[0];
    Object.assign(f, { x: 340, y: 150, medium: 'land' });
    run(w, 400, { mx: 1, my: 0 });
    expect(f.x).toBeGreaterThan(24 * 16);
    expect(w.free(f.x, f.y)).toBe(true);
  });

  it('brings everyone back when the meadow shrinks', () => {
    const w = worldWith(4);
    w.resize(50, 40);
    const spots = [[700, 120], [100, 500], [700, 500], [600, 300]];
    w.frogs.forEach((f, i) => { [f.x, f.y] = w.nearestGrass(spots[i][0], spots[i][1]); f.medium = 'land'; });
    // One of them is in the air, on its way even further out.
    w.frogs[3].jump = { fromX: 600, fromY: 300, toX: 650, toY: 300, t: 5, dur: 30, height: 14, kind: 'leap' };
    w.frogs[3].state = 'leap-air';
    w.resize(24, 14);
    run(w, 60);
    for (const f of w.frogs) { expect(w.free(f.x, f.y)).toBe(true); expect(w.groundAt(f.x, f.y)).toBe('grass'); }
    for (const c of [...w.bugs, ...w.butterflies]) { expect(c.x).toBeLessThan(w.map.width); expect(c.y).toBeLessThan(w.map.height); }
    expect(w.bugs.length).toBeLessThanOrEqual(T.bugsMax);
    expect(w.butterflies).toHaveLength(T.butterflies);
  });

  it('a bigger meadow has more bugs and butterflies, as densely as before', () => {
    const w = new World({ seed: 3 });
    expect(w.bugs).toHaveLength(T.bugsStart);
    w.resize(48, 28);
    expect(w.bugs).toHaveLength(T.bugsStart * 4);
    expect(w.butterflies).toHaveLength(T.butterflies * 4);
    expect(w.butterflies.some((b) => b.x > 24 * 16 || b.y > 14 * 16)).toBe(true);
  });

  it('the Fly Feast jar stays on the stump by the mushroom ring', () => {
    const w = new World({ seed: 3 });
    const jar = w.feast.jar;
    w.resize(60, 50);
    expect(w.map.props.filter((p) => p.kind === 'stump').length).toBeGreaterThan(1);
    expect(w.feast.jar).toEqual(jar);
  });

  it('survives random resizing with busy frogs, a stork and a hedgehog', () => {
    const w = worldWith(4, { settings: { bumping: true, stork: 'often' } });
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    w.stork.startVisit();
    for (let k = 0; k < 150; k++) {
      w.resize(24 + Math.floor(rnd() * 41), 14 + Math.floor(rnd() * 51));
      if (w.stork.s.state === 'away') w.stork.startVisit();
      if (k % 10 === 0) w.hedgehog.nextAt = 0;
      const dirs = w.frogs.map(() => rnd() * Math.PI * 2);
      run(w, 60, (t, id) => ({ mx: Math.cos(dirs[id % 4]), my: Math.sin(dirs[id % 4]), leap: t === 20, croak: t === 5, tongue: t === 50 }));
      for (const f of w.frogs) {
        expect(f.x).toBeGreaterThan(0); expect(f.x).toBeLessThan(w.map.width);
        expect(f.y).toBeGreaterThan(0); expect(f.y).toBeLessThan(w.map.height);
        if (f.state === 'idle' && f.medium === 'land') expect(w.map.blocked[Math.floor(f.y / 16)][Math.floor(f.x / 16)]).toBe(false);
      }
    }
  });
});
