/**
 * mus-chorus — celebration stinger (~3 s): a quick rising marimba arpeggio on the C6 chord the
 * frogs sing (C E G A), landing on a strummed ukulele C6 chord with chimes.
 */
import { humanize, note, score } from './dsl.ts';
import type { Track } from './types.ts';

export function chorus(): Track {
  const s = score(120);
  ['C5', 'E5', 'G5', 'A5', 'C6', 'E6', 'G6'].forEach((n, i) => note(s, 'marimba', i * 0.25, n, 0.25, 0.55 + i * 0.05));
  const land = 2;
  ['C6', 'E6', 'G6', 'A6'].forEach((n, i) => note(s, 'chime', land + i * 0.06, n, 2, 0.6 - i * 0.06));
  ['G4', 'C4', 'E4', 'A4'].forEach((n, i) => note(s, 'pluck', land + i * 0.03, n, 3, 0.75));
  note(s, 'marimba', land, 'C6', 1, 0.8);
  note(s, 'bass', land, 'C3', 2, 0.7);
  humanize(s.events, 'mus-chorus', 0.003, 0.04, s.bpm);
  return {
    id: 'mus-chorus', bpm: s.bpm, beats: 6, loop: false, events: s.events, level: 0.7,
    mix: {
      marimba: { gain: 0.55, pan: 0.15 },
      chime: { gain: 0.3, pan: 0 },
      pluck: { gain: 0.45, pan: -0.2 },
      bass: { gain: 0.5, pan: 0 },
    },
  };
}
