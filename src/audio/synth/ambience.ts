/**
 * Nature beds (amb-*): seamless loops. Every modulation completes a whole number of cycles per
 * loop, noise is cross-faded from past the end into the start (equal power), and one-shot
 * events (bubbles, bird calls) wrap around the loop point, so the loop has no seam.
 */
import { SR, TAU, mixWrap, multiply, normalize, noteFreq, samples } from './core.ts';
import { adsr, curve } from './env.ts';
import { dcBlock, svf } from './filters.ts';
import { bubble } from './instruments.ts';
import { noise, osc } from './osc.ts';
import { makeRng, type Rng } from './rng.ts';

export interface BreezeParams { kind: 'breeze'; loop: number; lo: number; hi: number; gusts: number }
export interface WaterParams { kind: 'water'; loop: number; laps: number; bubbles: number }
export interface BirdsParams { kind: 'birds'; loop: number; calls: number; notes: string[] }
export type AmbienceParams = BreezeParams | WaterParams | BirdsParams;

/** Periodic smooth modulation in [0,1] with integer cycle counts over the loop. */
function lfo(n: number, loopN: number, cycles: number[], rng: Rng): Float32Array {
  const out = new Float32Array(n);
  const ph = cycles.map(() => rng() * TAU);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < cycles.length; k++) v += Math.sin((TAU * cycles[k] * i) / loopN + ph[k]) / (k + 1);
    out[i] = v;
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { lo = Math.min(lo, out[i]); hi = Math.max(hi, out[i]); }
  for (let i = 0; i < n; i++) out[i] = (out[i] - lo) / (hi - lo || 1);
  return out;
}

/** Folds the extra `xf` samples rendered past the loop end into the start (equal-power cross-fade). */
function foldLoop(x: Float32Array, loopN: number): Float32Array {
  const xf = x.length - loopN;
  const out = x.slice(0, loopN);
  for (let i = 0; i < xf; i++) {
    const p = (i / xf) * (Math.PI / 2);
    out[i] = x[i] * Math.sin(p) + x[loopN + i] * Math.cos(p);
  }
  return out;
}

function breeze(p: BreezeParams, rng: Rng): Float32Array {
  const L = samples(p.loop), xf = samples(1.5), n = L + xf;
  const pink = noise('pink', n, rng), brown = noise('brown', n, rng);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = pink[i] * 0.6 + brown[i] * 0.5;
  const m = lfo(n, L, [p.gusts, p.gusts * 2 + 1, 1], rng);
  const cut = new Float32Array(n);
  for (let i = 0; i < n; i++) cut[i] = p.lo * Math.pow(p.hi / p.lo, m[i]);
  const y = svf(x, 'lp', cut, 0.6);
  for (let i = 0; i < n; i++) y[i] *= 0.35 + 0.65 * m[i];
  return foldLoop(dcBlock(y), L);
}

function water(p: WaterParams, rng: Rng): Float32Array {
  const L = samples(p.loop), xf = samples(1), n = L + xf;
  const lap = svf(noise('brown', n, rng), 'lp', 700, 0.8);
  const m = lfo(n, L, [p.laps, p.laps * 2 + 1, p.laps * 3 + 2], rng);
  for (let i = 0; i < n; i++) lap[i] *= 0.25 + 0.75 * m[i] * m[i];
  const trickle = svf(noise('white', n, rng), 'bp', 1700, 2.5);
  const m2 = lfo(n, L, [p.laps * 5 + 3, p.laps * 7 + 1], rng);
  for (let i = 0; i < n; i++) lap[i] += trickle[i] * 0.18 * m2[i] * m2[i] * m2[i];
  const out = foldLoop(dcBlock(lap), L);
  for (let k = 0; k < p.bubbles; k++) {
    const b = bubble(280 + rng() * 380, 0.04 + rng() * 0.05);
    mixWrap(out, b, Math.floor(rng() * L), 0.05 + rng() * 0.07);
  }
  return out;
}

/** One-pole low-pass whose state is pre-warmed on the loop's end, so the loop point stays continuous. */
function lpCyclic(x: Float32Array, fc: number): void {
  const a = Math.exp((-TAU * fc) / SR);
  let z = 0;
  for (let i = Math.max(0, x.length - 4096); i < x.length; i++) z = x[i] * (1 - a) + z * a;
  for (let i = 0; i < x.length; i++) {
    z = x[i] * (1 - a) + z * a;
    x[i] = z;
  }
}

/** A soft bird chirp: a short sine that glides down onto its note. */
function chirp(f: number, dur: number, slide: number): Float32Array {
  const n = samples(dur + 0.02);
  const fr = curve(n, [[0, f * Math.pow(2, slide / 12)], [dur * 0.7, f]], true);
  const x = osc('sine', fr, n);
  return multiply(x, adsr({ a: 0.006, d: dur, s: 0, r: 0.015 }, SR, n));
}

function birds(p: BirdsParams, rng: Rng): Float32Array {
  const L = samples(p.loop);
  const out = new Float32Array(L);
  const notes = p.notes.map(noteFreq);
  const pick = (): number => notes[Math.floor(rng() * notes.length)];
  for (let c = 0; c < p.calls; c++) {
    const at = Math.floor(((c + rng() * 0.6) / p.calls) * L);
    const kind = Math.floor(rng() * 3);
    const g = 0.4 + 0.6 * rng();
    if (kind === 0) {
      // tweet-tweet
      const f = pick();
      const reps = 2 + Math.floor(rng() * 2);
      for (let r = 0; r < reps; r++) mixWrap(out, chirp(f, 0.06, 3), at + samples(0.13 * r), g);
    } else if (kind === 1) {
      // little trill
      const f = pick();
      for (let r = 0; r < 7; r++) mixWrap(out, chirp(f * (r % 2 ? 1 : 1.12), 0.035, 2), at + samples(0.055 * r), g * (1 - r * 0.08));
    } else {
      // two-note whistle "fee-bee"
      const f = pick();
      mixWrap(out, chirp(f, 0.22, 0.7), at, g * 0.7);
      mixWrap(out, chirp(f * Math.pow(2, -3 / 12), 0.26, 0.5), at + samples(0.3), g * 0.7);
    }
  }
  lpCyclic(out, 5500);
  // a faint "distance" echo, wrapped so it stays seamless
  const echo = out.slice();
  lpCyclic(echo, 2500);
  mixWrap(out, echo, samples(0.11), 0.25);
  return out;
}

export function renderAmbience(p: AmbienceParams, seed: number, levelDb: number): Float32Array {
  const rng = makeRng(seed);
  const x = p.kind === 'breeze' ? breeze(p, rng) : p.kind === 'water' ? water(p, rng) : birds(p, rng);
  return normalize(x, { levelDb, peakCap: 0.7 });
}
