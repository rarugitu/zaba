/**
 * A tiny composition DSL so the music reads like a lead sheet (SG-03).
 *
 *   mel(score, 'flute', 16, 'E5:1 G5:1 A5:1.5 G5:.5 | E5:2 C5:1 D5:1')
 *
 * Tokens are NOTE:BEATS ('_' is a rest). A trailing '>' accents a note, '~' softens it.
 * '|' marks bar lines; every bar is checked to add up to the meter, so typos fail loudly.
 */
import { noteToMidi } from '../synth/core.ts';
import { makeRng, hashSeed } from '../synth/rng.ts';
import type { Inst, NoteEvent } from './types.ts';

export interface Score {
  bpm: number;
  meter: number;
  events: NoteEvent[];
}

export const score = (bpm: number, meter = 4): Score => ({ bpm, meter, events: [] });

export interface MelOpts {
  vel?: number;
  /** Fraction of the written length actually played (staccato < 1). */
  legato?: number;
  /** Transpose in octaves. */
  octave?: number;
  damp?: boolean;
}

/** Adds a melody line; returns the beat where it ends. */
export function mel(s: Score, inst: Inst, at: number, line: string, o: MelOpts = {}): number {
  let t = at;
  const bars = line.split('|');
  for (const bar of bars) {
    const start = t;
    for (const tok of bar.trim().split(/\s+/).filter(Boolean)) {
      const m = /^([A-G][#b]?-?\d|_):(\d*\.?\d+)([>~]?)$/.exec(tok);
      if (!m) throw new Error(`Bad token "${tok}" in "${line}"`);
      const beats = Number(m[2]);
      if (m[1] !== '_') {
        const accent = m[3] === '>' ? 1.2 : m[3] === '~' ? 0.7 : 1;
        s.events.push({
          t, inst, midi: noteToMidi(m[1]) + 12 * (o.octave ?? 0), dur: beats * (o.legato ?? 1),
          vel: (o.vel ?? 0.8) * accent, damp: o.damp,
        });
      }
      t += beats;
    }
    if (bars.length > 1 && Math.abs(t - start - s.meter) > 1e-6) {
      throw new Error(`Bar "${bar.trim()}" has ${t - start} beats, expected ${s.meter}`);
    }
  }
  return t;
}

export function note(s: Score, inst: Inst, t: number, name: string, dur: number, vel: number, damp?: boolean): void {
  s.events.push({ t, inst, midi: noteToMidi(name), dur, vel, damp });
}

// ---------------------------------------------------------------- harmony

interface Chord { uke: string[]; root: string; fifth: string; arp: string[] }

/** Ukulele voicings (re-entrant G-C-E-A, strummed in that order), bass notes and pentatonic arpeggio tones. */
export const CHORDS: Record<string, Chord> = {
  C: { uke: ['G4', 'C4', 'E4', 'C5'], root: 'C3', fifth: 'G2', arp: ['C5', 'E5', 'G5'] },
  C6: { uke: ['G4', 'C4', 'E4', 'A4'], root: 'C3', fifth: 'G2', arp: ['C5', 'E5', 'A5'] },
  Am: { uke: ['A4', 'C4', 'E4', 'A4'], root: 'A2', fifth: 'E2', arp: ['A4', 'C5', 'E5'] },
  F: { uke: ['A4', 'C4', 'F4', 'A4'], root: 'F2', fifth: 'C3', arp: ['A4', 'C5', 'E5'] },
  G: { uke: ['G4', 'D4', 'G4', 'B4'], root: 'G2', fifth: 'D3', arp: ['G4', 'D5', 'G5'] },
  Em: { uke: ['G4', 'E4', 'G4', 'B4'], root: 'E2', fifth: 'B2', arp: ['G4', 'E5', 'G5'] },
  Dm: { uke: ['A4', 'D4', 'F4', 'A4'], root: 'D3', fifth: 'A2', arp: ['A4', 'D5', 'A5'] },
};

export type Prog = [string, number][];

/** 'C:4 Am:4 F:2 G:2' → [['C',4],['Am',4],['F',2],['G',2]] */
export function prog(text: string): Prog {
  return text.trim().split(/\s+/).map((tok) => {
    const [name, beats] = tok.split(':');
    if (!CHORDS[name]) throw new Error(`Unknown chord ${name}`);
    return [name, Number(beats)];
  });
}

/** A strum pattern: [beat offset within the bar, 'D' | 'U', velocity]. */
export type StrumPattern = [number, 'D' | 'U', number][];

export const STRUM_CALM: StrumPattern = [[0, 'D', 1], [1.5, 'U', 0.5], [2, 'D', 0.75], [3, 'D', 0.6], [3.5, 'U', 0.45]];
export const STRUM_SPARSE: StrumPattern = [[0, 'D', 1], [2, 'D', 0.7]];
export const STRUM_ISLAND: StrumPattern = [[0, 'D', 1], [1, 'D', 0.7], [1.5, 'U', 0.5], [2.5, 'U', 0.55], [3, 'D', 0.75], [3.5, 'U', 0.5]];

/** Strums ukulele chords over a progression. Each strum is damped when the next one starts. */
export function strum(s: Score, at: number, p: Prog, pattern: StrumPattern, vel = 0.7, inst: Inst = 'pluck'): number {
  const hits: { t: number; chord: string; dir: 'D' | 'U'; v: number }[] = [];
  let t = at;
  for (const [chord, beats] of p) {
    for (const [off, dir, v] of pattern) if (off < beats - 1e-6) hits.push({ t: t + off, chord, dir, v });
    t += beats;
  }
  const spread = (0.014 * s.bpm) / 60; // ~14 ms between strings, in beats
  hits.forEach((h, i) => {
    const next = i + 1 < hits.length ? hits[i + 1].t : t;
    const strings = CHORDS[h.chord].uke.map(noteToMidi);
    const order = h.dir === 'D' ? strings : strings.slice(1).reverse();
    order.forEach((midi, k) => {
      s.events.push({
        t: h.t + k * spread, inst, midi, dur: Math.max(0.25, next - h.t - k * spread + 0.05),
        vel: vel * h.v * (h.dir === 'D' ? 1 - k * 0.06 : 0.85 - k * 0.08), damp: true,
      });
    });
  });
  return t;
}

/** Off-beat "skank" chord stabs (short, bright pizzicato plucks). */
export function skank(s: Score, at: number, p: Prog, vel = 0.5): number {
  let t = at;
  const spread = (0.008 * s.bpm) / 60;
  for (const [chord, beats] of p) {
    for (let b = 0.5; b < beats; b += 1) {
      CHORDS[chord].uke.slice(1).forEach((n, k) => {
        s.events.push({ t: t + b + k * spread, inst: 'pizz', midi: noteToMidi(n), dur: 0.3, vel: vel * (1 - k * 0.1) });
      });
    }
    t += beats;
  }
  return t;
}

/** Finger-picked arpeggio on the ukulele voicing (8th notes). */
export function fingerpick(s: Score, at: number, p: Prog, vel = 0.55): number {
  let t = at;
  const order = [1, 3, 2, 0, 3, 2, 1, 2];
  for (const [chord, beats] of p) {
    const strings = CHORDS[chord].uke.map(noteToMidi);
    for (let k = 0; k * 0.5 < beats; k++) {
      s.events.push({ t: t + k * 0.5, inst: 'pluck', midi: strings[order[k % 8]], dur: 1.5, vel: vel * (k % 2 ? 0.75 : 1), damp: true });
    }
    t += beats;
  }
  return t;
}

/** Marimba (or other) arpeggio on pentatonic chord tones, 8th notes. */
export function arp(s: Score, at: number, p: Prog, vel = 0.35, inst: Inst = 'marimba', shape = [0, 1, 2, 1]): number {
  let t = at;
  for (const [chord, beats] of p) {
    const tones = CHORDS[chord].arp.map(noteToMidi);
    for (let k = 0; k * 0.5 < beats; k++) {
      s.events.push({ t: t + k * 0.5, inst, midi: tones[shape[k % shape.length]], dur: 0.5, vel: vel * (k % 2 ? 0.8 : 1) });
    }
    t += beats;
  }
  return t;
}

export type BassStyle = 'roots' | 'bounce' | 'whole';

export function bass(s: Score, at: number, p: Prog, style: BassStyle = 'roots', vel = 0.7): number {
  let t = at;
  for (const [chord, beats] of p) {
    const c = CHORDS[chord];
    const add = (off: number, n: string, d: number, v = 1) => {
      if (off < beats - 1e-6) s.events.push({ t: t + off, inst: 'bass', midi: noteToMidi(n), dur: d, vel: vel * v, damp: true });
    };
    if (style === 'whole') add(0, c.root, beats, 1);
    else if (style === 'roots') {
      add(0, c.root, Math.min(beats, 2), 1);
      add(2, c.fifth, 2, 0.8);
    } else {
      add(0, c.root, 0.9, 1);
      add(1.5, c.root, 0.4, 0.6);
      add(2, c.fifth, 0.9, 0.85);
      add(3.5, c.fifth, 0.4, 0.55);
    }
    t += beats;
  }
  return t;
}

/** Shaker 8ths (with an optional 16th pickup before beats 2 and 4). */
export function shake(s: Score, at: number, bars: number, vel = 0.6, sixteenths = false): number {
  let k = 0;
  for (let b = 0; b < bars * s.meter; b += 0.5, k++) {
    const off = b % 1 !== 0;
    s.events.push({ t: at + b, inst: 'shaker', midi: (off ? 2 : 0) + (Math.floor(k / 2) % 2), dur: 0.5, vel: vel * (off ? 1 : 0.6) });
    if (sixteenths && b % 2 === 1.5) s.events.push({ t: at + b + 0.25, inst: 'shaker', midi: (k + 1) % 2, dur: 0.25, vel: vel * 0.4 });
  }
  return at + bars * s.meter;
}

/** Very quiet kick on the given beats of every bar. */
export function kicks(s: Score, at: number, bars: number, beats = [0, 2], vel = 0.6): number {
  for (let b = 0; b < bars; b++) for (const off of beats) s.events.push({ t: at + b * s.meter + off, inst: 'kick', midi: 36, dur: 1, vel });
  return at + bars * s.meter;
}

/** Deterministic humanization: tiny timing and velocity variations. */
export function humanize(events: NoteEvent[], seedText: string, timing = 0.006, velocity = 0.07, bpm = 100): void {
  const rng = makeRng(hashSeed(seedText));
  const tb = (timing * bpm) / 60;
  for (const e of events) {
    e.t = Math.max(0, e.t + (rng() * 2 - 1) * tb);
    e.vel *= 1 + (rng() * 2 - 1) * velocity;
  }
}
