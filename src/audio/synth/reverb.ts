/**
 * Small, warm "room" reverb. The impulse response is generated here and used by a
 * ConvolverNode in the browser; the offline renderer convolves with the very same IR,
 * so WAV previews sound like the game.
 */
import { SR } from './core.ts';
import { fft } from './analysis.ts';
import { makeRng } from './rng.ts';

/** Stereo impulse response: decorrelated noise, exponential decay, darkening over time. Energy-normalized. */
export function reverbIR(seconds = 1.6, t60 = 1.3, seed = 4242, sr = SR): [Float32Array, Float32Array] {
  const n = Math.round(seconds * sr);
  const pre = Math.round(0.012 * sr);
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  for (let ch = 0; ch < 2; ch++) {
    const rng = makeRng(seed + ch * 101);
    const buf = out[ch];
    let z = 0;
    let energy = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const fc = 6500 * Math.exp(-t / 0.35) + 1200;
      const a = Math.exp((-2 * Math.PI * fc) / sr);
      z = (rng() * 2 - 1) * (1 - a) + z * a;
      const env = Math.pow(0.001, t / t60) * Math.min(1, t / 0.01);
      const fadeOut = i > n - sr * 0.1 ? (n - i) / (sr * 0.1) : 1;
      buf[i] = z * env * fadeOut;
      energy += buf[i] * buf[i];
    }
    const g = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < n; i++) buf[i] *= g;
  }
  return out;
}

/**
 * FFT overlap-add convolution. With `circular`, the tail past the end wraps to the start,
 * which keeps a looped track seamless.
 */
export function convolve(x: Float32Array, h: Float32Array, circular = false): Float32Array {
  let size = 1;
  while (size < h.length * 2) size <<= 1;
  const block = size - h.length + 1;
  const hr = new Float64Array(size), hi = new Float64Array(size);
  hr.set(h);
  fft(hr, hi);
  const total = x.length + h.length - 1;
  const y = new Float64Array(total);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let s = 0; s < x.length; s += block) {
    re.fill(0); im.fill(0);
    const end = Math.min(x.length, s + block);
    for (let i = s; i < end; i++) re[i - s] = x[i];
    fft(re, im);
    for (let k = 0; k < size; k++) {
      const r = re[k] * hr[k] - im[k] * hi[k];
      im[k] = re[k] * hi[k] + im[k] * hr[k];
      re[k] = r;
    }
    fft(re, im, true);
    const lim = Math.min(size, total - s);
    for (let i = 0; i < lim; i++) y[s + i] += re[i];
  }
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = y[i];
  if (circular) for (let i = x.length; i < total; i++) out[i % x.length] += y[i];
  return out;
}
