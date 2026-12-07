/**
 * mus-meadow — main loop. C major, 88 BPM, 56 bars (~2:33). Warm, calm, sunny.
 * Pluck (ukulele), marimba, flute, shaker; soft bass pluck.
 *
 *   bars  0–3   Intro   finger-picked ukulele, marimba motif
 *   bars  4–11  A1      flute theme A, strummed ukulele, shaker
 *   bars 12–19  A2      marimba plays a decorated theme A, flute holds a soft counter-line
 *   bars 20–27  B1      flute theme B, marimba arpeggios
 *   bars 28–35  A3      flute theme A, marimba arpeggios, a whisper of kick
 *   bars 36–43  C       breakdown: finger-picking, marimba theme C, flute joins halfway
 *   bars 44–51  B2      marimba theme B, flute long tones
 *   bars 52–55  Outro   flute recalls the opening phrase; ends on G, leading back to the intro
 */
import { arp, bass, fingerpick, humanize, kicks, mel, prog, score, shake, strum, STRUM_CALM, STRUM_SPARSE } from './dsl.ts';
import type { Track } from './types.ts';

const BAR = 4;
const PA = prog('C:4 Am:4 F:4 G:4 C:4 Am:4 F:2 G:2 C:4');
const PB = prog('F:4 G:4 Em:4 Am:4 F:4 G:4 Dm:4 G:4');
const PC = prog('Am:4 F:4 C:4 G:4 Am:4 F:4 C:4 G:4');
const PI = prog('C:4 Am:4 F:4 G:4');

const THEME_A =
  'E5:1 G5:1 A5:1.5 G5:.5 | E5:2 C5:1 D5:1 | C5:1.5 D5:.5 E5:1 A4:1 | D5:3 _:1 |' +
  'E5:1 G5:1 A5:1 C6:1 | A5:1.5 G5:.5 E5:2 | D5:1 C5:1 D5:1 G5:1 | E5:.5 D5:.5 C5:3';
const THEME_A_MARIMBA =
  'E5:.5 G5:.5 E5:.5 G5:.5 A5:1 G5:1 | E5:1 C5:.5 E5:.5 D5:1 C5:1 | A4:.5 C5:.5 D5:.5 E5:.5 D5:1 C5:1 | D5:.5 G4:.5 D5:.5 E5:.5 D5:2 |' +
  'E5:.5 G5:.5 A5:.5 C6:.5 A5:1 G5:1 | A5:.5 C6:.5 A5:.5 G5:.5 E5:2 | D5:.5 E5:.5 C5:1 D5:.5 E5:.5 G5:1 | E5:.5 D5:.5 C5:1 G4:1 C5:1';
const COUNTER_A = 'G4:4 | A4:4 | A4:2 C5:2 | D5:2 G4:2 | G4:4 | A4:2 E5:2 | C5:2 D5:2 | E5:4';
const THEME_B =
  'A5:1 G5:.5 A5:.5 C6:2 | D6:1 C6:.5 A5:.5 G5:2 | G5:1 E5:1 G5:1 A5:1 | E5:3 _:1 |' +
  'C5:1 D5:1 E5:1 G5:1 | A5:1.5 G5:.5 D5:2 | D5:1 E5:1 A5:1.5 G5:.5 | G5:2 D5:1 _:1';
const THEME_B_MARIMBA =
  'A5:1 G5:.5 A5:.5 C6:1 A5:1 | D6:1 C6:.5 A5:.5 G5:1 D5:1 | G5:1 E5:1 G5:1 A5:1 | E5:1 C5:.5 E5:.5 A5:2 |' +
  'C5:1 D5:1 E5:1 G5:1 | A5:1.5 G5:.5 D5:1 G5:1 | D5:1 E5:1 A5:1.5 G5:.5 | G5:1 D5:1 G4:1 D5:1';
