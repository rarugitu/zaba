import { describe, expect, it } from 'vitest';
import { MUSIC_IDS, SFX_IDS } from '../../src/assets/spec.ts';
import { buildJobs, generateAll } from '../../src/audio/bank.ts';
import { noteKeysFor } from '../../src/audio/music/index.ts';
import { SR } from '../../src/audio/synth/core.ts';

/**
 * Timing checks are REPORT-ONLY in CI (GitHub Actions sets CI=true): shared runners have unpredictable
 * speed, and the SG-04 budget is defined for the reference Mac. Locally they still fail when too slow.
 * Everything that isn't about speed (completeness, memory, determinism) is asserted everywhere.
 */
const TIMING_REPORT_ONLY = !!process.env.CI;

describe('generation budget (SG-04, PF-05)', () => {
  it('generates every sound and note sample in under 1.5 s, deterministically', () => {
    const t0 = performance.now();
    const bank = generateAll();
    const ms = performance.now() - t0;
    console.log(`[audio] full generation: ${ms.toFixed(0)} ms${TIMING_REPORT_ONLY && ms >= 1500 ? ' (over the 1.5 s budget; report-only in CI)' : ''}`);
    if (!TIMING_REPORT_ONLY) expect(ms).toBeLessThan(1500);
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
    console.log(`[audio] slowest job: ${worst.toFixed(0)} ms`);
    if (!TIMING_REPORT_ONLY) expect(worst).toBeLessThan(120);
  });
});
