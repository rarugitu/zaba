/** Listen-free analysis helpers: FFT, pitch, spectral balance, continuity. Used by tests and tools. */
import { SR } from './core.ts';

/** In-place iterative radix-2 FFT. re/im length must be a power of two. */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** Average power spectrum (Hann-windowed frames of `size`), bins 0..size/2. */
export function powerSpectrum(buf: Float32Array, size = 2048): Float64Array {
  const out = new Float64Array(size / 2 + 1);
  const re = new Float64Array(size), im = new Float64Array(size);
  const hop = size / 2;
  let frames = 0;
  for (let s = 0; s + size <= Math.max(buf.length, size); s += hop) {
    for (let i = 0; i < size; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
      re[i] = (buf[s + i] ?? 0) * w;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k <= size / 2; k++) out[k] += re[k] * re[k] + im[k] * im[k];
    frames++;
  }
  for (let k = 0; k < out.length; k++) out[k] /= Math.max(1, frames);
  return out;
}

/** Fraction of spectral energy above `hz`. */
export function energyAbove(buf: Float32Array, hz: number, sr = SR): number {
  const p = powerSpectrum(buf);
  const size = (p.length - 1) * 2;
  let hi = 0, tot = 0;
  for (let k = 1; k < p.length; k++) {
    tot += p[k];
    if ((k * sr) / size >= hz) hi += p[k];
  }
  return tot > 0 ? hi / tot : 0;
}

/** Spectral centroid in Hz. */
export function centroid(buf: Float32Array, sr = SR): number {
  const p = powerSpectrum(buf);
  const size = (p.length - 1) * 2;
  let num = 0, den = 0;
  for (let k = 1; k < p.length; k++) {
    num += p[k] * ((k * sr) / size);
    den += p[k];
  }
  return den > 0 ? num / den : 0;
}

/**
 * Fundamental frequency by normalized autocorrelation over buf[start, start+len).
 * Picks the first lag whose correlation is within 10% of the best one (avoids octave errors).
 */
export function estimateF0(buf: Float32Array, start: number, len: number, minHz = 60, maxHz = 1200, sr = SR): number {
  const minLag = Math.floor(sr / maxHz), maxLag = Math.ceil(sr / minHz);
  const x = buf.subarray(start, start + len + maxLag);
  const corr = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag++) {
    let s = 0, e1 = 0, e2 = 0;
    for (let i = 0; i < len; i++) {
      const a = x[i], b = x[i + lag] ?? 0;
      s += a * b; e1 += a * a; e2 += b * b;
    }
    corr[lag] = s / Math.sqrt(e1 * e2 + 1e-12);
  }
  let best = -1;
  for (let lag = minLag + 1; lag <= maxLag; lag++) best = Math.max(best, corr[lag]);
  for (let lag = minLag + 1; lag <= maxLag; lag++) {
    if (corr[lag] >= best * 0.9 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      const a = corr[lag - 1], b = corr[lag], c = corr[lag + 1];
      const d = a - 2 * b + c;
      const off = d !== 0 ? (0.5 * (a - c)) / d : 0;
      return sr / (lag + off);
    }
  }
  return 0;
}

/** Largest absolute sample-to-sample step. */
export function maxStep(buf: Float32Array): number {
  let m = 0;
  for (let i = 1; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i] - buf[i - 1]));
  return m;
}

/** Typical (95th percentile) absolute sample-to-sample step. */
export function typicalStep(buf: Float32Array): number {
  const steps = new Float32Array(Math.max(1, buf.length - 1));
  for (let i = 1; i < buf.length; i++) steps[i - 1] = Math.abs(buf[i] - buf[i - 1]);
  steps.sort();
  return steps[Math.floor(steps.length * 0.95)];
}
