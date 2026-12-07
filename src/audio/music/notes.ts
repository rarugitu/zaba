/** Pre-rendered note samples for the sequencer, keyed by instrument + pitch (+ length for sustained instruments). */
import { midiToFreq, peak, scale } from '../synth/core.ts';
import { bassPluck, bassoon, chime, flute, kick, marimba, pluck, shaker, woodblock } from '../synth/instruments.ts';
import { SUSTAINED, type Inst } from './types.ts';

/** Sustained notes are rendered in 50 ms length steps so similar lengths share a sample. */
const DUR_STEP = 0.05;

export function noteKey(inst: Inst, midi: number, durSec: number): string {
  if (!SUSTAINED.has(inst)) return `${inst}:${midi}`;
  const q = Math.max(1, Math.round(durSec / DUR_STEP));
  return `${inst}:${midi}:${q}`;
}

/** Renders the sample for a key (peak-normalized to 1; mix gains are applied at play time). */
export function renderNote(key: string): Float32Array {
  const [inst, m, q] = key.split(':') as [Inst, string, string | undefined];
  const midi = Number(m);
  const f = midiToFreq(midi);
  const dur = Number(q ?? 0) * DUR_STEP;
  let x: Float32Array;
  switch (inst) {
    case 'pluck': x = pluck(f, { bright: 0.45, len: 1.6, seed: midi }); break;
    case 'pizz': x = pluck(f, { bright: 0.55, t60: 0.35, len: 0.4, seed: midi + 500 }); break;
    case 'bass': x = bassPluck(f, { len: 1.3, seed: midi }); break;
    case 'marimba': x = marimba(f, { vel: 0.7, seed: midi }); break;
    case 'flute': x = flute(f, dur, { seed: midi * 31 + Number(q) }); break;
    case 'shaker': x = shaker({ accent: midi >= 2, seed: 100 + midi }); break;
    case 'woodblock': x = woodblock(f, { seed: midi }); break;
    case 'kick': x = kick(); break;
    case 'bassoon': x = bassoon(f, dur); break;
    case 'chime': x = chime(f, { len: 2.2 }); break;
    default: throw new Error(`Unknown note key ${key}`);
  }
  const p = peak(x);
  return p > 0 ? scale(x, 1 / p) : x;
}
