/** Music tracks (Appendix C.2), compiled into sample-accurate note lists for the sequencer. */
import { MUSIC_IDS, type MusicId } from '../../assets/spec.ts';
import { chorus } from './chorus.ts';
import { flyFeast } from './flyFeast.ts';
import { meadow } from './meadow.ts';
import { meadowB } from './meadowB.ts';
import { noteKey } from './notes.ts';
import { stork } from './stork.ts';
import type { CompiledTrack, Track } from './types.ts';

export const TRACKS: Record<MusicId, () => Track> = {
  'mus-meadow': meadow,
  'mus-meadow-b': meadowB,
  'mus-stork': stork,
  'mus-chorus': chorus,
  'mus-fly-feast': flyFeast,
};

export function compileTrack(track: Track): CompiledTrack {
  const spb = 60 / track.bpm;
  const length = track.beats * spb;
  const notes = track.events.map((e) => {
    const mix = track.mix[e.inst] ?? { gain: 0.5, pan: 0 };
    let time = e.t * spb;
    if (track.loop) time = ((time % length) + length) % length;
    const durSec = e.dur * spb;
    return {
      time,
      key: noteKey(e.inst, e.midi, durSec),
      gain: e.vel * mix.gain * track.level,
      pan: mix.pan,
      stop: e.damp ? durSec : undefined,
    };
  });
  notes.sort((a, b) => a.time - b.time);
  return { id: track.id, loop: track.loop, length, notes };
}

const compiled = new Map<MusicId, CompiledTrack>();

export function getCompiled(id: MusicId): CompiledTrack {
  let c = compiled.get(id);
  if (!c) {
    c = compileTrack(TRACKS[id]());
    compiled.set(id, c);
  }
  return c;
}

/** Every note sample the given tracks need (deduplicated, stable order). */
export function noteKeysFor(ids: readonly MusicId[] = MUSIC_IDS): string[] {
  const keys = new Set<string>();
  for (const id of ids) for (const n of getCompiled(id).notes) keys.add(n.key);
  return [...keys].sort();
}
