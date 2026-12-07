import { describe, expect, it } from 'vitest';
import { parseMap, validateMap, wangIndex } from '../../src/sim/map.ts';
import { MEADOW_LAYOUT } from '../../src/data/meadow.ts';

describe('meadow map (WD-01, WD-05, §6.5 checks)', () => {
  const map = parseMap(MEADOW_LAYOUT);
  it('is exactly 24 × 14 tiles', () => {
    expect(map.cols).toBe(24);
    expect(map.rows).toBe(14);
    expect(map.errors).toEqual([]);
  });
  it('passes every map check', () => {
    expect(validateMap(map)).toEqual([]);
  });
  it('has the spawn point in the pond', () => {
    expect(map.ground[Math.floor(map.spawn.y / 16)][Math.floor(map.spawn.x / 16)]).toBe('water');
  });
  it('places the expected props', () => {
    const count = (k: string) => map.props.filter((p) => p.kind === k).length;
    expect(count('lily-pad')).toBe(4);
    expect(count('mushroom')).toBe(4);
    expect(count('log')).toBe(1);
    expect(count('tall-grass')).toBeGreaterThan(10);
  });
  it('detects broken maps', () => {
    const broken = MEADOW_LAYOUT.map((r) => r.replace('S', '~'));
    broken[5] = ',' + broken[5].slice(1);
    const problems = validateMap(parseMap(broken));
    expect(problems.some((p) => p.includes('spawn'))).toBe(true);
    expect(problems.some((p) => p.includes('edge'))).toBe(true);
  });
  it('computes Wang indices for the shore', () => {
    const isWater = (x: number, y: number) => map.ground[y][x] === 'water';
    expect(wangIndex(map, 1, 6, isWater)).toBe(0);
    // A tile in the middle of the pond is all water.
    expect(wangIndex(map, 18, 5, isWater)).toBe(15);
  });
});
