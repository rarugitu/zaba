import { describe, expect, it } from 'vitest';
import { SFX_IDS, type SfxId } from '../../src/assets/spec.ts';
import { isLoop, missingSfx, renderSfx } from '../../src/audio/sfx.ts';
import { energyAbove, estimateF0, maxStep, typicalStep } from '../../src/audio/synth/analysis.ts';
import { SR, loudness, mean, noteFreq, peak, rms } from '../../src/audio/synth/core.ts';

const rendered = new Map<SfxId, Float32Array>(SFX_IDS.map((id) => [id, renderSfx(id)]));

describe('sound effects', () => {
  it('has a definition for every id in SFX_IDS', () => {
    expect(missingSfx()).toEqual([]);
  });

  describe.each(SFX_IDS)('%s', (id) => {
    const x = rendered.get(id)!;
    it('is finite, normalized and DC-free', () => {
      expect(x.length).toBeGreaterThan(SR * 0.05);
      expect(x.every(Number.isFinite)).toBe(true);
      expect(peak(x)).toBeLessThanOrEqual(0.9);
      expect(peak(x)).toBeGreaterThan(0.02);
      expect(Math.abs(mean(x))).toBeLessThan(0.002);
    });
    it('is soft: little energy above 8 kHz, no hard steps', () => {
      expect(energyAbove(x, 8000)).toBeLessThan(0.01);
      expect(maxStep(x)).toBeLessThan(0.25);
    });
    it('has a sensible loudness', () => {
      const l = loudness(x);
      expect(l).toBeGreaterThan(0.01);
      expect(l).toBeLessThan(0.26);
    });
    if (isLoop(id)) {
      it('loops seamlessly', () => {
        const step = Math.abs(x[x.length - 1] - x[0]);
        expect(step).toBeLessThanOrEqual(Math.max(3 * typicalStep(x), 1e-3));
        const half = Math.round(SR * 0.5);
        const a = rms(x, 0, half), b = rms(x, x.length - half, x.length);
        if (id !== 'amb-birds') {
          // continuous beds keep their level across the loop point (birds are sparse events that wrap)
          expect(a / b).toBeGreaterThan(0.4);
          expect(a / b).toBeLessThan(2.5);
        }
      });
    } else {
      it('starts and ends in silence (no clicks)', () => {
        expect(Math.abs(x[0])).toBeLessThan(1e-3);
        expect(Math.abs(x[x.length - 1])).toBeLessThan(1e-3);
      });
    }
  });

  it('is deterministic', () => {
    for (const id of ['sfx-splash-in', 'amb-birds', 'sfx-croak-p3', 'sfx-chorus'] as SfxId[]) {
      expect(renderSfx(id)).toEqual(rendered.get(id));
    }
  });
});

describe('croaks and chimes (AC-07, Appendix C.3)', () => {
  const notes = ['C3', 'E3', 'G3', 'A3'];
  it.each(notes.map((n, i) => [n, i + 1]))('croak %s for P%i sits on its note (long and short)', (note, p) => {
    for (const suffix of ['', '-short']) {
      const x = rendered.get(`sfx-croak-p${p}${suffix}` as SfxId)!;
      const f0 = estimateF0(x, Math.round(0.09 * SR), 2048, 60, 600);
      expect(Math.abs(f0 / noteFreq(note as string) - 1)).toBeLessThan(0.02);
    }
  });
  it.each(['C4', 'E4', 'G4', 'A4'].map((n, i) => [n, i + 1]))('join chime %s for P%i is on its marimba note', (note, p) => {
    const x = rendered.get(`sfx-join-p${p}` as SfxId)!;
    const f0 = estimateF0(x, Math.round(0.02 * SR), 2048, 150, 1000);
    expect(Math.abs(f0 / noteFreq(note as string) - 1)).toBeLessThan(0.02);
  });
  it('long croaks are longer than short ones', () => {
    for (let p = 1; p <= 4; p++) {
      expect(rendered.get(`sfx-croak-p${p}` as SfxId)!.length).toBeGreaterThan(rendered.get(`sfx-croak-p${p}-short` as SfxId)!.length * 1.5);
    }
  });
});
