/**
 * Every sound effect as sfxr-style parameters (SG-02, Appendix C.4). Edit numbers here to tweak a
 * sound; run `npm run sounds:preview` and open /art/preview/sounds.html to listen.
 *
 * House style: soft attacks (≥ 2 ms), filtered noise, pentatonic notes where pitched (SG-05),
 * nothing above ~6 kHz carries much energy, everything loudness-normalized (`level` trims in dB).
 */
import { SFX_IDS, type SfxId } from '../assets/spec.ts';
import { renderAmbience, type AmbienceParams } from './synth/ambience.ts';
import { hashSeed } from './synth/rng.ts';
import { renderSfxDef, type Layer, type SfxDef } from './synth/sfxr.ts';

export interface AmbienceDef { ambience: AmbienceParams; level: number }
export type SoundDef = SfxDef | AmbienceDef;

const CROAK = ['C3', 'E3', 'G3', 'A3'] as const;
const JOIN = ['C4', 'E4', 'G4', 'A4'] as const;

const croak = (note: string, short: boolean): SfxDef => ({
  level: short ? -2 : 0,
  // "kum" (short) or "kum-kum" (long), the Polish frog call.
  layers: [{ type: 'frog', note, dur: short ? 0.2 : 0.46, ribbit: !short }],
});

const join = (note: string, i: number): SfxDef => ({
  level: -2,
  layers: [
    { type: 'marimba', note, vel: 0.8 },
    { type: 'marimba', note: JOIN[(i + 2) % 4].replace('4', '5'), vel: 0.5, at: 0.11, gain: 0.45 },
    { type: 'chime', note: note.replace('4', '6'), dur: 1.4, at: 0.11, gain: 0.12 },
  ],
});

const marimbaSeq = (notes: string[], step: number, vel = 0.6, decay = 1): Layer[] =>
  notes.map((note, i) => ({ type: 'marimba', note, vel, at: i * step, gain: Math.pow(decay, i) }));

const splash = (size: number): Layer[] => [
  { type: 'noise', color: 'white', bp: { f: 2000, to: 600, q: 0.6 }, lp: { f: 4500 }, env: { a: 0.012, h: 0.02, d: 0.3 * size, r: 0.06 } },
  { type: 'noise', color: 'brown', lp: { f: 1200 }, env: { a: 0.01, d: 0.25 * size, r: 0.05 }, gain: 0.7 },
  { type: 'tone', wave: 'sine', freq: 300, to: 110, env: { a: 0.006, d: 0.1, r: 0.03 }, gain: 0.5 },
];

