import { describe, expect, it } from 'vitest';
import { MUSIC_IDS, SFX_IDS } from '../../src/assets/spec.ts';
import { buildJobs, generateAll } from '../../src/audio/bank.ts';
import { noteKeysFor } from '../../src/audio/music/index.ts';
import { SR } from '../../src/audio/synth/core.ts';

describe('generation budget (SG-04, PF-05)', () => {
  it('generates every sound and note sample in under 1.5 s, deterministically', () => {
    const t0 = performance.now();
    const bank = generateAll();
    const ms = performance.now() - t0;
    console.log(`[audio] full generation: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1500);
    expect(bank.sfx.size).toBe(SFX_IDS.length);
    expect(bank.notes.size).toBe(noteKeysFor(MUSIC_IDS).length);
    expect(bank.ir).toHaveLength(2);
    let total = 0;
    for (const b of [...bank.sfx.values(), ...bank.notes.values()]) total += b.length;
    // memory stays reasonable: under 4 minutes of mono audio (~42 MB of Float32)
    expect(total / SR).toBeLessThan(240);
    const again = generateAll();
    expect(again.notes.get('marimba:72')).toEqual(bank.notes.get('marimba:72'));
    expect(again.sfx.get('sfx-hop')).toEqual(bank.sfx.get('sfx-hop'));
  });

  it('splits the work into small jobs so the loading bar can move', () => {
    const jobs = buildJobs();
    expect(jobs.length).toBeGreaterThan(100);
    let worst = 0;
    for (const j of jobs) {
      const t = performance.now();
      j.run();
      worst = Math.max(worst, performance.now() - t);
    }
    expect(worst).toBeLessThan(120);
  });
});
