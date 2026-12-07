import type { Facing, SfxId } from '../assets/spec.ts';

/** One player's input for one simulation tick (already dead-zoned; button fields are "pressed this tick"). */
export interface PlayerInput {
  mx: number;
  my: number;
  leap: boolean;
  tongue: boolean;
  croak: boolean;
  hide: boolean;
  me: boolean;
  select: boolean;
  /** Any button pressed this tick (wakes, shows the "that's me" ring after idling). */
  any: boolean;
}

export const NO_INPUT: PlayerInput = { mx: 0, my: 0, leap: false, tongue: false, croak: false, hide: false, me: false, select: false, any: false };

export type FrogState =
  | 'join' | 'idle' | 'hop' | 'leap-crouch' | 'leap-air' | 'leap-land' | 'tongue' | 'crouch' | 'boing'
  | 'gulp' | 'high-five' | 'dive' | 'underwater' | 'surface' | 'sleep' | 'leave' | 'carried' | 'dropped' | 'gone';

export type Medium = 'land' | 'water' | 'pad';

export interface Jump {
  fromX: number; fromY: number; toX: number; toY: number;
  t: number; dur: number; height: number;
  kind: 'hop' | 'leap' | 'mushroom' | 'join' | 'leave' | 'drop' | 'bounce' | 'splash';
}

export interface Tongue {
  t: number;
  /** Target point the tongue reaches for (map px, at frog mouth height). */
  tx: number; ty: number;
  bugId: number | null;
  caught: boolean;
}

export interface Frog {
  id: number;
  /** Player identity: color, hat, croak note (0 = P1 … 3 = P4). */
  player: 0 | 1 | 2 | 3;
  x: number; y: number; z: number;
  dirX: number; dirY: number;
  facing: Facing;
  flip: boolean;
  state: FrogState;
  stateT: number;
  /** Animation the renderer should show, and how long it has been playing (ticks). */
  anim: string;
  animT: number;
  /** Croak plays as an overlay on idle/swim/pad. */
  croakT: number;
  medium: Medium;
  padId: number | null;
  jump: Jump | null;
  tongue: Tongue | null;
  connected: boolean;
  sleepReason: 'nap' | 'disconnected' | null;
  idleT: number;
  meT: number;
  lastCroak: number;
  croakTimes: number[];
  buffer: { leap: number; tongue: number; croak: number; hide: number };
  hidden: boolean;
  inTallGrass: boolean;
  /** Ticks left during which the frog can't be controlled (dropped by the stork). */
  stunT: number;
  restT: number;
  /** Ticks since the frog last moved (butterflies land on still frogs). */
  stillT: number;
  /** Currently pushing against a bush (it rustles once per push). */
  pushingBush: boolean;
  /** Ticks the current move direction has been held (hop repeat delay). */
  moveHeldT: number;
  /** Hops made during the current hold. */
  holdHops: number;
}

export type WorldEvent =
  | { type: 'sfx'; id: SfxId; x?: number }
  | { type: 'croak'; player: number; short: boolean; x: number }
  | { type: 'join'; frogId: number; player: number }
  | { type: 'left'; frogId: number; player: number }
  | { type: 'fx'; id: string; x: number; y: number; variant?: string; z?: number }
  | { type: 'chorus'; x: number; y: number }
  | { type: 'stork'; phase: 'warning' | 'arrive' | 'leave' | 'gone' | 'startled' }
  | { type: 'rumble'; frogId: number; strength: number; ms: number }
  | { type: 'session-start' }
  | { type: 'feast'; phase: 'start' | 'play' | 'level' | 'end' | 'done' };

export interface PropState {
  anim: string;
  animT: number;
  timer: number;
  open: boolean;
}

export interface Bug { id: number; kind: 'fly' | 'gnat'; x: number; y: number; z: number; homeX: number; homeY: number; phase: number }

export interface Butterfly {
  id: number; variant: 'yellow' | 'pink' | 'lilac';
  x: number; y: number; z: number;
  tx: number; ty: number;
  state: 'fly' | 'rest' | 'on-frog' | 'swirl';
  t: number;
  frogId: number | null;
}

export interface Dragonfly { id: number; x: number; y: number; z: number; tx: number; ty: number; hoverT: number; flip: boolean }

export interface Snail { x: number; y: number; dir: 1 | -1; seg: number; state: 'crawl' | 'hide' | 'shell' | 'emerge'; t: number }
export interface Hedgehog { active: boolean; x: number; y: number; dir: 1 | -1; state: 'walk' | 'sniff' | 'curl' | 'ball' | 'uncurl'; t: number; sniffed: Set<number>; nextAt: number }
export interface FishJump { x: number; y: number; t: number; flip: boolean }

export type StorkState =
  | 'away' | 'warning' | 'fly-in' | 'land' | 'walk' | 'look' | 'pick' | 'carry' | 'drop'
  | 'one-leg' | 'startled' | 'takeoff' | 'fly-out';

export interface Stork {
  state: StorkState;
  t: number;
  x: number; y: number; z: number;
  flip: boolean;
  targetX: number; targetY: number;
  carrying: number | null;
  drops: number;
  stayT: number;
  hiddenAllT: number;
  /** Ticks spent this visit (for the music and the warning shadow). */
  visitT: number;
  warnT: number;
}

export interface WorldSettings {
  bumping: boolean;
  stork: 'often' | 'sometimes' | 'never';
}
