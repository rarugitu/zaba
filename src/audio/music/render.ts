/**
 * Offline mixdown of a compiled track (WAV previews and tests). Mirrors what the engine does
 * live: same samples, gains, equal-power pan, damping ramps and reverb IR. Loops are mixed
 * circularly (tails wrap to the start), so the rendered loop is seamless.
 */
import { SR, samples } from '../synth/core.ts';
import { convolve } from '../synth/reverb.ts';
import { DAMP_SEC, type CompiledTrack } from './types.ts';

export interface MixOpts {
  /** Reverb send level and impulse response (as used by the engine). */
  reverb?: { wet: number; ir: [Float32Array, Float32Array] };
  /** Extra tail (s) for one-shots. */
  tail?: number;
}

export function mixTrack(ct: CompiledTrack, sample: (key: string) => Float32Array, o: MixOpts = {}): [Float32Array, Float32Array] {
  let n = samples(ct.length);
  if (!ct.loop) {
    for (const note of ct.notes) n = Math.max(n, samples(note.time) + sample(note.key).length);
    n += samples(o.tail ?? 0);
  }
  const L = new Float32Array(n), R = new Float32Array(n);
  const damp = samples(DAMP_SEC);
  for (const note of ct.notes) {
    const src = sample(note.key);
    const x = (note.pan + 1) / 2;
    const gl = Math.cos((x * Math.PI) / 2) * note.gain, gr = Math.sin((x * Math.PI) / 2) * note.gain;
    const start = Math.round(note.time * SR);
    const stop = note.stop !== undefined ? Math.round(note.stop * SR) : Infinity;
    const len = Math.min(src.length, stop + damp);
    let j = ct.loop ? start % n : start;
    for (let i = 0; i < len; i++) {
      const env = i < stop ? 1 : 1 - (i - stop) / damp;
      const v = src[i] * env;
      if (j < n) {
        L[j] += v * gl;
        R[j] += v * gr;
      }
      if (++j === n && ct.loop) j = 0;
    }
  }
  if (o.reverb) {
    const { wet, ir } = o.reverb;
    const wl = convolve(L, ir[0], ct.loop), wr = convolve(R, ir[1], ct.loop);
    for (let i = 0; i < n; i++) {
      L[i] += wl[i] * wet;
      R[i] += wr[i] * wet;
    }
  }
  return [L, R];
}
