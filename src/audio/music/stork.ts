/**
 * mus-stork — while the stork visits (SK-07, AU-04). C major, 104 BPM, 12 bars (~0:28 loop).
 * Goofy tiptoe: staccato "bassoon" walking in eighths, woodblock tick-tock clacks, pizzicato
 * ukulele sneaking on top. Never scary: major key, bouncy, light.
 *
 *   bars 0–3   A    bassoon tiptoe alone with clacks
 *   bars 4–7   A'   pizzicato tune joins; beak-clack fill at the end
 *   bars 8–11  B    bassoon gets a silly melody, pizzicato answers; tiptoes back to the top
 */
import { humanize, mel, note, score } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
const BSN_A =
  'C3:.5 _:.5 E3:.5 _:.5 G3:.5 _:.5 E3:.5 _:.5 | C3:.5 _:.5 E3:.5 _:.5 G3:.5 A3:.5 G3:.5 _:.5 |' +
  'F2:.5 _:.5 A2:.5 _:.5 C3:.5 _:.5 A2:.5 _:.5 | G2:.5 _:.5 B2:.5 _:.5 D3:.5 _:.5 G2:1';
const BSN_A2 =
  'C3:.5 _:.5 E3:.5 _:.5 G3:.5 _:.5 E3:.5 _:.5 | C3:.5 _:.5 E3:.5 _:.5 G3:.5 A3:.5 C4:.5 _:.5 |' +
  'F2:.5 _:.5 A2:.5 _:.5 G2:.5 _:.5 B2:.5 _:.5 | C3:.5 G2:.5 C3:.5 _:.5 _:2';
const BSN_B =
  'A2:.5 _:.5 C3:.5 _:.5 E3:1 C3:.5 _:.5 | F2:.5 _:.5 A2:.5 _:.5 C3:1 A2:.5 _:.5 |' +
  'D3:.5 _:.5 F3:.5 _:.5 A3:.5 G3:.5 F3:.5 E3:.5 | D3:.5 _:.5 B2:.5 _:.5 G2:.5 _:.5 _:1';
const PIZZ_A2 = '_:1 E5:.5 _:.5 G5:.5 _:.5 E5:.5 _:.5 | _:1 E5:.5 _:.5 G5:.5 A5:.5 G5:.5 _:.5 | _:1 C5:.5 _:.5 D5:.5 _:.5 D5:.5 _:.5 | C5:.5 _:.5 _:3';
const PIZZ_B = '_:1 C6:.5 _:.5 A5:.5 _:.5 E5:.5 _:.5 | _:1 A5:.5 _:.5 C6:.5 _:.5 A5:.5 _:.5 | _:1 D6:.5 _:.5 A5:.5 _:.5 G5:.5 E5:.5 | D5:.5 _:.5 G5:.5 _:.5 _:2';

export function stork(): Track {
  const s = score(104);
  mel(s, 'bassoon', 0, BSN_A, { legato: 0.5, vel: 0.8 });
  mel(s, 'bassoon', 4 * BAR, BSN_A2, { legato: 0.5, vel: 0.8 });
  mel(s, 'bassoon', 8 * BAR, BSN_B, { legato: 0.55, vel: 0.85 });
  mel(s, 'pizz', 4 * BAR, PIZZ_A2, { vel: 0.7 });
  mel(s, 'pizz', 8 * BAR, PIZZ_B, { vel: 0.7 });
  // tick-tock clacks on beats 2 and 4
  for (let b = 0; b < 12; b++) {
    note(s, 'woodblock', b * BAR + 1, 'G5', 0.25, 0.55);
    note(s, 'woodblock', b * BAR + 3, 'E5', 0.25, 0.45);
  }
  // beak-clack fills ("clack-clack")
  for (const bar of [3, 7, 11]) {
    for (const [off, n] of [[2.5, 'G5'], [2.75, 'E5'], [3.5, 'G5'], [3.75, 'E5']] as const) note(s, 'woodblock', bar * BAR + off, n, 0.25, 0.6);
  }
  // soft pizzicato chord stabs on the downbeats of A
  for (const [bar, n] of [[0, 'E4'], [1, 'G4'], [2, 'A4'], [3, 'D4']] as const) note(s, 'pizz', bar * BAR, n, 0.5, 0.45);

  humanize(s.events, 'mus-stork', 0.004, 0.06, s.bpm);
  return {
    id: 'mus-stork', bpm: s.bpm, beats: 12 * BAR, loop: true, events: s.events, level: 1.4,
    mix: {
      bassoon: { gain: 0.42, pan: -0.1 },
      woodblock: { gain: 0.35, pan: 0.3 },
      pizz: { gain: 0.8, pan: 0.2 },
    },
  };
}
