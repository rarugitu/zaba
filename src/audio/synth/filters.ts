/** Filters (all return new arrays or work in place where noted). */
import { SR, TAU } from './core.ts';

export type FilterType = 'lp' | 'hp' | 'bp';

/**
 * Topology-preserving state-variable filter (Zavalishin), 12 dB/oct.
 * `cutoff` may be a constant or a per-sample array (for sweeps). Q ≈ 0.707 is flat.
 */
export function svf(x: Float32Array, type: FilterType, cutoff: number | Float32Array, q = 0.707, sr = SR): Float32Array {
  const y = new Float32Array(x.length);
  const k = 1 / Math.max(0.05, q);
  let ic1 = 0, ic2 = 0;
  const nyq = sr * 0.45;
  let g = 0, a1 = 0, a2 = 0, a3 = 0;
  const setG = (fc: number) => {
    g = Math.tan((Math.PI * Math.min(nyq, Math.max(10, fc))) / sr);
    a1 = 1 / (1 + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
  };
  const varying = typeof cutoff !== 'number';
  if (!varying) setG(cutoff);
  for (let i = 0; i < x.length; i++) {
    if (varying && (i & 7) === 0) setG(cutoff[i]);
    const v0 = x[i];
    const v3 = v0 - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    y[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : v0 - k * v1 - v2;
  }
  return y;
}

/** One-pole low-pass, in place. */
export function onePoleLP(x: Float32Array, fc: number, sr = SR): Float32Array {
  const a = Math.exp((-TAU * fc) / sr);
  let z = 0;
  for (let i = 0; i < x.length; i++) {
    z = x[i] * (1 - a) + z * a;
    x[i] = z;
  }
  return x;
}

/** One-pole high-pass, in place. Used as a DC blocker at ~20 Hz. */
export function onePoleHP(x: Float32Array, fc = 20, sr = SR): Float32Array {
  const r = Math.exp((-TAU * fc) / sr);
  let px = 0, py = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] - px + r * py;
    px = x[i];
    py = v;
    x[i] = v;
  }
  return x;
}

export const dcBlock = (x: Float32Array, sr = SR): Float32Array => onePoleHP(x, 18, sr);
