import { describe, expect, it } from 'vitest';
import { MUSIC_IDS, type MusicId } from '../../src/assets/spec.ts';
import { compileTrack, getCompiled, noteKeysFor, TRACKS } from '../../src/audio/music/index.ts';
import { renderNote } from '../../src/audio/music/notes.ts';
import { mixTrack } from '../../src/audio/music/render.ts';
import { typicalStep } from '../../src/audio/synth/analysis.ts';
import { SR, mean, peak, rms } from '../../src/audio/synth/core.ts';

const bank = new Map(noteKeysFor().map((k) => [k, renderNote(k)]));
const sample = (k: string) => bank.get(k)!;

/** Appendix C.2: tempo and (approximate) length. */
const BRIEF: Record<MusicId, { bpm: number; min: number; max: number; loop: boolean }> = {
  'mus-meadow': { bpm: 88, min: 140, max: 165, loop: true },
  'mus-meadow-b': { bpm: 92, min: 80, max: 100, loop: true },
  'mus-stork': { bpm: 104, min: 25, max: 35, loop: true },
  'mus-chorus': { bpm: 120, min: 2.5, max: 4, loop: false },
  'mus-fly-feast': { bpm: 112, min: 80, max: 100, loop: true },
};
const PENTA = new Set([0, 2, 4, 7, 9]);
const DIATONIC = new Set([0, 2, 4, 5, 7, 9, 11]);
const MELODIC = new Set(['flute', 'marimba', 'chime']);

describe.each(MUSIC_IDS)('%s', (id) => {
  const track = TRACKS[id]();
  const ct = getCompiled(id);

  it('follows the brief (tempo, length, loop)', () => {
    const b = BRIEF[id];
    if (id !== 'mus-chorus') expect(track.bpm).toBe(b.bpm);
    expect(ct.length).toBeGreaterThanOrEqual(b.min);
    expect(ct.length).toBeLessThanOrEqual(b.max);
    expect(ct.loop).toBe(b.loop);
  });

  it('stays in C major; melodies use the C major pentatonic (SG-05)', () => {
    for (const e of track.events) {
      if (e.inst === 'shaker' || e.inst === 'kick' || e.inst === 'woodblock') continue;
      const pc = ((e.midi % 12) + 12) % 12;
      expect(DIATONIC.has(pc), `${e.inst} ${e.midi}`).toBe(true);
      if (MELODIC.has(e.inst)) expect(PENTA.has(pc), `${e.inst} ${e.midi} at beat ${e.t}`).toBe(true);
    }
  });

  it('has every note sample it needs and sensible gains', () => {
    for (const n of ct.notes) {
      expect(bank.has(n.key)).toBe(true);
      expect(n.gain).toBeGreaterThan(0);
      expect(n.gain).toBeLessThan(1.5);
      expect(n.time).toBeGreaterThanOrEqual(0);
      expect(n.time).toBeLessThan(ct.length + 0.01);
    }
  });

  it('mixes down cleanly: finite, peak ≤ 1, no DC', () => {
    const [L, R] = mixTrack(ct, sample);
    for (const ch of [L, R]) {
      expect(ch.every(Number.isFinite)).toBe(true);
      expect(peak(ch)).toBeLessThanOrEqual(0.95);
      expect(peak(ch)).toBeGreaterThan(0.2);
      expect(Math.abs(mean(ch))).toBeLessThan(0.003);
    }
    if (ct.loop) {
      // seamless: the wrap from the last sample to the first is an ordinary step
      for (const ch of [L, R]) expect(Math.abs(ch[ch.length - 1] - ch[0])).toBeLessThanOrEqual(3 * typicalStep(ch));
      // and the level does not jump at the loop point
      const w = Math.round(SR * 2);
      const a = rms(L, 0, w), b = rms(L, L.length - w, L.length);
      expect(a / b).toBeGreaterThan(0.25);
      expect(a / b).toBeLessThan(4);
    } else {
      expect(Math.abs(L[L.length - 1])).toBeLessThan(1e-3);
    }
  });

  it('is deterministic', () => {
    expect(compileTrack(TRACKS[id]())).toEqual(ct);
  });
});

describe('composition structure', () => {
  const barsOf = (id: MusicId, inst: string) => {
    const t = TRACKS[id]();
    const bars = new Map<number, string[]>();
    for (const e of t.events.filter((e) => e.inst === inst)) {
      const b = Math.floor((e.t + 0.05) / 4);
      bars.set(b, [...(bars.get(b) ?? []), String(e.midi)]);
    }
    return [...bars.values()].map((v) => v.join(','));
  };
  it('the meadow melody has real variety (many distinct bars), not a short repeated cell', () => {
    const bars = [...barsOf('mus-meadow', 'flute'), ...barsOf('mus-meadow', 'marimba')];
    expect(new Set(bars).size).toBeGreaterThanOrEqual(30);
  });
  it('every looping track uses several sections (distinct chord/melody bars)', () => {
    for (const id of ['mus-meadow-b', 'mus-fly-feast', 'mus-stork'] as MusicId[]) {
      const lead = id === 'mus-stork' ? 'bassoon' : 'marimba';
      expect(new Set(barsOf(id, lead)).size, id).toBeGreaterThanOrEqual(id === 'mus-stork' ? 7 : 16);
    }
  });
});