const LONG_B = 'C5:4 | D5:2 G5:2 | E5:4 | C5:4 | A4:4 | G4:2 D5:2 | A4:4 | G4:2 D5:2';
const THEME_C =
  'A5:1.5 E5:.5 A5:1 C6:1 | A5:2 _:1 G5:.5 A5:.5 | G5:1 E5:1 C5:1 E5:1 | D5:3 _:1 |' +
  'A5:1 C6:1 E6:1.5 D6:.5 | C6:1 A5:1 C6:2 | G5:1 A5:.5 G5:.5 E5:1 C5:1 | D5:2 G5:1 _:1';
const OUTRO = 'E5:1 G5:1 A5:1.5 G5:.5 | E5:2 C5:1 D5:1 | C5:1.5 D5:.5 E5:1 A4:1 | D5:3 _:1';

export function meadow(): Track {
  const s = score(88);
  let t = 0;
  // Intro
  fingerpick(s, t, PI, 0.5);
  bass(s, t, PI, 'whole', 0.5);
  mel(s, 'marimba', t + 2 * BAR, '_:2 E5:.5 G5:.5 A5:1 | G5:1 D5:1 _:2', { vel: 0.55 });
  t += 4 * BAR;
  // A1
  mel(s, 'flute', t, THEME_A, { vel: 0.8 });
  strum(s, t, PA, STRUM_CALM, 0.55);
  bass(s, t, PA, 'roots', 0.7);
  shake(s, t, 8, 0.45);
  t += 8 * BAR;
  // A2
  mel(s, 'marimba', t, THEME_A_MARIMBA, { vel: 0.8 });
  mel(s, 'flute', t, COUNTER_A, { vel: 0.45 });
  strum(s, t, PA, STRUM_CALM, 0.5);
  bass(s, t, PA, 'roots', 0.7);
  shake(s, t, 8, 0.5);
  t += 8 * BAR;
  // B1
  mel(s, 'flute', t, THEME_B, { vel: 0.8 });
  arp(s, t, PB, 0.3);
  strum(s, t, PB, STRUM_SPARSE, 0.55);
  bass(s, t, PB, 'roots', 0.7);
  shake(s, t, 8, 0.5);
  t += 8 * BAR;
  // A3
  mel(s, 'flute', t, THEME_A, { vel: 0.85 });
  arp(s, t, PA, 0.28);
  strum(s, t, PA, STRUM_CALM, 0.55);
  bass(s, t, PA, 'roots', 0.75);
  shake(s, t, 8, 0.55, true);
  kicks(s, t, 8, [0, 2], 0.5);
  t += 8 * BAR;
  // C (breakdown)
  mel(s, 'marimba', t, THEME_C, { vel: 0.7 });
  fingerpick(s, t, PC, 0.45);
  bass(s, t, PC, 'whole', 0.55);
  mel(s, 'flute', t + 4 * BAR, 'E5:4 | C5:4 | G4:2 E5:2 | D5:4', { vel: 0.45 });
  shake(s, t + 4 * BAR, 4, 0.35);
  t += 8 * BAR;
  // B2
  mel(s, 'marimba', t, THEME_B_MARIMBA, { vel: 0.8 });
  mel(s, 'flute', t, LONG_B, { vel: 0.42 });
  strum(s, t, PB, STRUM_CALM, 0.5);
  bass(s, t, PB, 'roots', 0.7);
  shake(s, t, 8, 0.5, true);
  kicks(s, t, 8, [0], 0.45);
  t += 8 * BAR;
  // Outro
  mel(s, 'flute', t, OUTRO, { vel: 0.7 });
  strum(s, t, PI, STRUM_SPARSE, 0.45);
  bass(s, t, PI, 'whole', 0.6);
  shake(s, t, 2, 0.3);
  t += 4 * BAR;

  humanize(s.events, 'mus-meadow', 0.006, 0.07, s.bpm);
  return {
    id: 'mus-meadow', bpm: s.bpm, beats: t, loop: true, events: s.events, level: 0.85,
    mix: {
      pluck: { gain: 0.55, pan: -0.25 },
      bass: { gain: 0.55, pan: 0 },
      marimba: { gain: 0.5, pan: 0.25 },
      flute: { gain: 0.22, pan: 0.05 },
      shaker: { gain: 0.5, pan: 0.35 },
      kick: { gain: 0.35, pan: 0 },
    },
  };
}
