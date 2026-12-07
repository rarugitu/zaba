import type { MusicId } from '../../assets/spec.ts';

/** Instruments the sequencer can play (Appendix C.1). */
export type Inst = 'pluck' | 'pizz' | 'bass' | 'marimba' | 'flute' | 'shaker' | 'woodblock' | 'kick' | 'bassoon' | 'chime';

export const INSTS: Inst[] = ['pluck', 'pizz', 'bass', 'marimba', 'flute', 'shaker', 'woodblock', 'kick', 'bassoon', 'chime'];

/** Instruments whose rendered sample depends on note length (sustained). */
export const SUSTAINED: ReadonlySet<Inst> = new Set<Inst>(['flute', 'bassoon']);

/** One note in a score. Times are in beats. */
export interface NoteEvent {
  t: number;
  inst: Inst;
  /** MIDI note; for the shaker it picks a variant (0..3, ≥2 = accent). */
  midi: number;
  dur: number;
  vel: number;
  /** Damp the note after `dur` (a muted string), instead of letting it ring out. */
  damp?: boolean;
}

export interface InstMix { gain: number; pan: number }

export interface Track {
  id: MusicId;
  bpm: number;
  /** Loop length (or total length for a one-shot) in beats. */
  beats: number;
  loop: boolean;
  events: NoteEvent[];
  mix: Partial<Record<Inst, InstMix>>;
  /** Overall track gain. */
  level: number;
}

/** A note ready to schedule: seconds from the loop start, a sample key, gain and pan. */
export interface CompiledNote {
  time: number;
  key: string;
  gain: number;
  pan: number;
  /** Seconds after `time` at which to damp (fade out over DAMP_SEC). */
  stop?: number;
}

export interface CompiledTrack {
  id: MusicId;
  loop: boolean;
  /** Loop length (s); for a one-shot, its nominal length. */
  length: number;
  notes: CompiledNote[];
}

export const DAMP_SEC = 0.08;
