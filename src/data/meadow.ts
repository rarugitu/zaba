/**
 * The hand-made meadow (PRD §6.1, WD-05, D35): one character per 16×16 tile, exactly 24 × 14.
 * Row 0 is the half-hidden canopy. Bigger screens get more meadow to the right and below (WD-07, src/sim/expand.ts).
 *
 * Legend:
 *  ^ tree canopy (in front of frogs, blocks)   ~ pond
 *  T tree trunk (blocks)                        o lily pad
 *  B bush (blocks)                              | reeds (in shallow water)
 *  , grass                                      S where new frogs plop out (in the pond)
 *  " tall grass (hides frogs)                   r small rock (leap over)
 *  * flowers                                    R big rock (blocks)
 *  d dandelion                                  = log (leap over)
 *  m mushroom (bounce pad, mushroom ring)       s stump (leap over)
 */
export const MEADOW_LAYOUT = [
  '^^^^^^^^^^^^^^^^^^^^^^^^',
  '^T^^T^^^^^T^^^^^^T^^^^T^',
  'T,,"",,*,,,,d,,,,,,,,,,T',
  'B,""""",,m,,,,,,|~~~~|,B',
  'B,,"",,,mm,,*,,~~o~~~~,B',
  'T,,,,,,,,,,,,,~~~~~o~~|T',
  'B,*,,s,,,,,,,,~o~~S~~~,B',
  'T,,,,,,,,==,,,,~~~~o~~,T',
  'B,,d,,,,,,,,*,,|~~~~~,,B',
  'B,*,,,,r,,,,,,,,,,,,*,,B',
  'T,,,"""",,,,,R,,,,""",,T',
  'B,,,"""",*,,,,,,,,"""",B',
  'B,m,,,,,,,,,,,d,,,,,,,,B',
  'BB""BB""BBB""BB""BBB""BB',
];

/**
 * Extra objects that the layout can't express (WD-05).
 * Coordinates are in pixels in map space (384×224). `World.pinRight` moves points beyond the right edge along
 * when the meadow is wider.
 */
export const MEADOW_OBJECTS = {
  /** The snail crawls back and forth along this path. */
  snailPath: [[40, 150], [96, 158], [150, 150]] as [number, number][],
  /** The hedgehog waddles in from one side and out the other along this line. */
  hedgehogPath: [[-12, 186], [396, 178]] as [number, number][],
  /** Where the stork lands and where it leaves to (off-screen). */
  storkEntry: [400, 120] as [number, number],
  storkExit: [-40, 90] as [number, number],
  /** The mushroom ring where Fly Feast starts (v1.1): centre of the ring. */
  mushroomRing: [146, 72] as [number, number],
};
