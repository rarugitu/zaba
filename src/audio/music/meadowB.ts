/**
 * mus-meadow-b — alternate meadow loop. C major, 92 BPM, 36 bars (~1:34). Playful.
 * Marimba lead, ukulele off-beat stabs, bouncy bass pluck.
 *
 *   bars  0–1   Intro   ukulele stabs
 *   bars  2–9   A       marimba theme
 *   bars 10–17  A'      theme with a new, higher ending; light shaker
 *   bars 18–25  B       marimba theme B
 *   bars 26–33  A''     theme, with the ukulele answering in the gaps
 *   bars 34–35  Turn    marimba run up into the loop start
 */
import { bass, humanize, mel, prog, score, shake, skank, strum, STRUM_SPARSE } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
const PA = prog('C:4 F:4 C:4 G:4 C:4 F:4 G:4 C:4');
const PB = prog('Am:4 F:4 C:4 G:4 Am:4 F:4 C:4 G:4');

const A_HEAD = 'C5:.5 E5:.5 G5:.5 E5:.5 A5:1 G5:1 | A5:.5 G5:.5 E5:.5 D5:.5 C5:1 _:1 | E5:.5 G5:.5 C6:.5 A5:.5 G5:.5 E5:.5 G5:1 | D5:.5 E5:.5 D5:.5 C5:.5 D5:2';
const A_END1 = 'C5:.5 E5:.5 G5:.5 E5:.5 A5:1 G5:1 | A5:.5 C6:.5 A5:.5 G5:.5 A5:1 _:1 | G5:.5 A5:.5 G5:.5 E5:.5 D5:1 E5:.5 D5:.5 | C5:2 _:2';
const A_END2 = 'E5:.5 G5:.5 A5:.5 C6:.5 D6:1 C6:1 | A5:.5 C6:.5 A5:.5 G5:.5 E5:1 _:1 | D5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:.5 D5:1 | C5:1 G4:.5 C5:.5 _:2';
const B =
  'A4:1 C5:.5 E5:.5 A5:1 G5:1 | A5:.5 G5:.5 E5:1 C5:1 _:1 | G4:.5 C5:.5 E5:.5 G5:.5 E5:1 C5:1 | D5:3 _:1 |' +
  'A5:.5 A5:.5 G5:.5 A5:.5 C6:1 A5:1 | G5:.5 G5:.5 E5:.5 G5:.5 A5:2 | G5:1 E5:1 D5:1 C5:1 | D5:1 E5:1 G5:2';
const ANSWERS = '_:4 | _:3 G5:.5 A5:.5 | _:4 | _:4 | _:4 | _:3 C6:.5 A5:.5 | _:4 | _:2 E5:.5 G5:.5 A5:.5 C6:.5';
const TURN = 'A4:.5 C5:.5 D5:.5 E5:.5 G5:.5 A5:.5 C6:1 | D6:1 _:.5 G5:.5 A5:.5 G5:.5 D5:1';

export function meadowB(): Track {
  const s = score(92);
  let t = 0;
  skank(s, t, prog('C:4 G:4'), 0.45);
  bass(s, t, prog('C:4 G:4'), 'bounce', 0.6);
  t += 2 * BAR;
  for (const [end, shaker] of [[A_END1, false], [A_END2, true]] as const) {
    mel(s, 'marimba', t, `${A_HEAD} | ${end}`, { vel: 0.8 });
    skank(s, t, PA, 0.5);
    bass(s, t, PA, 'bounce', 0.7);
    if (shaker) shake(s, t, 8, 0.4);
    t += 8 * BAR;
  }
  mel(s, 'marimba', t, B, { vel: 0.8 });
  strum(s, t, PB, STRUM_SPARSE, 0.45);
  bass(s, t, PB, 'roots', 0.7);
  shake(s, t, 8, 0.35);
  t += 8 * BAR;
  mel(s, 'marimba', t, `${A_HEAD} | ${A_END1}`, { vel: 0.85 });
  mel(s, 'pizz', t, ANSWERS, { vel: 0.7, octave: 0 });
  skank(s, t, PA, 0.5);
  bass(s, t, PA, 'bounce', 0.7);
  shake(s, t, 8, 0.45, true);
  t += 8 * BAR;
  mel(s, 'marimba', t, TURN, { vel: 0.75 });
  skank(s, t, prog('F:4 G:4'), 0.45);
  bass(s, t, prog('F:4 G:4'), 'roots', 0.65);
  t += 2 * BAR;

  humanize(s.events, 'mus-meadow-b', 0.005, 0.07, s.bpm);
  return {
    id: 'mus-meadow-b', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.88,
    mix: {
      marimba: { gain: 0.55, pan: 0.15 },
      pizz: { gain: 0.45, pan: -0.3 },
      pluck: { gain: 0.5, pan: -0.25 },
      bass: { gain: 0.42, pan: 0 },
      shaker: { gain: 0.45, pan: 0.35 },
    },
  };
}