export const SFX_DEFS: Record<SfxId, SoundDef> = {
  // ---------------------------------------------------------------- frog movement
  'sfx-hop': {
    level: -5,
    layers: [
      { type: 'tone', wave: 'sine', freq: 400, to: 680, env: { a: 0.004, d: 0.07, r: 0.02 } },
      { type: 'tone', wave: 'triangle', freq: 400, to: 680, env: { a: 0.004, d: 0.05, r: 0.02 }, lp: { f: 2000 }, gain: 0.25 },
      { type: 'noise', color: 'brown', lp: { f: 700 }, env: { a: 0.002, d: 0.03, r: 0.01 }, gain: 0.35 },
    ],
  },
  'sfx-leap': {
    level: -2,
    layers: [
      { type: 'tone', wave: 'sine', freq: 330, to: 880, vib: { depth: 0.3, rate: 9 }, env: { a: 0.01, h: 0.04, d: 0.2, r: 0.05 } },
      { type: 'tone', wave: 'triangle', freq: 165, to: 440, env: { a: 0.01, h: 0.04, d: 0.18, r: 0.05 }, lp: { f: 1500 }, gain: 0.3 },
      { type: 'noise', color: 'pink', bp: { f: 900, to: 2400, q: 0.7 }, env: { a: 0.04, d: 0.2, r: 0.05 }, gain: 0.3 },
    ],
  },
  'sfx-land': {
    level: -5,
    layers: [
      { type: 'tone', wave: 'sine', freq: 190, to: 75, env: { a: 0.003, d: 0.09, r: 0.03 } },
      { type: 'noise', color: 'brown', lp: { f: 650 }, env: { a: 0.003, d: 0.05, r: 0.02 }, gain: 0.5 },
    ],
  },
  'sfx-splash-in': {
    level: -2,
    layers: [...splash(1), { type: 'bubbles', count: 5, span: 0.35, lo: 350, hi: 900, at: 0.06, gain: 0.35 }],
  },
  'sfx-splash-out': {
    level: -4,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 1400, to: 2600, q: 0.6 }, lp: { f: 4500 }, env: { a: 0.012, d: 0.2, r: 0.04 }, gain: 0.8 },
      { type: 'bubbles', count: 3, span: 0.15, lo: 500, hi: 1000, gain: 0.4 },
      { type: 'tone', wave: 'sine', freq: 250, to: 600, env: { a: 0.005, d: 0.1, r: 0.03 }, gain: 0.4 },
    ],
  },
  'sfx-swim': {
    level: -10,
    layers: [{ type: 'noise', color: 'pink', lp: { f: 800, to: 1500 }, am: { rate: 8, depth: 0.3 }, env: { a: 0.05, h: 0.02, d: 0.18, r: 0.05 } }],
  },
  'sfx-dive': {
    level: -4,
    layers: [
      { type: 'tone', wave: 'sine', freq: 600, to: 180, env: { a: 0.006, d: 0.25, r: 0.05 }, gain: 0.6 },
      { type: 'noise', color: 'white', bp: { f: 1200, to: 450, q: 0.7 }, lp: { f: 4000 }, env: { a: 0.008, d: 0.2, r: 0.04 }, gain: 0.5 },
      { type: 'bubbles', count: 6, span: 0.5, lo: 300, hi: 700, at: 0.1, gain: 0.3 },
    ],
  },
  'sfx-surface': {
    level: -4,
    layers: [
      { type: 'bubbles', count: 5, span: 0.25, lo: 400, hi: 900, gain: 0.5 },
      { type: 'tone', wave: 'sine', freq: 220, to: 520, at: 0.2, env: { a: 0.01, d: 0.12, r: 0.03 }, gain: 0.6 },
      { type: 'noise', color: 'white', bp: { f: 1800, q: 0.8 }, lp: { f: 4000 }, at: 0.22, env: { a: 0.006, d: 0.1, r: 0.03 }, gain: 0.3 },
    ],
  },

  // ---------------------------------------------------------------- frog actions
  'sfx-tongue': {
    level: -4,
    layers: [
      { type: 'tone', wave: 'sine', freq: 'E5', pitch: [[0, -5], [0.06, 7], [0.13, 7], [0.24, -7]], env: { a: 0.004, h: 0.15, d: 0.08, r: 0.03 } },
      { type: 'tone', wave: 'triangle', freq: 'E4', pitch: [[0, -5], [0.06, 7], [0.13, 7], [0.24, -7]], env: { a: 0.004, h: 0.15, d: 0.08, r: 0.03 }, lp: { f: 1800 }, gain: 0.2 },
      { type: 'noise', color: 'white', bp: { f: 2500, q: 1 }, lp: { f: 4000 }, env: { a: 0.002, d: 0.03, r: 0.01 }, gain: 0.12 },
    ],
  },
  'sfx-gulp': {
    level: -2,
    layers: [
      { type: 'tone', wave: 'sine', freq: 'C5', pitch: [[0, 0], [0.08, -10]], env: { a: 0.005, d: 0.08, r: 0.02 }, repeat: { count: 2, every: 0.075, decay: 0.7 }, gain: 0.7 },
      { type: 'tone', wave: 'triangle', freq: 'C4', pitch: [[0, 0], [0.08, -10]], env: { a: 0.005, d: 0.08, r: 0.02 }, lp: { f: 1500 }, repeat: { count: 2, every: 0.075, decay: 0.7 }, gain: 0.25 },
      ...marimbaSeq(['E5', 'G5', 'C6'], 0.075, 0.6).map((l) => ({ ...l, at: (l.at ?? 0) + 0.17, gain: 0.6 })),
      { type: 'chime', note: 'C7', dur: 1, at: 0.32, gain: 0.08 },
    ],
  },
  'sfx-croak-p1': croak(CROAK[0], false),
  'sfx-croak-p2': croak(CROAK[1], false),
  'sfx-croak-p3': croak(CROAK[2], false),
  'sfx-croak-p4': croak(CROAK[3], false),
  'sfx-croak-p1-short': croak(CROAK[0], true),
  'sfx-croak-p2-short': croak(CROAK[1], true),
  'sfx-croak-p3-short': croak(CROAK[2], true),
  'sfx-croak-p4-short': croak(CROAK[3], true),
  'sfx-chorus': {
    level: 1,
    layers: [
      ...CROAK.map((note, i): Layer => ({ type: 'frog', note, dur: 0.5, ribbit: true, at: i * 0.03, gain: 0.6 })),
      ...['C6', 'E6', 'G6', 'A6', 'C7'].map((note, i): Layer => ({ type: 'chime', note, dur: 1.6, at: 0.18 + i * 0.09, gain: 0.22 - i * 0.025 })),
    ],
  },
  'sfx-boing': {
    level: -3,
    layers: [
      { type: 'tone', wave: 'triangle', freq: 'G3', pitch: [[0, -5], [0.05, 5], [0.5, 0]], vib: { depth: 2.5, rate: 13, decay: 0.2 }, lp: { f: 2200 }, env: { a: 0.005, h: 0.05, d: 0.42, r: 0.05 } },
      { type: 'tone', wave: 'sine', freq: 'G4', pitch: [[0, -5], [0.05, 5], [0.5, 0]], vib: { depth: 2.5, rate: 13, decay: 0.2 }, env: { a: 0.005, h: 0.05, d: 0.35, r: 0.05 }, gain: 0.35 },
    ],
  },
  'sfx-high-five': {
    level: -1,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 2200, q: 0.9 }, lp: { f: 4500 }, env: { a: 0.002, d: 0.04, r: 0.01 }, gain: 0.45 },
      ...marimbaSeq(['G5', 'C6'], 0.07, 0.7).map((l) => ({ ...l, at: (l.at ?? 0) + 0.03 })),
      { type: 'chime', note: 'E6', dur: 1.2, at: 0.1, gain: 0.18 },
      { type: 'chime', note: 'G6', dur: 1.2, at: 0.17, gain: 0.14 },
    ],
  },
  'sfx-crouch': {
    level: -8,
    layers: [
      { type: 'tone', wave: 'sine', freq: 340, to: 200, env: { a: 0.006, d: 0.1, r: 0.03 }, gain: 0.6 },
      { type: 'noise', color: 'pink', lp: { f: 1300 }, env: { a: 0.01, d: 0.1, r: 0.03 }, gain: 0.6 },
    ],
  },

  // ---------------------------------------------------------------- frog: other
  'sfx-snore': {
    level: -9,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 800, to: 1300, q: 1.2 }, am: { rate: 32, depth: 0.5 }, env: { a: 0.35, h: 0.1, d: 0.1, r: 0.12 }, gain: 0.6 },
      { type: 'tone', wave: 'saw', freq: 82, lp: { f: 450 }, am: { rate: 30, depth: 0.5 }, env: { a: 0.3, h: 0.15, r: 0.15 }, gain: 0.25 },
      { type: 'tone', wave: 'sine', freq: 'C6', to: 'G5', at: 0.85, vib: { depth: 0.2, rate: 5 }, env: { a: 0.08, h: 0.2, d: 0.3, r: 0.1 }, gain: 0.25 },
    ],
  },
  'sfx-wake': {
    level: -3,
    layers: [
      { type: 'tone', wave: 'sine', freq: 350, to: 950, vib: { depth: 0.5, rate: 7 }, env: { a: 0.01, h: 0.1, d: 0.2, r: 0.05 }, gain: 0.6 },
      ...marimbaSeq(['G5', 'C6'], 0.08, 0.6).map((l) => ({ ...l, at: (l.at ?? 0) + 0.22 })),
    ],
  },
  'sfx-join-p1': join(JOIN[0], 0),
  'sfx-join-p2': join(JOIN[1], 1),
  'sfx-join-p3': join(JOIN[2], 2),
  'sfx-join-p4': join(JOIN[3], 3),
  'sfx-leave': {
    level: -5,
    layers: [
      ...marimbaSeq(['G4', 'C4'], 0.14, 0.5, 0.8),
      { type: 'tone', wave: 'sine', freq: 500, to: 250, at: 0.05, env: { a: 0.03, d: 0.3, r: 0.05 }, gain: 0.15 },
    ],
  },

  // ---------------------------------------------------------------- world
  'sfx-flower-open': {
    level: -6,
    layers: [
      { type: 'tone', wave: 'sine', freq: 400, to: 800, env: { a: 0.004, d: 0.05, r: 0.02 }, gain: 0.35 },
      ...['C6', 'D6', 'E6', 'G6', 'A6'].map((note, i): Layer => ({ type: 'chime', note, dur: 1.2, at: 0.03 + i * 0.05, gain: 0.3 - i * 0.03 })),
    ],
  },
  'sfx-mushroom': {
    level: -3,
    layers: [
      { type: 'tone', wave: 'sine', freq: 'G3', pitch: [[0, -4], [0.05, 7], [0.12, 2], [0.2, 5]], vib: { depth: 1.2, rate: 11, decay: 0.15 }, env: { a: 0.004, h: 0.08, d: 0.2, r: 0.04 } },
      { type: 'tone', wave: 'triangle', freq: 'G4', pitch: [[0, -4], [0.05, 7], [0.12, 2], [0.2, 5]], lp: { f: 2000 }, env: { a: 0.004, h: 0.08, d: 0.18, r: 0.04 }, gain: 0.3 },
    ],
  },
  'sfx-grass-rustle': {
    level: -12,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 3000, q: 0.8 }, lp: { f: 5000 }, am: { rate: 23, depth: 0.7 }, env: { a: 0.03, h: 0.05, d: 0.2, r: 0.05 } },
      { type: 'noise', color: 'pink', bp: { f: 1600, q: 0.8 }, am: { rate: 17, depth: 0.6 }, env: { a: 0.03, h: 0.05, d: 0.2, r: 0.05 }, gain: 0.5 },
    ],
  },
  'sfx-lily-pad': {
    level: -5,
    layers: [
      { type: 'tone', wave: 'sine', freq: 260, to: 420, env: { a: 0.005, d: 0.12, r: 0.03 }, gain: 0.7 },
      { type: 'tone', wave: 'sine', freq: 'C4', vib: { depth: 0.6, rate: 6 }, env: { a: 0.03, h: 0.1, d: 0.3, r: 0.06 }, gain: 0.25 },
      { type: 'noise', color: 'pink', lp: { f: 1200 }, env: { a: 0.01, d: 0.15, r: 0.03 }, gain: 0.3 },
    ],
  },
  'sfx-dandelion': {
    level: -8,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 1200, to: 3200, q: 0.7 }, lp: { f: 4500 }, env: { a: 0.08, h: 0.05, d: 0.3, r: 0.1 }, gain: 0.6 },
      { type: 'chime', note: 'G6', dur: 1, at: 0.1, gain: 0.12 },
      { type: 'chime', note: 'C7', dur: 1, at: 0.2, gain: 0.08 },
      { type: 'chime', note: 'E6', dur: 1, at: 0.32, gain: 0.08 },
    ],
  },
  'sfx-reeds': {
    level: -10,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 1500, q: 1.2 }, lp: { f: 4000 }, am: { rate: 17, depth: 0.6 }, env: { a: 0.04, h: 0.1, d: 0.3, r: 0.08 } },
      { type: 'woodblock', note: 'G5', at: 0.05, gain: 0.15 },
      { type: 'woodblock', note: 'E5', at: 0.16, gain: 0.12 },
    ],
  },
  'sfx-bush': {
    // A soft, slow leafy swish (the old one was harsh and buzzy).
    level: -15,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 800, q: 0.6 }, lp: { f: 2200 }, am: { rate: 6, depth: 0.45 }, env: { a: 0.08, h: 0.12, d: 0.35, r: 0.15 } },
      { type: 'noise', color: 'brown', lp: { f: 700 }, env: { a: 0.08, h: 0.1, d: 0.3, r: 0.15 }, gain: 0.4 },
    ],
  },
  'sfx-fish': {
    level: -6,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 1800, to: 900, q: 0.7 }, lp: { f: 4000 }, env: { a: 0.008, d: 0.18, r: 0.04 }, gain: 0.7 },
      { type: 'tone', wave: 'sine', freq: 300, to: 700, env: { a: 0.004, d: 0.06, r: 0.02 }, gain: 0.5 },
      { type: 'bubbles', count: 3, span: 0.2, lo: 500, hi: 900, at: 0.1, gain: 0.3 },
    ],
  },
  'sfx-snail': {
    level: -7,
    layers: [
      { type: 'tone', wave: 'sine', freq: 700, to: 250, env: { a: 0.006, h: 0.05, d: 0.15, r: 0.03 }, gain: 0.6 },
      { type: 'tone', wave: 'triangle', freq: 700, to: 250, lp: { f: 1800 }, env: { a: 0.006, h: 0.05, d: 0.15, r: 0.03 }, gain: 0.2 },
      { type: 'noise', color: 'pink', lp: { f: 800 }, env: { a: 0.005, d: 0.06, r: 0.02 }, gain: 0.2 },
    ],
  },
  'sfx-hedgehog': {
    level: -7,
    layers: [
      { type: 'noise', color: 'pink', bp: { f: 2200, q: 2 }, lp: { f: 4000 }, env: { a: 0.006, d: 0.04, r: 0.015 }, repeat: { count: 3, every: 0.09, decay: 0.85 } },
      { type: 'tone', wave: 'sine', freq: 500, to: 300, at: 0.32, env: { a: 0.01, d: 0.15, r: 0.04 }, gain: 0.4 },
    ],
  },
  'sfx-dragonfly': {
    level: -12,
    layers: [
      { type: 'noise', color: 'white', bp: { f: 900, to: 1400, q: 1.5 }, am: { rate: 45, depth: 0.8 }, env: { a: 0.15, h: 0.3, d: 0.2, r: 0.15 }, gain: 0.7 },
      { type: 'tone', wave: 'triangle', freq: 160, lp: { f: 900 }, am: { rate: 45, depth: 0.8 }, env: { a: 0.15, h: 0.3, d: 0.2, r: 0.15 }, gain: 0.15 },
    ],
  },

  // ---------------------------------------------------------------- stork (SK-07: funny, never scary)
  'sfx-stork-shadow': {
    level: -6,
    layers: [
      { type: 'noise', color: 'pink', lp: { f: 500, to: 1300 }, am: { rate: 2.6, depth: 0.6 }, env: { a: 0.5, h: 0.3, d: 0.5, r: 0.3 } },
      { type: 'noise', color: 'brown', lp: { f: 300 }, env: { a: 0.5, h: 0.3, d: 0.5, r: 0.3 }, gain: 0.6 },
    ],
  },
  'sfx-stork-clack': {
    level: -3,
    layers: [
      { type: 'woodblock', note: 'G5', at: 0 },
      { type: 'woodblock', note: 'E5', at: 0.09 },
      { type: 'woodblock', note: 'G5', at: 0.27 },
      { type: 'woodblock', note: 'E5', at: 0.36 },
      { type: 'bassoon', note: 'G2', dur: 0.12, at: 0.55, gain: 0.5 },
      { type: 'bassoon', note: 'C3', dur: 0.2, at: 0.72, gain: 0.5 },
    ],
  },
  'sfx-stork-step': {
    level: -14,
    layers: [
      { type: 'woodblock', note: 'C5', vel: 0.6, gain: 0.5 },
      { type: 'noise', color: 'brown', lp: { f: 400 }, env: { a: 0.003, d: 0.05, r: 0.02 }, gain: 0.5 },
    ],
  },
  'sfx-stork-pick': {
    level: -4,
    layers: [
      { type: 'tone', wave: 'sine', freq: 300, to: 600, env: { a: 0.003, d: 0.04, r: 0.02 }, gain: 0.3 },
      { type: 'tone', wave: 'sine', freq: 'C5', pitch: [[0, 0], [0.25, 9], [0.5, 12], [0.75, 7]], vib: { depth: 0.4, rate: 7, delay: 0.1 }, at: 0.05, env: { a: 0.02, h: 0.5, d: 0.2, r: 0.1 }, gain: 0.6 },
      { type: 'tone', wave: 'triangle', freq: 'C4', pitch: [[0, 0], [0.25, 9], [0.5, 12], [0.75, 7]], vib: { depth: 0.4, rate: 7, delay: 0.1 }, at: 0.05, lp: { f: 2000 }, env: { a: 0.02, h: 0.5, d: 0.2, r: 0.1 }, gain: 0.2 },
    ],
  },
  'sfx-stork-drop': {
    level: -3,
    layers: [...splash(1.5), { type: 'bubbles', count: 8, span: 0.6, lo: 300, hi: 800, at: 0.1, gain: 0.35 }],
  },
  'sfx-stork-startled': {
    level: -4,
    layers: [
      { type: 'tone', wave: 'saw', freq: 'G3', pitch: [[0, -3], [0.08, 5], [0.2, 7]], lp: { f: 1500 }, env: { a: 0.015, h: 0.1, d: 0.15, r: 0.05 }, gain: 0.45 },
      { type: 'tone', wave: 'sine', freq: 'G4', pitch: [[0, -3], [0.08, 5], [0.2, 7]], env: { a: 0.015, h: 0.1, d: 0.15, r: 0.05 }, gain: 0.2 },
      ...['G5', 'E5', 'G5', 'E5'].map((note, i): Layer => ({ type: 'woodblock', note, at: 0.25 + i * 0.06, gain: 0.5 })),
    ],
  },
  'sfx-stork-fly': {
    level: -7,
    layers: [{ type: 'noise', color: 'pink', lp: { f: 700, to: 1100 }, am: { rate: 3.2, depth: 0.75 }, env: { a: 0.1, h: 0.8, d: 0.5, r: 0.2 } }],
  },

  // ---------------------------------------------------------------- nature beds (seamless loops)
  'amb-breeze': { level: -14, ambience: { kind: 'breeze', loop: 12, lo: 300, hi: 1100, gusts: 2 } },
  'amb-water': { level: -14, ambience: { kind: 'water', loop: 10, laps: 3, bubbles: 7 } },
  'amb-birds': { level: -13, ambience: { kind: 'birds', loop: 16, calls: 7, notes: ['A6', 'C7', 'D7', 'E7', 'G6'] } },

  // ---------------------------------------------------------------- UI
  'ui-move': { level: -12, layers: [{ type: 'marimba', note: 'E5', vel: 0.4 }] },
  'ui-confirm': { level: -7, layers: [...marimbaSeq(['C5', 'G5'], 0.08, 0.6), { type: 'chime', note: 'G6', dur: 1, at: 0.08, gain: 0.08 }] },
  'ui-back': { level: -9, layers: marimbaSeq(['G5', 'C5'], 0.08, 0.5, 0.8) },
  'ui-pause': { level: -8, layers: marimbaSeq(['G5', 'E5', 'C5'], 0.09, 0.5, 0.9) },
  'ui-resume': { level: -8, layers: marimbaSeq(['C5', 'E5', 'G5'], 0.09, 0.5, 0.9) },
  'ui-full': { level: -10, layers: [{ type: 'woodblock', note: 'A4', vel: 1.5 }, { type: 'woodblock', note: 'A4', vel: 1.5, at: 0.13, gain: 0.8 }] },
  'ui-sound-on': { level: -4, layers: [...marimbaSeq(['C5', 'E5', 'G5', 'C6'], 0.08, 0.6), { type: 'chime', note: 'C7', dur: 1.2, at: 0.24, gain: 0.12 }] },
};

export const isLoop = (id: SfxId): boolean => id.startsWith('amb-');

/** Renders one effect (deterministic: the seed comes from the id). */
export function renderSfx(id: SfxId): Float32Array {
  const def = SFX_DEFS[id];
  const seed = hashSeed(id);
  return 'ambience' in def ? renderAmbience(def.ambience, seed, def.level) : renderSfxDef(def, seed);
}

/** Compile-time guarantee that every id has a definition, plus a runtime check for tests. */
export const missingSfx = (): string[] => SFX_IDS.filter((id) => !SFX_DEFS[id]);
