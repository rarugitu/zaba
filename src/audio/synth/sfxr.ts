/**
 * sfxr-style parametric sound renderer (SG-02). A sound is a list of layers; each layer is a
 * small parameter set (waveform, envelope, pitch slide/curve, vibrato, arpeggio, filters,
 * tremolo) or one of the synthesized instruments. Layers are mixed, cleaned and normalized.
 */
import { SR, TAU, fadeEdges, mixInto, multiply, noteFreq, normalize, samples, trimTail } from './core.ts';
import { adsr, curve, envLength, type Env } from './env.ts';
import { dcBlock, svf } from './filters.ts';
import { bassoon, bubble, chime, flute, frogVoice, kick, marimba, pluck, woodblock } from './instruments.ts';
import { noise, osc, type NoiseColor, type Wave } from './osc.ts';
import { makeRng, type Rng } from './rng.ts';

/** Frequency in Hz or a note name such as 'C5'. */
export type Pitch = number | string;

export interface Sweep {
  f: number;
  /** End cutoff (exponential sweep over the layer's length). */
  to?: number;
  q?: number;
}

interface LayerBase {
  /** Start time (s). */
  at?: number;
  gain?: number;
  /** Repeat the layer: count copies, `every` seconds apart, gain × `decay` and pitch + `semis` each time. */
  repeat?: { count: number; every: number; decay?: number; semis?: number };
}

interface Shaping {
  lp?: Sweep;
  hp?: Sweep;
  bp?: Sweep;
  /** Tremolo / flutter: gain × (1 − depth·(0.5+0.5·sin)). */
  am?: { rate: number; depth: number };
}

export interface ToneLayer extends LayerBase, Shaping {
  type: 'tone';
  wave: Wave;
  freq: Pitch;
  /** Slide (exponential) to this frequency over the layer. */
  to?: Pitch;
  /** Explicit pitch curve: [time s, semitones relative to freq]. Overrides `to`. */
  pitch?: [number, number][];
  /** Vibrato depth in semitones; `decay` (s) makes it die away (a boing). */
  vib?: { depth: number; rate: number; delay?: number; decay?: number };
  /** sfxr arpeggio: jump by `semis` at time `at`. */
  arp?: { at: number; semis: number }[];
  duty?: number;
  env: Env;
}

export interface NoiseLayer extends LayerBase, Shaping {
  type: 'noise';
  color: NoiseColor;
  env: Env;
}

export type InstName = 'marimba' | 'pluck' | 'chime' | 'woodblock' | 'kick' | 'flute' | 'bassoon' | 'frog' | 'bubble';

export interface InstLayer extends LayerBase {
  type: InstName;
  note: Pitch;
  dur?: number;
  vel?: number;
  ribbit?: boolean;
}

export interface BubblesLayer extends LayerBase {
  type: 'bubbles';
  count: number;
  /** Spread of the bubbles in time (s). */
  span: number;
  lo: number;
  hi: number;
}

export type Layer = ToneLayer | NoiseLayer | InstLayer | BubblesLayer;

export interface SfxDef {
  layers: Layer[];
  /** Loudness trim in dB relative to the house level (SG-09). */
  level?: number;
  seed?: number;
}

export const hz = (p: Pitch): number => (typeof p === 'number' ? p : noteFreq(p));

function shape(x: Float32Array, s: Shaping, n: number): Float32Array {
  const sweep = (sw: Sweep): number | Float32Array =>
    sw.to === undefined ? sw.f : curve(n, [[0, sw.f], [n / SR, sw.to]], true);
  if (s.hp) x = svf(x, 'hp', sweep(s.hp), s.hp.q ?? 0.707);
  if (s.bp) x = svf(x, 'bp', sweep(s.bp), s.bp.q ?? 1);
  if (s.lp) x = svf(x, 'lp', sweep(s.lp), s.lp.q ?? 0.707);
  if (s.am) {
    const { rate, depth } = s.am;
    for (let i = 0; i < n; i++) x[i] *= 1 - depth * (0.5 + 0.5 * Math.sin(TAU * rate * (i / SR) - Math.PI / 2));
  }
  return x;
}

