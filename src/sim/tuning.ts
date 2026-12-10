/**
 * All tuning values in one place (GP-05). Times are in simulation ticks (60 per second, PF-02),
 * distances in pixels at the internal resolution (384×216 or a bit more, AR-01, AT-01).
 */
export const TICK_HZ = 60;
export const s = (seconds: number) => Math.round(seconds * TICK_HZ);

export const T = {
  // ---- World ----
  tile: 16,
  /** The hand-made meadow. It's also the smallest map; bigger screens get more meadow (WD-07, src/sim/expand.ts). */
  mapCols: 24,
  mapRows: 14,
  /** The largest map (1920 px). Only extremely long, thin windows reach it; they get a forest border again. */
  maxMapCols: 120,
  maxMapRows: 120,
  /** The smallest picture; it always fits on the screen (AR-01). */
  viewW: 384,
  viewH: 216,
  /** Frogs never go further up than this: the whole frog stays below the canopy band (bug fix: frogs got lost under the trees). */
  minY: 46,

  // ---- Players (MP) ----
  maxFrogs: 4,
  meRingTicks: s(2),
  meIdleTicks: s(10),
  idleSitTicks: s(30),
  idleNapTicks: s(120),
  disconnectSleepTicks: s(120),
  joinTicks: 6 * 4, // join animation: 6 frames × 67 ms
  leaveTicks: 4 * 7,

  // ---- Movement (MV) ----
  deadZone: 0.25,
  hopDistance: 16,
  hopTicks: 12, // ≈ 0.2 s in the air
  hopHeight: 4,
  hopRestTicks: 2,
  leapDistance: 56, // 3.5 tiles
  leapCrouchTicks: 8,
  leapAirTicks: 30,
  leapLandTicks: 8,
  leapHeight: 14,
  mushroomLeapDistance: 76,
  mushroomLeapTicks: 40,
  mushroomLeapHeight: 26,
  inputBufferTicks: 12,
  /**
   * Hop repeat delay: a quick flick of the stick or D-pad makes ONE hop; holding the direction past this
   * many ticks starts the repeating hops (like key repeat).
   */
  hopRepeatDelay: s(0.4),
  bushShakeCooldown: s(2),
  /** Low obstacles (rocks, logs, stumps) are cleared when z is above this. */
  lowObstacleHeight: 5,

  // ---- Tongue (AC-01..05) ----
  tongueReach: 40,
  tongueTicks: 18,
  tongueConeDeg: 35,

  // ---- Croak & chorus (AC-06..09) ----
  croakTicks: 20,
  croakMinGap: 10,
  croakShortWithin: s(0.6),
  chorusWindow: s(1.5),
  soloChorusCroaks: 3,
  soloChorusWindow: s(2),
  chorusCooldown: s(20),

  // ---- Swim & dive (AC-10..13) ----
  swimSpeed: 0.75, // px per tick
  diveTicks: s(2),
  diveAnimTicks: 3 * 5,
  surfaceAnimTicks: 3 * 5,
  lilyPadRadius: 7,
  shoreHopOutDistance: 20,

  // ---- Bump (AC-14..16) ----
  frogRadius: 6,
  boingTicks: s(0.5),
  pushStrength: 0.5,

  // ---- Critters (CR) ----
  // Bug and butterfly numbers are for the hand-made meadow; bigger meadows get proportionally more.
  bugsStart: 9,
  bugsMin: 6,
  bugsMax: 12,
  bugRespawnTicks: s(3),
  butterflies: 4,
  butterflyLandAfterStill: s(3),
  dragonflies: 2,
  /** Calm critter motion (bug fix: things moved too fast to follow). */
  bugDrift: 0.008,
  butterflySpeed: 0.28,
  dragonflySpeed: 1.0,
  dragonflyHover: [s(1.5), s(3.5)] as [number, number],
  /** How fast a hovering dragonfly bobs up and down (radians per tick; 0.075 ≈ one bob every 1.4 s). */
  dragonflyBob: 0.075,
  hedgehogEvery: [s(90), s(150)] as [number, number],
  fishEvery: [s(10), s(25)] as [number, number],
  critterHideTicks: s(3),

  // ---- Nature (NR) ----
  flowerOpenRadius: 12,
  flowerStayOpen: [s(6), s(10)] as [number, number],
  dandelionRegrow: s(20),
  rustleTicks: 3 * 5,

  // ---- Stork (SK) ----
  storkWarningTicks: s(5),
  storkStay: [s(30), s(45)] as [number, number],
  storkMaxDrops: 2,
  storkWalkSpeed: 0.35,
  storkCarrySpeed: 0.55,
  storkSeeDistance: 120,
  storkStandingGrassSee: 18,
  storkPickDistance: 8,
  storkAllHiddenLeave: s(5),
  storkDropRecoverTicks: s(3),
  storkPickTicks: 4 * 6,
  storkStartledTicks: 4 * 5,
  storkFlySpeed: 2.2,
  storkGentleSessions: 3,
  storkGentleDelay: s(8 * 60),
  storkFirstDelay: s(2 * 60),
  storkInterval: {
    often: [s(90), s(150)] as [number, number],
    sometimes: [s(180), s(300)] as [number, number],
  },
} as const;

export type StorkFrequency = 'often' | 'sometimes' | 'never';

/**
 * Animation speed (internal setting, not shown to players).
 * - `speed`: overall speed of the meadow's ambient loops (1 = as configured below; 0.5 = twice as slow).
 * - `slowdown`: per-asset factor stretching its looping animation (2 = half speed). Applies to looping
 *   animations only (wings, sway, ripples, pulses); one-off actions (hops, splashes) keep their timing.
 * - `reduceMotion`: extra factor when the player turns on "Reduce motion" (AX-06).
 * Critter MOVEMENT speeds are the `bugDrift`, `butterflySpeed`, `dragonflySpeed` values in T above.
 */
export const ANIM = {
  speed: 1,
  reduceMotion: 2,
  slowdown: {
    'bug-fly': 4, 'bug-gnat': 4, butterfly: 2.5, dragonfly: 4, ladybug: 2,
    'tile-water': 3, 'tile-shore': 3, 'prop-tall-grass': 2.5, 'prop-reeds': 2.5, 'tree-canopy': 2,
    'fx-me-ring': 1.5, 'fx-me-arrow': 1.5, 'ui-press-any': 1.5, 'ui-press-keys': 1.5,
  } as Record<string, number>,
};

/** Animation ticks for a looping animation of `assetId`, slowed per ANIM. */
export function calmTicks(assetId: string, ticks: number, reduceMotion = false): number {
  const k = (ANIM.slowdown[assetId] ?? 1) * (reduceMotion ? ANIM.reduceMotion : 1) / Math.max(0.05, ANIM.speed);
  return Math.floor(ticks / k);
}
