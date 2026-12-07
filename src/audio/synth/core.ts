/**
 * Pure DSP helpers shared by every generator (PRD §9.2).
 * Everything here runs in Node and in the browser, allocates Float32Arrays and never touches
 * Web Audio, so the same code renders WAV previews, unit tests and the in-game buffers.
 */

/** Generation sample rate. Buffers are created at this rate; the browser resamples if its context differs. */
export const SR = 44100;

export const TAU = Math.PI * 2;

/** Seconds → sample count (at least 1). */
export function samples(sec: number, sr = SR): number {
  return Math.max(1, Math.round(sec * sr));
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'C4' → 60, 'F#3' → 54, 'Bb2' → 46. */
export function noteToMidi(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`Bad note name "${name}"`);
  const acc = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return PC[m[1]] + acc + (Number(m[3]) + 1) * 12;
}

export function noteFreq(name: string): number {
  return midiToFreq(noteToMidi(name));
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** Adds src × gain into dst starting at sample offset (clipped to dst). */
export function mixInto(dst: Float32Array, src: Float32Array, offset = 0, gain = 1): void {
  const start = Math.max(0, offset);
  const end = Math.min(dst.length, offset + src.length);
  for (let i = start; i < end; i++) dst[i] += src[i - offset] * gain;
}

/** Adds src into dst, wrapping around the end (for seamless loops). */
export function mixWrap(dst: Float32Array, src: Float32Array, offset: number, gain = 1): void {
  const n = dst.length;
  let j = ((offset % n) + n) % n;
  for (let i = 0; i < src.length; i++) {
    dst[j] += src[i] * gain;
    if (++j === n) j = 0;
  }
}

export function scale(buf: Float32Array, g: number): Float32Array {
  for (let i = 0; i < buf.length; i++) buf[i] *= g;
  return buf;
}

export function multiply(buf: Float32Array, env: Float32Array): Float32Array {
  const n = Math.min(buf.length, env.length);
  for (let i = 0; i < n; i++) buf[i] *= env[i];
  for (let i = n; i < buf.length; i++) buf[i] = 0;
  return buf;
}

export function peak(buf: Float32Array): number {
  let p = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > p) p = a;
  }
  return p;
}

export function mean(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i];
  return s / buf.length;
}

export function rms(buf: Float32Array, start = 0, end = buf.length): number {
  let s = 0;
  for (let i = start; i < end; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, end - start));
}

/** Smooth (raised-cosine) fade in and out, in seconds, so nothing ever clicks. */
export function fadeEdges(buf: Float32Array, inSec: number, outSec: number, sr = SR): Float32Array {
  const a = Math.min(buf.length >> 1, Math.round(inSec * sr));
  const b = Math.min(buf.length >> 1, Math.round(outSec * sr));
  for (let i = 0; i < a; i++) buf[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / a);
  for (let i = 0; i < b; i++) buf[buf.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / b);
  return buf;
}

/** Drops trailing near-silence (keeps a short tail), returning a subarray copy. */
export function trimTail(buf: Float32Array, threshold = 1e-4, keepSec = 0.01, sr = SR): Float32Array {
  let end = buf.length;
  while (end > 1 && Math.abs(buf[end - 1]) < threshold) end--;
  end = Math.min(buf.length, end + Math.round(keepSec * sr));
  return end === buf.length ? buf : buf.slice(0, end);
}

/**
 * Short-term loudness proxy: the loudest 50 ms RMS of the signal after a gentle 2nd-order
 * high-pass at 150 Hz (small speakers and young ears barely hear the low end, so thumps
 * must not be boosted just because they carry lots of energy down there).
 */
export function loudness(buf: Float32Array, sr = SR): number {
  const hp = highpass2(buf, 150, 0.707, sr);
  const win = Math.max(1, Math.round(0.05 * sr));
  let best = 0;
  let acc = 0;
  for (let i = 0; i < hp.length; i++) {
    acc += hp[i] * hp[i];
    if (i >= win) acc -= hp[i - win] * hp[i - win];
    if (i >= win - 1 || i === hp.length - 1) {
      const r = Math.sqrt(Math.max(0, acc) / Math.min(win, i + 1));
      if (r > best) best = r;
    }
  }
  return best;
}

/** Plain 2nd-order high-pass (RBJ biquad) used by loudness(). */
function highpass2(x: Float32Array, f: number, q: number, sr: number): Float32Array {
  const w = (TAU * f) / sr;
  const alpha = Math.sin(w) / (2 * q);
  const cw = Math.cos(w);
  const a0 = 1 + alpha;
  const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = (1 + cw) / 2 / a0;
  const a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

/**
 * Normalizes a sound: loudness to `target` (linear RMS of loudness()), then caps the peak.
 * `level` is a per-sound trim in dB applied on top (SG-09).
 */
export function normalize(buf: Float32Array, opts: { target?: number; levelDb?: number; peakCap?: number; sr?: number } = {}): Float32Array {
  const target = (opts.target ?? 0.2) * dbToGain(opts.levelDb ?? 0);
  const cap = opts.peakCap ?? 0.89;
  const l = loudness(buf, opts.sr ?? SR);
  const p = peak(buf);
  if (p === 0) return buf;
  const g = Math.min(l > 0 ? target / l : Infinity, cap / p);
  return scale(buf, g);
}
