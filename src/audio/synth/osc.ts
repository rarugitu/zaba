/** Band-limited oscillators and noise. Frequencies may be constant or per-sample arrays. */
import { SR, TAU } from './core.ts';
import type { Rng } from './rng.ts';

export type Wave = 'sine' | 'triangle' | 'square' | 'saw';
export type NoiseColor = 'white' | 'pink' | 'brown';

function polyBlep(t: number, dt: number): number {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

export function osc(wave: Wave, freq: number | Float32Array, n: number, opts: { duty?: number; phase?: number; sr?: number } = {}): Float32Array {
  const sr = opts.sr ?? SR;
  const out = new Float32Array(n);
  const duty = opts.duty ?? 0.5;
  let ph = opts.phase ?? 0;
  // leaky-integrated band-limited square → triangle, started on the right value so there is no DC
  let tri = ph < 0.5 ? -1 + 4 * ph : 3 - 4 * ph;
  const fixed = typeof freq === 'number';
  for (let i = 0; i < n; i++) {
    const f = fixed ? freq : freq[i];
    const dt = Math.min(0.49, Math.abs(f) / sr);
    let v: number;
    switch (wave) {
      case 'sine':
        v = Math.sin(TAU * ph);
        break;
      case 'saw':
        v = 2 * ph - 1 - polyBlep(ph, dt);
        break;
      case 'square': {
        v = ph < duty ? 1 : -1;
        v += polyBlep(ph, dt);
        v -= polyBlep((ph + 1 - duty) % 1, dt);
        break;
      }
      case 'triangle': {
        let sq = ph < 0.5 ? 1 : -1;
        sq += polyBlep(ph, dt);
        sq -= polyBlep((ph + 0.5) % 1, dt);
        tri = dt * 4 * sq + (1 - dt * 0.02) * tri;
        v = tri;
        break;
      }
    }
    out[i] = v;
    ph += dt;
    if (ph >= 1) ph -= 1;
  }
  return out;
}

/** Sum of sine harmonics (amps[k] for harmonic k+1), skipping anything above 0.45·sr. */
export function additive(freq: number | Float32Array, amps: number[], n: number, sr = SR): Float32Array {
  const out = new Float32Array(n);
  const fixed = typeof freq === 'number';
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f = fixed ? freq : freq[i];
    const s1 = Math.sin(TAU * ph), c1 = Math.cos(TAU * ph);
    // Chebyshev-style recurrence: sin((k+1)x) = 2cos(x)sin(kx) - sin((k-1)x)
    let sPrev = 0, sCur = s1, v = 0;
    for (let k = 0; k < amps.length; k++) {
      if ((k + 1) * f < sr * 0.45) v += amps[k] * sCur;
      const sNext = 2 * c1 * sCur - sPrev;
      sPrev = sCur;
      sCur = sNext;
    }
    out[i] = v;
    ph += f / sr;
    if (ph >= 1) ph -= 1;
  }
  return out;
}

export function noise(color: NoiseColor, n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  if (color === 'white') {
    for (let i = 0; i < n; i++) out[i] = rng() * 2 - 1;
  } else if (color === 'pink') {
    // Paul Kellet's economy pink filter
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) {
      const w = rng() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
    }
  } else {
    let b = 0;
    for (let i = 0; i < n; i++) {
      b = (b + 0.02 * (rng() * 2 - 1)) / 1.02;
      out[i] = b * 3.5;
    }
  }
  return out;
}

/** Damped sinusoid A·r^n·sin(wn) via a 2-pole resonator recursion (cheap modal synthesis). */
export function dampedSine(out: Float32Array, freq: number, amp: number, tau: number, offset = 0, sr = SR): void {
  if (freq >= sr * 0.45) return;
  const w = (TAU * freq) / sr;
  const r = Math.exp(-1 / (tau * sr));
  const c = 2 * r * Math.cos(w), r2 = r * r;
  let y2 = 0, y1 = amp * r * Math.sin(w);
  const limit = Math.min(out.length, offset + Math.ceil(tau * sr * 9));
  if (offset + 1 < out.length) out[offset + 1] += y1;
  for (let i = offset + 2; i < limit; i++) {
    const y = c * y1 - r2 * y2;
    out[i] += y;
    y2 = y1;
    y1 = y;
  }
}
