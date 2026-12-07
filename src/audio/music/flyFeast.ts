/**
 * mus-fly-feast (v1.1) — Fly Feast round. C major, 112 BPM, 42 bars (~1:30). Busy, happy.
 * Marimba, ukulele, shaker (+ a whisper of kick).
 *
 *   bars  0–1   Intro   island strum, marimba pickup
 *   bars  2–9   A       marimba theme
 *   bars 10–17  A'      theme doubled by the ukulele an octave down
 *   bars 18–25  B       marimba theme B
 *   bars 26–33  A       theme
 *   bars 34–41  C       marimba and ukulele call and response, run back to the top
 */
import { bass, humanize, kicks, mel, prog, score, shake, strum, STRUM_ISLAND } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
const PA = prog('C:4 G:4 Am:4 F:4 C:4 G:4 F:2 G:2 C:4');
const PB = prog('F:4 G:4 Em:4 Am:4 F:4 G:4 Dm:4 G:4');
const PC = prog('Am:4 F:4 C:4 G:4 Am:4 F:4 G:4 G:4');

const A =
  'G5:.5 E5:.5 G5:.5 A5:.5 G5:.5 E5:.5 C5:1 | D5:.5 E5:.5 G5:.5 E5:.5 D5:1 G4:1 | A4:.5 C5:.5 E5:.5 A5:.5 G5:.5 E5:.5 C5:.5 E5:.5 | A5:1 G5:.5 E5:.5 C5:1 _:1 |' +
  'G5:.5 E5:.5 G5:.5 A5:.5 C6:.5 A5:.5 G5:1 | D6:.5 C6:.5 A5:.5 G5:.5 D5:1 E5:1 | C5:.5 D5:.5 E5:.5 G5:.5 A5:.5 G5:.5 D5:.5 E5:.5 | C5:1 C6:1 _:2';
const B =
  'A5:1 A5:.5 G5:.5 A5:1 C6:1 | D6:1 C6:.5 A5:.5 G5:2 | E5:.5 G5:.5 E5:.5 G5:.5 A5:1 G5:1 | E5:2 C5:1 E5:1 |' +
  'A5:1 A5:.5 G5:.5 A5:1 C6:1 | D6:1 E6:.5 D6:.5 C6:1 A5:1 | A5:.5 G5:.5 E5:.5 D5:.5 E5:1 A4:1 | D5:1 E5:.5 G5:.5 D5:2';
const CALL =
  'A5:.5 G5:.5 E5:1 _:2 | C6:.5 A5:.5 G5:1 _:2 | E5:.5 G5:.5 C6:1 _:2 | D6:.5 C6:.5 A5:.5 G5:.5 D5:2 |' +
  'A5:.5 G5:.5 E5:1 _:2 | C6:.5 A5:.5 G5:1 _:2 | D5:.5 E5:.5 G5:1 _:2 | D5:.5 E5:.5 G5:.5 A5:.5 C6:.5 D6:.5 E6:.5 G6:.5';
const RESPONSE =
  '_:2 E5:.5 G5:.5 A5:1 | _:2 A5:.5 G5:.5 E5:1 | _:2 C6:.5 A5:.5 G5:1 | _:4 |' +
  '_:2 E5:.5 G5:.5 A5:1 | _:2 A5:.5 G5:.5 E5:1 | _:2 A5:.5 G5:.5 E5:1 | _:4';

export function flyFeast(): Track {
  const s = score(112);
  let t = 0;
  const intro = prog('C:4 G:4');
  strum(s, t, intro, STRUM_ISLAND, 0.5);
  bass(s, t, intro, 'bounce', 0.6);
  shake(s, t, 2, 0.45);
  mel(s, 'marimba', t, '_:4 | _:2 G5:.5 A5:.5 C6:.5 D6:.5', { vel: 0.7 });
  t += 2 * BAR;
  const section = (melody: string, p: typeof PA, opts: { double?: boolean; sixteenths?: boolean; kick?: boolean } = {}) => {
    mel(s, 'marimba', t, melody, { vel: 0.8 });
    if (opts.double) mel(s, 'pizz', t, melody, { vel: 0.5, octave: -1 });
    strum(s, t, p, STRUM_ISLAND, 0.45);
    bass(s, t, p, 'bounce', 0.7);
    shake(s, t, 8, 0.5, opts.sixteenths);
    if (opts.kick) kicks(s, t, 8, [0, 2], 0.55);
    t += 8 * BAR;
  };
  section(A, PA);
  section(A, PA, { double: true, sixteenths: true, kick: true });
  section(B, PB, { kick: true });
  section(A, PA, { sixteenths: true, kick: true });
  mel(s, 'marimba', t, CALL, { vel: 0.8 });
  mel(s, 'pizz', t, RESPONSE, { vel: 0.75 });
  bass(s, t, PC, 'bounce', 0.65);
  shake(s, t, 8, 0.45, true);
  kicks(s, t, 8, [0], 0.5);
  t += 8 * BAR;

  humanize(s.events, 'mus-fly-feast', 0.005, 0.07, s.bpm);
  return {
    id: 'mus-fly-feast', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.78,
    mix: {
      marimba: { gain: 0.55, pan: 0.2 },
      pluck: { gain: 0.36, pan: -0.25 },
      pizz: { gain: 0.6, pan: -0.15 },
      bass: { gain: 0.45, pan: 0 },
      shaker: { gain: 0.45, pan: 0.35 },
      kick: { gain: 0.25, pan: 0 },
    },
  };
}
