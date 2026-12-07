/** Envelopes and control curves. */
import { SR } from './core.ts';

export interface Env {
  /** Attack time (s), raised-cosine so it never clicks. */
  a: number;
  /** Hold at peak (s). */
  h?: number;
  /** Decay time (s) towards the sustain level (exponential, ~99% reached at the end). */
  d?: number;
  /** Sustain level 0..1 (default 1 if no decay, else 0). */
  s?: number;
  /** Sustain time (s), after the decay. */
  st?: number;
  /** Release time (s) to silence (smooth, zero slope at the end). */
  r: number;
}

export const envLength = (e: Env): number => e.a + (e.h ?? 0) + (e.d ?? 0) + (e.st ?? 0) + e.r;

export function adsr(e: Env, sr = SR, length?: number): Float32Array {
  const A = Math.round(e.a * sr), H = Math.round((e.h ?? 0) * sr), D = Math.round((e.d ?? 0) * sr);
  const ST = Math.round((e.st ?? 0) * sr), R = Math.max(1, Math.round(e.r * sr));
  const sus = e.s ?? (D > 0 ? 0 : 1);
  const n = length ?? A + H + D + ST + R;
  const out = new Float32Array(n);
  let i = 0;
  for (let j = 0; j < A && i < n; j++, i++) out[i] = 0.5 - 0.5 * Math.cos((Math.PI * j) / A);
  for (let j = 0; j < H && i < n; j++, i++) out[i] = 1;
  for (let j = 0; j < D && i < n; j++, i++) out[i] = sus + (1 - sus) * Math.exp((-4.6 * j) / D);
  const lvl = D > 0 ? sus + (1 - sus) * 0.01 : 1;
  for (let j = 0; j < ST && i < n; j++, i++) out[i] = lvl;
  for (let j = 0; j < R && i < n; j++, i++) {
    const x = 1 - j / R;
    out[i] = lvl * x * x;
  }
  return out;
}

/** Exponential decay with time constant tau (s), and a short smooth attack. */
export function expDecay(n: number, tau: number, attack = 0.002, sr = SR): Float32Array {
  const out = new Float32Array(n);
  const A = Math.max(1, Math.round(attack * sr));
  const k = Math.exp(-1 / (tau * sr));
  let v = 1;
  for (let i = 0; i < n; i++) {
    const a = i < A ? 0.5 - 0.5 * Math.cos((Math.PI * i) / A) : 1;
    out[i] = v * a;
    v *= k;
  }
  return out;
}

/**
 * Piecewise curve through [time s, value] points, held after the last point.
 * `exp` interpolates geometrically (values must be > 0), good for frequencies.
 */
export function curve(n: number, pts: [number, number][], exp = false, sr = SR): Float32Array {
  const out = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    while (k < pts.length - 1 && t >= pts[k + 1][0]) k++;
    if (k >= pts.length - 1 || t <= pts[0][0]) {
      out[i] = t <= pts[0][0] ? pts[0][1] : pts[pts.length - 1][1];
      continue;
    }
    const [t0, v0] = pts[k], [t1, v1] = pts[k + 1];
    const f = (t - t0) / Math.max(1e-9, t1 - t0);
    out[i] = exp ? v0 * Math.pow(v1 / v0, f) : v0 + (v1 - v0) * f;
  }
  return out;
}