function renderTone(l: ToneLayer, semis: number): Float32Array {
  const n = samples(envLength(l.env));
  const f0 = hz(l.freq) * Math.pow(2, semis / 12);
  const f = new Float32Array(n);
  const dur = n / SR;
  const pc = l.pitch ? curve(n, l.pitch) : null;
  const f1 = l.to !== undefined ? hz(l.to) * Math.pow(2, semis / 12) : f0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let st = pc ? pc[i] : 12 * Math.log2(f1 / f0) * (t / dur);
    if (l.vib) {
      const on = l.vib.delay ? Math.min(1, Math.max(0, (t - l.vib.delay) / 0.1)) : 1;
      const dec = l.vib.decay ? Math.exp(-t / l.vib.decay) : 1;
      st += l.vib.depth * on * dec * Math.sin(TAU * l.vib.rate * t);
    }
    if (l.arp) for (const a of l.arp) if (t >= a.at) st += a.semis;
    f[i] = f0 * Math.pow(2, st / 12);
  }
  let x = osc(l.wave, f, n, { duty: l.duty });
  x = shape(x, l, n);
  return multiply(x, adsr(l.env, SR, n));
}

function renderNoise(l: NoiseLayer, rng: Rng): Float32Array {
  const n = samples(envLength(l.env));
  let x = noise(l.color, n, rng);
  x = shape(x, l, n);
  return multiply(x, adsr(l.env, SR, n));
}

function renderInst(l: InstLayer, semis: number, rng: Rng): Float32Array {
  const f = hz(l.note) * Math.pow(2, semis / 12);
  const seed = Math.floor(rng() * 1e9);
  switch (l.type) {
    case 'marimba': return marimba(f, { vel: l.vel ?? 0.7, seed });
    case 'pluck': return pluck(f, { bright: l.vel ?? 0.5, seed, len: l.dur });
    case 'chime': return chime(f, { len: l.dur ?? 1.8 });
    case 'woodblock': return woodblock(f, { seed, decay: l.vel });
    case 'kick': return kick({ tone: f });
    case 'flute': return flute(f, l.dur ?? 0.4, { seed });
    case 'bassoon': return bassoon(f, l.dur ?? 0.2);
    case 'frog': return frogVoice(f, l.dur ?? 0.38, { ribbit: l.ribbit, seed });
    case 'bubble': return bubble(f, l.dur ?? 0.06);
  }
}

function renderBubbles(l: BubblesLayer, rng: Rng): Float32Array {
  const out = new Float32Array(samples(l.span + 0.15));
  for (let i = 0; i < l.count; i++) {
    const t = (l.span * (i + rng() * 0.8)) / l.count;
    const f = l.lo * Math.pow(l.hi / l.lo, rng());
    const b = bubble(f, 0.03 + rng() * 0.05);
    mixInto(out, b, samples(t), 0.5 + 0.5 * rng());
  }
  return out;
}

/** Renders one layer (all its repeats) relative to its own start. */
function renderLayer(l: Layer, rng: Rng): Float32Array {
  const rep = l.repeat ?? { count: 1, every: 0 };
  const parts: { buf: Float32Array; off: number; g: number }[] = [];
  let g = 1;
  for (let k = 0; k < rep.count; k++) {
    const semis = (rep.semis ?? 0) * k;
    let buf: Float32Array;
    if (l.type === 'tone') buf = renderTone(l, semis);
    else if (l.type === 'noise') buf = renderNoise(l, rng);
    else if (l.type === 'bubbles') buf = renderBubbles(l, rng);
    else buf = renderInst(l, semis, rng);
    parts.push({ buf, off: samples(rep.every * k), g });
    g *= rep.decay ?? 1;
  }
  const len = Math.max(...parts.map((p) => p.off + p.buf.length));
  const out = new Float32Array(len);
  for (const p of parts) mixInto(out, p.buf, p.off, p.g);
  return out;
}

/** Renders a whole effect: mix, DC-block, de-click, loudness-normalize, trim. */
export function renderSfxDef(def: SfxDef, seed: number): Float32Array {
  const rng = makeRng(def.seed ?? seed);
  const rendered = def.layers.map((l) => ({ buf: renderLayer(l, rng), off: samples(l.at ?? 0), g: l.gain ?? 1 }));
  const len = Math.max(...rendered.map((r) => r.off + r.buf.length)) + samples(0.01);
  let out: Float32Array = new Float32Array(len);
  for (const r of rendered) mixInto(out, r.buf, r.off, r.g);
  dcBlock(out);
  out = trimTail(out, 2e-4);
  fadeEdges(out, 0.001, 0.008);
  return normalize(out, { levelDb: def.level ?? 0 });
}
