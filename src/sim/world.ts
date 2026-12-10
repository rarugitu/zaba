/**
 * The meadow simulation (PRD §5–§6): frogs, nature, critters and the stork.
 * Pure TypeScript, fixed 60 Hz steps (PF-02), deterministic for a given seed — no Phaser, no DOM.
 * The renderer reads the state; sounds, effects and rumble are reported as events.
 */
import { T } from './tuning.ts';
import { Random } from './rng.ts';
import { parseMap, type MeadowMap, type Prop } from './map.ts';
import { expandLayout } from './expand.ts';
import { MEADOW_LAYOUT, MEADOW_OBJECTS } from '../data/meadow.ts';
import type {
  Bug, Butterfly, Dragonfly, FishJump, Frog, Hedgehog, Jump, PlayerInput, PropState, Snail,
  WorldEvent, WorldSettings,
} from './types.ts';
import { StorkBrain } from './stork.ts';
import { FlyFeast } from './flyfeast.ts';
import type { SfxId } from '../assets/spec.ts';

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export interface WorldOptions {
  seed?: number;
  layout?: string[];
  settings?: WorldSettings;
  /** How many sessions this device has had, including this one once a frog joins (SK-01). */
  previousSessions?: number;
}

export class World {
  /** Replaced as a whole when the meadow changes size (`resize`). */
  map: MeadowMap;
  private readonly layout: string[];
  readonly rnd: Random;
  tick = 0;
  frogs: Frog[] = [];
  bugs: Bug[] = [];
  butterflies: Butterfly[] = [];
  dragonflies: Dragonfly[] = [];
  snail!: Snail;
  hedgehog!: Hedgehog;
  fish: FishJump | null = null;
  propState = new Map<number, PropState>();
  events: WorldEvent[] = [];
  settings: WorldSettings;
  stork: StorkBrain;
  feast: FlyFeast;
  /** Ticks with at least one frog in play (drives the stork schedule). */
  playTicks = 0;
  sessionStarted = false;
  sessionNumber: number;
  chorusCooldownUntil = 0;
  lastChorusTick = -Infinity;
  private nextId = 1;
  private bugRespawnAt: number[] = [];
  private fishAt = 0;
  private bugHomes: [number, number][] = [];
  private water: [number, number][] | null = null;
  private bushQuietUntil = new Map<number, number>();

  constructor(opts: WorldOptions = {}) {
    this.layout = opts.layout ?? MEADOW_LAYOUT;
    this.map = parseMap(this.layout);
    this.rnd = new Random(opts.seed ?? 12345);
    this.settings = opts.settings ?? { bumping: true, stork: 'sometimes' };
    this.sessionNumber = (opts.previousSessions ?? 0) + 1;
    for (const p of this.map.props) this.propState.set(p.id, { anim: this.defaultAnim(p), animT: 0, timer: 0, open: false });
    this.stork = new StorkBrain(this);
    this.feast = new FlyFeast(this);
    this.initCritters();
  }

  // ------------------------------------------------------------------ map size (WD-07)

  /**
   * Grow or shrink the meadow to `cols` × `rows` tiles (never below the hand-made map). Safe at any time:
   * everything in the hand-made part stays put, and whoever ends up outside moves to the nearest grass.
   * Returns false when nothing changed.
   */
  resize(cols: number, rows: number): boolean {
    cols = Math.max(this.layout[0].length, Math.min(T.maxMapCols, cols));
    rows = Math.max(this.layout.length, Math.min(T.maxMapRows, rows));
    if (cols === this.map.cols && rows === this.map.rows) return false;
    this.map = parseMap(expandLayout(this.layout, cols, rows));
    this.water = null;
    const old = this.propState;
    this.propState = new Map(this.map.props.map((p) => [p.id, old.get(p.id) ?? { anim: this.defaultAnim(p), animT: 0, timer: 0, open: false }]));

    for (const f of this.frogs) {
      if (f.state === 'gone') continue;
      if (f.jump) {
        // Mid-air: only the landing spot matters. (The way home always ends in the pond.)
        const j = f.jump;
        if (!this.free(j.toX, j.toY)) [j.toX, j.toY] = this.nearestGrass(j.toX, j.toY);
      } else if (f.medium === 'land' && f.state !== 'carried' && !this.free(f.x, f.y)) [f.x, f.y] = this.nearestGrass(f.x, f.y);
    }
    this.stork.mapResized();
    this.populate();
    return true;
  }

  /** How much bigger than the hand-made meadow the map is (1 = the same). */
  get areaScale(): number { return (this.map.cols * this.map.rows) / (T.mapCols * T.mapRows); }
  get bugsMin(): number { return Math.round(T.bugsMin * this.areaScale); }
  get bugsMax(): number { return Math.round(T.bugsMax * this.areaScale); }

  /** A point given relative to the right edge of the hand-made map, moved to the current right edge. */
  pinRight([x, y]: [number, number]): [number, number] {
    return [x + (this.map.cols - T.mapCols) * T.tile, y];
  }

  /** The closest free grass to a point that may be blocked or off the map. */
  nearestGrass(x: number, y: number): [number, number] {
    const x0 = Math.max(T.tile, Math.min(this.map.width - T.tile - 1, x));
    const y0 = Math.max(T.minY, Math.min(this.map.height - 2, y));
    const reach = Math.max(this.map.width, this.map.height);
    for (let r = 0; r <= reach; r += 4) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x0 + Math.cos(a) * r, py = y0 + Math.sin(a) * r;
      if (this.free(px, py) && this.groundAt(px, py) === 'grass') return [px, py];
    }
    return [this.map.spawn.x - 40, this.map.spawn.y + 8];
  }

  // ------------------------------------------------------------------ helpers

  private defaultAnim(p: Prop): string {
    switch (p.kind) {
      case 'flower': return 'closed';
      case 'tall-grass': return 'sway';
      case 'reeds': return 'sway';
      case 'lily-pad': return 'idle';
      default: return 'still';
    }
  }

  emit(e: WorldEvent) { this.events.push(e); }
  sfx(id: SfxId, x?: number) { this.emit({ type: 'sfx', id, x }); }
  fx(id: string, x: number, y: number, variant?: string, z?: number) { this.emit({ type: 'fx', id, x, y, variant, z }); }

  /** Frogs that count for the chorus and the stork: joined, awake or napping, not leaving. */
  activeFrogs(): Frog[] {
    return this.frogs.filter((f) => f.connected && f.state !== 'gone' && f.state !== 'leave');
  }

  tileAt(x: number, y: number): [number, number] {
    return [Math.floor(x / T.tile), Math.floor(y / T.tile)];
  }

  groundAt(x: number, y: number) {
    const [tx, ty] = this.tileAt(x, y);
    if (tx < 0 || ty < 0 || tx >= this.map.cols || ty >= this.map.rows) return null;
    return this.map.ground[ty][tx];
  }

  isTallGrass(x: number, y: number): boolean {
    const [tx, ty] = this.tileAt(x, y);
    return !!this.map.tallGrass[ty]?.[tx];
  }

  inBounds(x: number, y: number): boolean {
    return x >= 8 && x <= this.map.width - 8 && y >= T.minY && y <= this.map.height - 2;
  }

  /** Can something stand here? `air` = currently high enough to pass over low obstacles. */
  free(x: number, y: number, air = false): boolean {
    if (!this.inBounds(x, y)) return false;
    const [tx, ty] = this.tileAt(x, y);
    if (this.map.blocked[ty]?.[tx]) return false;
    for (const p of this.map.props) {
      if (p.solid === 'none' || p.rx === 0) continue;
      if (air && p.solid === 'low') continue;
      const dx = (x - p.x) / (p.rx + 2), dy = (y - p.y) / (p.ry + 2);
      if (dx * dx + dy * dy < 1) return false;
    }
    return true;
  }

  /** The solid prop at a point (bush shakes when bumped). */
  propAt(x: number, y: number, kinds: Prop['kind'][]): Prop | null {
    for (const p of this.map.props) {
      if (!kinds.includes(p.kind)) continue;
      const rx = p.rx || 8, ry = p.ry || 6;
      const dx = (x - p.x) / (rx + 3), dy = (y - p.y) / (ry + 3);
      if (dx * dx + dy * dy < 1) return p;
    }
    return null;
  }

  padAt(x: number, y: number): Prop | null {
    for (const p of this.map.props) if (p.kind === 'lily-pad' && dist(x, y, p.x, p.y) <= T.lilyPadRadius) return p;
    return null;
  }

  playProp(p: Prop, anim: string, timer = 0) {
    const st = this.propState.get(p.id)!;
    st.anim = anim; st.animT = 0; st.timer = timer;
  }

  // ------------------------------------------------------------------ players (MP)

  /** Add a frog for a player (MP-02). Returns null when the meadow is full (MP-08). */
  join(player?: 0 | 1 | 2 | 3): Frog | null {
    const alive = this.frogs.filter((f) => f.state !== 'gone');
    if (alive.length >= T.maxFrogs) return null;
    const taken = new Set(alive.map((f) => f.player));
    const p = player !== undefined && !taken.has(player) ? player : ([0, 1, 2, 3] as const).find((i) => !taken.has(i));
    if (p === undefined) return null;
    if (!this.sessionStarted) {
      this.sessionStarted = true;
      this.emit({ type: 'session-start' });
      this.stork.onSessionStart();
    }
    const { spawn } = this.map;
    const landing = this.findJoinLanding(p);
    const frog: Frog = {
      id: this.nextId++, player: p, x: spawn.x, y: spawn.y, z: 0, dirX: 0, dirY: 1, facing: 'D', flip: false,
      state: 'join', stateT: 0, anim: 'join', animT: 0, croakT: -1, medium: 'water', padId: null,
      jump: { fromX: spawn.x, fromY: spawn.y, toX: landing[0], toY: landing[1], t: 0, dur: 28, height: 18, kind: 'join' },
      tongue: null, connected: true, sleepReason: null, idleT: 0, meT: T.meRingTicks, lastCroak: -999, croakTimes: [],
      buffer: { leap: 0, tongue: 0, croak: 0, hide: 0 }, hidden: false, inTallGrass: false, stunT: 0, restT: 0, stillT: 0,
      pushingBush: false, moveHeldT: 0, holdHops: 0,
    };
    this.frogs = this.frogs.filter((f) => f.state !== 'gone');
    this.frogs.push(frog);
    this.fx('fx-splash-l', spawn.x, spawn.y);
    this.sfx('sfx-splash-out', spawn.x);
    this.emit({ type: 'join', frogId: frog.id, player: p });
    return frog;
  }

  /** A free land spot next to the pond for a joining frog (spread out per player). */
  private findJoinLanding(player: number): [number, number] {
    const { spawn } = this.map;
    const angles = [Math.PI * 0.75, Math.PI * 0.6, Math.PI * 0.9, Math.PI * 0.45];
    const base = angles[player] ?? Math.PI * 0.75;
    for (let r = 32; r <= 96; r += 8) {
      for (let k = 0; k < 12; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.25;
        const x = spawn.x + Math.cos(a) * r, y = spawn.y + Math.sin(a) * r;
        if (this.free(x, y) && this.groundAt(x, y) === 'grass' && !this.frogs.some((f) => f.state !== 'gone' && dist(f.jump?.toX ?? f.x, f.jump?.toY ?? f.y, x, y) < 20)) {
          return [Math.round(x), Math.round(y)];
        }
      }
    }
    return [spawn.x - 40, spawn.y + 8];
  }

  frog(id: number): Frog | undefined { return this.frogs.find((f) => f.id === id); }

  /** "Send my frog home" (MP-07): wave, then a leap into the pond. */
  leave(id: number) {
    const f = this.frog(id);
    if (!f || f.state === 'gone' || f.state === 'leave') return;
    if (f.state === 'carried') return; // let the stork finish first
    this.dropStorkTarget(f);
    this.setState(f, 'leave', 'leave');
    f.jump = null; f.tongue = null;
  }

  /** Controller disconnected (MP-06): the frog falls asleep where it is. */
  disconnect(id: number) {
    const f = this.frog(id);
    if (!f || f.state === 'gone') return;
    f.connected = false;
    f.sleepReason = 'disconnected';
    if (['idle', 'crouch', 'gulp', 'high-five', 'boing', 'tongue'].includes(f.state)) this.setState(f, 'sleep', 'sleep');
  }

  /** Controller came back (or another controller took over the sleeping frog). */
  reconnect(id: number) {
    const f = this.frog(id);
    if (!f || f.state === 'gone') return;
    f.connected = true;
    f.sleepReason = null;
    f.idleT = 0;
    f.meT = T.meRingTicks;
    if (f.state === 'sleep') { this.setState(f, 'idle', 'idle'); this.sfx('sfx-wake', f.x); }
  }

  /** Switch to the next free player slot (MP-05). */
  changePlayer(id: number) {
    const f = this.frog(id);
    if (!f) return;
    const taken = new Set(this.frogs.filter((o) => o !== f && o.state !== 'gone').map((o) => o.player));
    for (let k = 1; k <= 4; k++) {
      const p = ((f.player + k) % 4) as 0 | 1 | 2 | 3;
      if (!taken.has(p)) { f.player = p; f.meT = T.meRingTicks; this.emit({ type: 'join', frogId: f.id, player: p }); return; }
    }
  }

  private setState(f: Frog, state: Frog['state'], anim: string) {
    f.state = state; f.stateT = 0;
    if (f.anim !== anim) { f.anim = anim; f.animT = 0; }
  }

  private setAnim(f: Frog, anim: string) {
    if (f.anim !== anim) { f.anim = anim; f.animT = 0; }
  }

  private faceTo(f: Frog, dx: number, dy: number) {
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return;
    f.dirX = dx / len; f.dirY = dy / len;
    if (Math.abs(dx) > Math.abs(dy) * 1.05) { f.facing = 'S'; f.flip = dx < 0; }
    else { f.facing = dy > 0 ? 'D' : 'U'; }
  }

  // ------------------------------------------------------------------ main step

  /** Advance one tick. `inputs` maps frog id → that frog's input this tick. */
  step(inputs: Map<number, PlayerInput>) {
    this.tick++;
    this.events.length = 0;
    const playing = this.frogs.some((f) => f.state !== 'gone' && f.state !== 'sleep');
    if (playing) this.playTicks++;
    for (const f of this.frogs) this.stepFrog(f, inputs.get(f.id));
    this.separateFrogs();
    this.stepProps();
    this.stepCritters();
    this.feast.step();
    this.stork.step();
    this.frogs = this.frogs.filter((f) => f.state !== 'gone' || f.stateT < 2);
  }

  // ------------------------------------------------------------------ frogs

  private stepFrog(f: Frog, input: PlayerInput | undefined) {
    f.stateT++; f.animT++;
    if (f.meT > 0) f.meT--;
    if (f.croakT >= 0) { f.croakT++; if (f.croakT > T.croakTicks) f.croakT = -1; }
    if (f.restT > 0) f.restT--;
    if (f.stunT > 0) f.stunT--;
    const inp = f.connected && f.stunT === 0 && f.state !== 'carried' ? input : undefined;

    // Buffers (MV-06): remember presses for a moment.
    for (const k of ['leap', 'tongue', 'croak', 'hide'] as const) if (f.buffer[k] > 0) f.buffer[k]--;
    if (inp) {
      if (inp.leap) f.buffer.leap = T.inputBufferTicks;
      if (inp.tongue) f.buffer.tongue = T.inputBufferTicks;
      if (inp.croak) f.buffer.croak = T.inputBufferTicks;
      if (inp.hide) f.buffer.hide = T.inputBufferTicks;
    }
    const moving = !!inp && Math.hypot(inp.mx, inp.my) > T.deadZone;
    if (moving) f.moveHeldT++;
    else { f.moveHeldT = 0; f.holdHops = 0; f.pushingBush = false; }
    const active = moving || !!inp?.any;
    if (active) {
      if (f.idleT >= T.meIdleTicks) f.meT = T.meRingTicks; // MP-04: "that's me" after idling
      f.idleT = 0;
      f.stillT = 0;
    } else if (f.connected) f.idleT++;
    if (f.state === 'idle' || f.state === 'crouch') f.stillT++; else f.stillT = 0;
    if (inp?.me) f.meT = T.meRingTicks;
    if (inp?.select) this.changePlayer(f.id);

    // Disconnected sleepers hop home after a while (MP-06).
    if (!f.connected && f.sleepReason === 'disconnected' && f.stateT > T.disconnectSleepTicks && f.state === 'sleep') {
      this.leave(f.id);
      return;
    }
    if (!f.connected && f.state === 'idle' && f.medium !== 'water') this.setState(f, 'sleep', 'sleep');

    switch (f.state) {
      case 'join': this.stepJoin(f); break;
      case 'leave': this.stepLeave(f); break;
      case 'gone': break;
      case 'sleep':
        if (f.connected && active) { this.setState(f, 'idle', 'idle'); this.sfx('sfx-wake', f.x); }
        else if (f.stateT % 150 === 0) this.fx('fx-zzz', f.x, f.y - 14);
        break;
      case 'carried': break; // the stork moves us
      case 'dropped': this.stepJump(f); break;
      case 'hop': case 'leap-air': this.stepJump(f, inp); break;
      case 'leap-crouch':
        if (f.stateT >= T.leapCrouchTicks) this.launchLeap(f, inp);
        break;
      case 'leap-land':
        if (f.stateT >= T.leapLandTicks) this.toRest(f);
        break;
      case 'tongue': this.stepTongue(f); break;
      case 'gulp': if (f.stateT >= 15) this.toRest(f); break;
      case 'high-five': if (f.stateT >= 20) this.toRest(f); break;
      case 'boing': if (f.stateT >= T.boingTicks) this.toRest(f); break;
      case 'dive':
        if (f.stateT >= T.diveAnimTicks) { this.setState(f, 'underwater', 'underwater'); f.hidden = true; }
        break;
      case 'underwater':
        if (f.stateT >= T.diveTicks) { this.setState(f, 'surface', 'surface'); this.sfx('sfx-surface', f.x); this.fx('fx-ripple', f.x, f.y); }
        else if (f.stateT % 30 === 0) this.fx('fx-bubble', f.x + this.rnd.int(-3, 3), f.y - 4);
        break;
      case 'surface': if (f.stateT >= T.surfaceAnimTicks) this.toRest(f); break;
      case 'crouch':
        if (moving || f.buffer.leap || f.buffer.tongue) { this.toRest(f); this.actFromRest(f, inp, moving); }
        else if (f.buffer.hide && f.stateT > 4) { f.buffer.hide = 0; this.toRest(f); }
        else if (f.buffer.croak) this.tryCroak(f);
        break;
      case 'idle':
        this.actFromRest(f, inp, moving);
        break;
    }
    this.updateHidden(f);
    // Idle animations (MP-09).
    if (f.state === 'idle' && f.medium !== 'water') {
      if (f.connected && f.idleT > T.idleNapTicks) { this.setState(f, 'sleep', 'sleep'); f.sleepReason = 'nap'; }
      else if (f.idleT > T.idleSitTicks && f.idleT % 150 === 0) this.faceTo(f, this.rnd.range(-1, 1), this.rnd.range(-1, 1));
    }
    if (f.state === 'sleep' && f.sleepReason === 'nap' && f.connected && active) { this.setState(f, 'idle', 'idle'); f.sleepReason = null; }
  }

  private updateHidden(f: Frog) {
    f.inTallGrass = f.medium === 'land' && this.isTallGrass(f.x, f.y);
    f.hidden = f.state === 'underwater' || f.state === 'dive' || (f.state === 'crouch' && f.inTallGrass);
  }

  /** Back to the resting state for the current medium. */
  private toRest(f: Frog) {
    f.jump = null;
    f.tongue = null;
    this.setState(f, 'idle', f.medium === 'water' ? 'swim' : 'idle');
  }

  /** Idle/swimming/on a pad: decide what to do next. */
  private actFromRest(f: Frog, inp: PlayerInput | undefined, moving: boolean) {
    if (f.medium === 'water' && f.anim !== 'swim' && f.state === 'idle') this.setAnim(f, 'swim');
    if (f.medium !== 'water' && f.anim === 'swim') this.setAnim(f, 'idle');
    if (f.buffer.croak) this.tryCroak(f);
    if (f.buffer.leap) { f.buffer.leap = 0; this.startLeap(f, inp); return; }
    if (f.buffer.tongue) { f.buffer.tongue = 0; this.startTongue(f, inp); return; }
    if (f.buffer.hide) {
      f.buffer.hide = 0;
      if (f.medium === 'water') { this.setState(f, 'dive', 'dive'); this.sfx('sfx-dive', f.x); this.fx('fx-splash-s', f.x, f.y); }
      else { this.setState(f, 'crouch', 'crouch'); this.sfx('sfx-crouch', f.x); if (f.inTallGrass) this.rustle(f.x, f.y); }
      return;
    }
    if (!inp || !moving) return;
    this.faceTo(f, inp.mx, inp.my);
    if (f.medium === 'water') this.swim(f, inp);
    else if (f.restT === 0 && (f.holdHops === 0 || f.moveHeldT >= T.hopRepeatDelay)) {
      // One hop per flick; repeating hops only once the direction is held (hop repeat delay).
      f.holdHops++;
      this.startHop(f, inp.mx, inp.my);
    }
  }

  // ---- hop (MV-01)

  private startHop(f: Frog, dx: number, dy: number) {
    const len = Math.hypot(dx, dy);
    const ux = dx / len, uy = dy / len;
    let target: [number, number] | null = null;
    for (const d of [T.hopDistance, 12, 8, 4]) {
      const tx = f.x + ux * d, ty = f.y + uy * d;
      if (this.free(tx, ty) && this.pathFree(f.x, f.y, tx, ty, false)) { target = [tx, ty]; break; }
    }
    if (!target) {
      // Blocked: a little bump in place; bushes shake.
      // Bushes shake (and rustle) once per push, at most every couple of seconds per bush.
      const probe = this.propAt(f.x + ux * 12, f.y + uy * 12, ['bush']);
      if (probe && this.tick >= (this.bushQuietUntil.get(probe.id) ?? 0) && f.restT === 0 && !f.pushingBush) {
        this.playProp(probe, 'shake', 10);
        this.sfx('sfx-bush', probe.x);
        this.bushQuietUntil.set(probe.id, this.tick + T.bushShakeCooldown);
      }
      f.pushingBush = true;
      f.restT = 10;
      return;
    }
    f.pushingBush = false;
    f.jump = { fromX: f.x, fromY: f.y, toX: target[0], toY: target[1], t: 0, dur: T.hopTicks, height: T.hopHeight, kind: 'hop' };
    if (f.medium === 'pad') this.leavePad(f);
    this.setState(f, 'hop', 'hop');
    this.sfx('sfx-hop', f.x);
  }

  /** Straight path check (sampled every 2 px). Mid-air leaps ignore low obstacles. */
  private pathFree(x0: number, y0: number, x1: number, y1: number, air: boolean): boolean {
    const n = Math.max(1, Math.ceil(dist(x0, y0, x1, y1) / 2));
    for (let i = 1; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      const [tx, ty] = this.tileAt(x, y);
      if (!this.inBounds(x, y) || this.map.blocked[ty]?.[tx]) return false;
      if (!air && !this.free(x, y)) return false;
      if (air) {
        for (const p of this.map.props) {
          if (p.solid !== 'block' || p.rx === 0) continue;
          const dx = (x - p.x) / (p.rx + 2), dy = (y - p.y) / (p.ry + 2);
          if (dx * dx + dy * dy < 1) return false;
        }
      }
    }
    return true;
  }

  // ---- leap (MV-03)

  private startLeap(f: Frog, inp: PlayerInput | undefined) {
    if (inp && Math.hypot(inp.mx, inp.my) > T.deadZone) this.faceTo(f, inp.mx, inp.my);
    if (f.medium === 'water') { this.launchLeap(f, inp); return; }
    this.setState(f, 'leap-crouch', 'leap-crouch');
  }

  private launchLeap(f: Frog, inp: PlayerInput | undefined, kind: Jump['kind'] = 'leap') {
    if (inp && Math.hypot(inp.mx, inp.my) > T.deadZone) this.faceTo(f, inp.mx, inp.my);
    const distance = kind === 'mushroom' ? T.mushroomLeapDistance : T.leapDistance;
    let best: [number, number] | null = null;
    for (let d = distance; d >= 8; d -= 4) {
      const tx = f.x + f.dirX * d, ty = f.y + f.dirY * d;
      if (!this.pathFree(f.x, f.y, tx, ty, true) || !this.free(tx, ty)) continue;
      // From the water, only land on a pad or the shore (AC-12).
      if (f.medium === 'water' && this.groundAt(tx, ty) === 'water' && !this.padAt(tx, ty)) continue;
      best = [tx, ty];
      break;
    }
    if (!best) {
      if (f.medium === 'water') {
        // Splashy jump in place.
        f.jump = { fromX: f.x, fromY: f.y, toX: f.x, toY: f.y, t: 0, dur: 16, height: 8, kind: 'splash' };
        this.setState(f, 'leap-air', 'leap-air');
        this.fx('fx-splash-s', f.x, f.y);
        this.sfx('sfx-splash-out', f.x);
        return;
      }
      best = [f.x, f.y];
    }
    if (f.medium === 'pad') this.leavePad(f);
    if (f.medium === 'water') { this.fx('fx-splash-s', f.x, f.y); this.sfx('sfx-splash-out', f.x); }
    const dur = kind === 'mushroom' ? T.mushroomLeapTicks : T.leapAirTicks;
    const height = kind === 'mushroom' ? T.mushroomLeapHeight : T.leapHeight;
    f.jump = { fromX: f.x, fromY: f.y, toX: best[0], toY: best[1], t: 0, dur, height, kind };
    this.setState(f, 'leap-air', 'leap-air');
    this.sfx(kind === 'mushroom' ? 'sfx-mushroom' : 'sfx-leap', f.x);
  }

  // ---- jumps in flight

  private stepJump(f: Frog, inp?: PlayerInput) {
    const j = f.jump;
    if (!j) { this.toRest(f); return; }
    j.t++;
    const p = Math.min(1, j.t / j.dur);
    f.x = j.fromX + (j.toX - j.fromX) * p;
    f.y = j.fromY + (j.toY - j.fromY) * p;
    f.z = 4 * j.height * p * (1 - p);
    if (p < 1) return;
    f.z = 0;
    f.jump = null;
    this.land(f, j, inp);
  }

  private land(f: Frog, j: Jump, inp?: PlayerInput) {
    const ground = this.groundAt(f.x, f.y);
    const pad = this.padAt(f.x, f.y);
    const big = j.kind !== 'hop';

    // Boing (AC-15): landing a leap on a friend.
    if ((j.kind === 'leap' || j.kind === 'mushroom') && this.settings.bumping) {
      const under = this.frogs.find((o) => o !== f && o.state !== 'gone' && o.state !== 'carried' && o.z < 2 && dist(o.x, o.y, f.x, f.y) < T.frogRadius * 1.8);
      if (under) {
        this.setState(under, 'boing', 'boing');
        under.jump = null;
        this.sfx('sfx-boing', f.x);
        this.emit({ type: 'rumble', frogId: under.id, strength: 0.4, ms: 120 });
        this.emit({ type: 'rumble', frogId: f.id, strength: 0.3, ms: 80 });
        // Free extra hop for the jumper, away from the friend.
        const ax = f.x - under.x || f.dirX, ay = f.y - under.y || f.dirY;
        const len = Math.hypot(ax, ay) || 1;
        for (const d of [20, 14, 8]) {
          const tx = f.x + (ax / len) * d, ty = f.y + (ay / len) * d;
          if (this.free(tx, ty) && this.groundAt(tx, ty) !== null) {
            f.jump = { fromX: f.x, fromY: f.y, toX: tx, toY: ty, t: 0, dur: 14, height: 9, kind: 'bounce' };
            this.setState(f, 'hop', 'hop');
            return;
          }
        }
      }
    }

    if (j.kind === 'leave') {
      this.fx('fx-splash-l', f.x, f.y);
      this.sfx('sfx-splash-in', f.x);
      this.setState(f, 'gone', 'swim');
      this.emit({ type: 'left', frogId: f.id, player: f.player });
      return;
    }

    if (pad) {
      f.medium = 'pad'; f.padId = pad.id;
      f.x = pad.x; f.y = pad.y;
      this.playProp(pad, 'dip');
      this.sfx('sfx-lily-pad', f.x);
      this.fx('fx-ripple', pad.x, pad.y + 2);
    } else if (ground === 'water') {
      f.medium = 'water'; f.padId = null;
      this.fx(big ? 'fx-splash-l' : 'fx-splash-s', f.x, f.y);
      this.sfx('sfx-splash-in', f.x);
    } else {
      f.medium = 'land'; f.padId = null;
      if (big) { this.fx('fx-dust', f.x, f.y); this.sfx('sfx-land', f.x); this.emit({ type: 'rumble', frogId: f.id, strength: 0.25, ms: 60 }); }
      this.natureOnLanding(f, big);
      // Mushroom bounce pad (NR-02).
      const mush = this.map.props.find((p) => p.kind === 'mushroom' && dist(p.x, p.y, f.x, f.y) < 9);
      if (mush && j.kind !== 'mushroom') {
        this.playProp(mush, 'bounce');
        this.emit({ type: 'rumble', frogId: f.id, strength: 0.4, ms: 100 });
        this.launchLeap(f, inp, 'mushroom');
        return;
      }
    }
    if (j.kind === 'drop') {
      f.stunT = Math.max(0, T.storkDropRecoverTicks - j.dur);
      this.setState(f, 'surface', 'surface');
      return;
    }
    if (j.kind === 'join') {
      this.fx('fx-dust', f.x, f.y);
      this.setState(f, 'idle', 'idle');
      return;
    }
    if (j.kind === 'leap' || j.kind === 'mushroom' || j.kind === 'splash') {
      if (f.medium === 'water') this.toRest(f);
      else this.setState(f, 'leap-land', 'leap-land');
      return;
    }
    f.restT = T.hopRestTicks;
    this.toRest(f);
  }

  private leavePad(f: Frog) {
    const pad = this.map.props.find((p) => p.id === f.padId);
    if (pad) this.playProp(pad, 'dip');
    f.padId = null;
    f.medium = 'land';
  }

  // ---- swimming (AC-10)

  private swim(f: Frog, inp: PlayerInput) {
    const len = Math.min(1, Math.hypot(inp.mx, inp.my));
    const vx = (inp.mx / (Math.hypot(inp.mx, inp.my) || 1)) * T.swimSpeed * len;
    const vy = (inp.my / (Math.hypot(inp.mx, inp.my) || 1)) * T.swimSpeed * len;
    const nx = f.x + vx, ny = f.y + vy;
    if (this.groundAt(nx, ny) === 'water' && this.free(nx, ny)) {
      f.x = nx; f.y = ny;
      if (this.tick % 20 === 0) { this.fx('fx-ripple', f.x, f.y + 2); this.sfx('sfx-swim', f.x); }
      return;
    }
    // Reached the shore: hop out so nobody gets stuck (AC-10).
    for (const d of [T.shoreHopOutDistance, 16, 12]) {
      const tx = f.x + f.dirX * d, ty = f.y + f.dirY * d;
      if (this.free(tx, ty) && this.groundAt(tx, ty) === 'grass') {
        f.jump = { fromX: f.x, fromY: f.y, toX: tx, toY: ty, t: 0, dur: 16, height: 8, kind: 'hop' };
        this.setState(f, 'hop', 'hop');
        this.fx('fx-splash-s', f.x, f.y);
        this.sfx('sfx-splash-out', f.x);
        return;
      }
    }
    // Slide along the edge.
    if (this.groundAt(f.x + vx, f.y) === 'water' && this.free(f.x + vx, f.y)) f.x += vx;
    else if (this.groundAt(f.x, f.y + vy) === 'water' && this.free(f.x, f.y + vy)) f.y += vy;
  }

  // ---- tongue (AC-01..05)

  private startTongue(f: Frog, inp: PlayerInput | undefined) {
    if (inp && Math.hypot(inp.mx, inp.my) > T.deadZone) this.faceTo(f, inp.mx, inp.my);
    const cone = Math.cos((T.tongueConeDeg * Math.PI) / 180);
    const inCone = (x: number, y: number) => {
      const dx = x - f.x, dy = y - f.y;
      const d = Math.hypot(dx, dy);
      if (d > T.tongueReach + 4 || d < 1) return Infinity;
      return (dx * f.dirX + dy * f.dirY) / d >= cone ? d : Infinity;
    };
    // Nearest bug in the cone (generous aim, AC-02).
    let best: Bug | null = null, bestD = Infinity;
    for (const b of this.bugs) { const d = inCone(b.x, b.y); if (d < bestD) { bestD = d; best = b; } }
    let tx = f.x + f.dirX * T.tongueReach, ty = f.y + f.dirY * T.tongueReach;
    if (best) { tx = best.x; ty = best.y; }
    f.tongue = { t: 0, tx, ty, bugId: best?.id ?? null, caught: false };
    this.setState(f, 'tongue', 'tongue');
    this.sfx('sfx-tongue', f.x);
  }

  private stepTongue(f: Frog) {
    const t = f.tongue;
    if (!t) { this.toRest(f); return; }
    t.t++;
    const half = T.tongueTicks / 2;
    if (t.t === Math.floor(half)) this.tongueHit(f, t);
    if (t.t >= T.tongueTicks) {
      if (t.caught) {
        this.setState(f, 'gulp', 'gulp');
        f.tongue = null;
        this.sfx('sfx-gulp', f.x);
        this.fx('fx-sparkle', f.x, f.y - 12);
        this.emit({ type: 'rumble', frogId: f.id, strength: 0.15, ms: 40 });
      } else this.toRest(f);
    }
  }

  private tongueHit(f: Frog, t: NonNullable<Frog['tongue']>) {
    if (t.bugId !== null) {
      const i = this.bugs.findIndex((b) => b.id === t.bugId);
      if (i >= 0) {
        this.feast.onCatch(this.bugs[i].x, this.bugs[i].y);
        this.bugs.splice(i, 1);
        t.caught = true;
        this.bugRespawnAt.push(this.tick + T.bugRespawnTicks);
        return;
      }
    }
    // Sticky high-five with a friend (AC-05).
    const friend = this.frogs.find((o) => o !== f && o.state !== 'gone' && o.state !== 'carried' && o.state !== 'underwater' &&
      dist(o.x, o.y, t.tx, t.ty) < 12 + T.frogRadius);
    if (friend) {
      for (const g of [f, friend]) {
        if (g === friend && !['idle', 'crouch', 'gulp'].includes(g.state)) continue;
        this.setState(g, 'high-five', 'high-five');
        g.tongue = null;
        this.fx('fx-heart', g.x, g.y - 18);
      }
      this.sfx('sfx-high-five', f.x);
      return;
    }
    // Critters react (AC-04).
    if (this.snail.state === 'crawl' && dist(this.snail.x, this.snail.y, t.tx, t.ty) < 12) this.scareSnail();
    const h = this.hedgehog;
    if (h.active && (h.state === 'walk' || h.state === 'sniff') && dist(h.x, h.y, t.tx, t.ty) < 14) this.curlHedgehog();
  }

  // ---- croak & chorus (AC-06..09)

  private tryCroak(f: Frog) {
    f.buffer.croak = 0;
    if (['carried', 'underwater', 'dive', 'sleep', 'gone', 'leave', 'join', 'dropped'].includes(f.state) || f.z > 0.5) return;
    if (this.tick - f.lastCroak < T.croakMinGap) return;
    const short = this.tick - f.lastCroak < T.croakShortWithin;
    f.lastCroak = this.tick;
    f.croakTimes = [...f.croakTimes.filter((t) => this.tick - t <= T.soloChorusWindow), this.tick];
    f.croakT = 0;
    this.emit({ type: 'croak', player: f.player, short, x: f.x });
    this.fx('fx-note', f.x + (f.flip ? -4 : 4), f.y - 18, `p${f.player + 1}`);
    // Scatter nearby bugs (AC-09).
    for (const b of this.bugs) if (dist(b.x, b.y, f.x, f.y) < 28) { b.homeX += (b.x - f.x) * 0.8; b.homeY += (b.y - f.y) * 0.8; }
    this.stork.heardCroak(f);
    this.checkChorus();
  }

  /** AC-08: every frog in play croaks within 1.5 s (or a lone frog croaks 3 times within 2 s). */
  checkChorus() {
    if (this.tick < this.chorusCooldownUntil) return;
    const active = this.activeFrogs().filter((f) => f.state !== 'sleep');
    if (active.length === 0) return;
    let chorus = false;
    if (active.length >= 2) chorus = active.every((f) => this.tick - f.lastCroak <= T.chorusWindow);
    else chorus = active[0].croakTimes.filter((t) => this.tick - t <= T.soloChorusWindow).length >= T.soloChorusCroaks;
    if (!chorus) return;
    this.chorusCooldownUntil = this.tick + T.chorusCooldown;
    this.lastChorusTick = this.tick;
    const cx = active.reduce((a, f) => a + f.x, 0) / active.length;
    const cy = active.reduce((a, f) => a + f.y, 0) / active.length;
    this.emit({ type: 'chorus', x: cx, y: cy });
    // The meadow celebrates: flowers burst open, butterflies swirl, sparkles.
    for (const p of this.map.props) if (p.kind === 'flower') this.openFlower(p, true);
    for (const b of this.butterflies) { b.state = 'swirl'; b.t = 0; b.frogId = null; }
    for (let i = 0; i < 10; i++) this.fx('fx-sparkle', cx + this.rnd.int(-40, 40), cy + this.rnd.int(-30, 10));
    this.stork.chorus();
  }

  // ---- join / leave animations

  private stepJoin(f: Frog) {
    if (!f.jump) { this.toRest(f); return; }
    this.stepJump(f);
  }

  private stepLeave(f: Frog) {
    if (f.jump) { this.stepJump(f); return; }
    if (f.stateT === T.leaveTicks) {
      // Leap home into the pond.
      const { spawn } = this.map;
      const d = dist(f.x, f.y, spawn.x, spawn.y);
      if (f.medium === 'pad') this.leavePad(f);
      f.jump = { fromX: f.x, fromY: f.y, toX: spawn.x, toY: spawn.y, t: 0, dur: Math.max(20, Math.min(60, Math.round(d / 3))), height: Math.min(40, 10 + d / 6), kind: 'leave' };
      this.setAnim(f, 'leap-air');
      this.sfx('sfx-leave', f.x);
    }
  }

  // ---- bumping (AC-14)

  private separateFrogs() {
    if (!this.settings.bumping) return;
    const grounded = this.frogs.filter((f) => f.z < 1 && !['gone', 'carried', 'join', 'leave', 'underwater', 'dive', 'dropped'].includes(f.state));
    for (let i = 0; i < grounded.length; i++) for (let k = i + 1; k < grounded.length; k++) {
      const a = grounded[i], b = grounded[k];
      if (a.medium === 'pad' || b.medium === 'pad') continue;
      const d = dist(a.x, a.y, b.x, b.y);
      const min = T.frogRadius * 2;
      if (d >= min) continue;
      const nx = d > 0.01 ? (a.x - b.x) / d : 1, ny = d > 0.01 ? (a.y - b.y) / d : 0;
      const push = (min - d) * T.pushStrength;
      const tryMove = (f: Frog, sx: number) => {
        const x = f.x + nx * push * sx, y = f.y + ny * push * sx;
        const ok = f.medium === 'water' ? this.groundAt(x, y) === 'water' : this.free(x, y) && this.groundAt(x, y) === 'grass';
        if (ok && f.state !== 'hop' && f.state !== 'leap-air') { f.x = x; f.y = y; }
      };
      tryMove(a, 1); tryMove(b, -1);
    }
  }

  // ------------------------------------------------------------------ nature (NR)

  private natureOnLanding(f: Frog, big: boolean) {
    for (const p of this.map.props) {
      const d = dist(p.x, p.y, f.x, f.y);
      if (p.kind === 'flower' && d < T.flowerOpenRadius) this.openFlower(p);
      else if (p.kind === 'dandelion' && d < 10) {
        const st = this.propState.get(p.id)!;
        if (st.anim === 'still') {
          this.playProp(p, 'puff', T.dandelionRegrow);
          this.sfx('sfx-dandelion', p.x);
          for (let i = 0; i < 5; i++) this.fx('fx-seed', p.x + this.rnd.int(-3, 3), p.y - 8 - this.rnd.int(0, 4));
        }
      }
    }
    if (this.isTallGrass(f.x, f.y)) this.rustle(f.x, f.y);
    // Critters react to frogs landing next to them.
    if (dist(this.snail.x, this.snail.y, f.x, f.y) < 12 && this.snail.state === 'crawl') this.scareSnail();
    const h = this.hedgehog;
    if (h.active && dist(h.x, h.y, f.x, f.y) < (big ? 16 : 12) && (h.state === 'walk' || h.state === 'sniff')) this.curlHedgehog();
  }

  private openFlower(p: Prop, celebrate = false) {
    const st = this.propState.get(p.id)!;
    const stay = this.rnd.int(T.flowerStayOpen[0], T.flowerStayOpen[1]);
    if (!st.open) {
      st.open = true; st.anim = 'open'; st.animT = 0;
      if (!celebrate) { this.sfx('sfx-flower-open', p.x); this.fx('fx-sparkle', p.x, p.y - 8); }
      this.fx('fx-pollen', p.x, p.y - 6);
    }
    st.timer = stay;
  }

  private rustle(x: number, y: number) {
    const p = this.map.props.find((q) => q.kind === 'tall-grass' && Math.abs(q.x - x) < 9 && Math.abs(q.y - 3 - y) < 12);
    if (p) { const st = this.propState.get(p.id)!; if (st.anim !== 'rustle') { this.playProp(p, 'rustle', T.rustleTicks); this.sfx('sfx-grass-rustle', x); } }
  }

  private stepProps() {
    for (const p of this.map.props) {
      const st = this.propState.get(p.id)!;
      st.animT++;
      if (st.timer > 0 && --st.timer === 0) {
        if (p.kind === 'flower' && st.open) { st.open = false; st.anim = 'close'; st.animT = 0; }
        else if (p.kind === 'dandelion') { st.anim = 'still'; st.animT = 0; }
        else if (p.kind === 'tall-grass') { st.anim = 'sway'; st.animT = 0; }
        else if (p.kind === 'bush') { st.anim = 'still'; st.animT = 0; }
      }
      if (p.kind === 'flower' && st.anim === 'close' && st.animT > 40) { st.anim = 'closed'; st.animT = 0; }
      if (p.kind === 'mushroom' && st.anim === 'bounce' && st.animT > 12) { st.anim = 'still'; st.animT = 0; }
      if (p.kind === 'lily-pad' && st.anim === 'dip' && st.animT > 18) { st.anim = 'idle'; st.animT = 0; }
    }
  }

  // ------------------------------------------------------------------ critters (CR)

  private initCritters() {
    this.populate();
    const water = this.waterPoints();
    for (let i = 0; i < T.dragonflies; i++) {
      const [x, y] = this.rnd.pick(water);
      this.dragonflies.push({ id: this.nextId++, x, y, z: 14, tx: x, ty: y, hoverT: 0, flip: false });
    }
    const [sx, sy] = MEADOW_OBJECTS.snailPath[0];
    this.snail = { x: sx, y: sy, dir: 1, seg: 0, state: 'crawl', t: 0 };
    this.hedgehog = { active: false, x: 0, y: 0, dir: 1, state: 'walk', t: 0, sniffed: new Set(), nextAt: this.rnd.int(T.hedgehogEvery[0] / 2, T.hedgehogEvery[1] / 2) };
    this.fishAt = this.rnd.int(T.fishEvery[0], T.fishEvery[1]);
  }

  /** Bugs and butterflies for the current map; also moves the ones left outside a smaller map back in. */
  private populate() {
    const { width, height } = this.map;
    const inX = (x: number) => Math.max(12, Math.min(width - 12, x));
    const inY = (y: number) => Math.max(24, Math.min(height - 8, y));
    // Bug homes: around the pond and the flowers (CR-01).
    this.bugHomes = this.map.props.filter((p) => p.kind === 'flower' || p.kind === 'reeds' || p.kind === 'lily-pad').map((p) => [p.x, p.y - 4]);
    if (this.bugHomes.length === 0) this.bugHomes.push([width / 2, height / 2]);
    if (!this.feast.active && this.bugs.length > this.bugsMax) this.bugs.length = this.bugsMax;
    for (const b of this.bugs) { b.x = inX(b.x); b.y = inY(b.y); b.homeX = inX(b.homeX); b.homeY = inY(b.homeY); }
    while (this.bugs.length < Math.round(T.bugsStart * this.areaScale)) this.spawnBug();

    const flowers = this.map.props.filter((p) => p.kind === 'flower');
    const variants = ['yellow', 'pink', 'lilac'] as const;
    const n = Math.round(T.butterflies * this.areaScale);
    if (this.butterflies.length > n) this.butterflies.length = n;
    for (const b of this.butterflies) { b.x = inX(b.x); b.y = inY(b.y); b.tx = inX(b.tx); b.ty = inY(b.ty); }
    for (let i = this.butterflies.length; i < n; i++) {
      // The first few start on the first flowers; extra ones spread over the whole meadow.
      const fl = i < T.butterflies ? flowers[i % Math.max(1, flowers.length)] : this.rnd.pick(flowers);
      this.butterflies.push({ id: this.nextId++, variant: variants[i % 3], x: fl?.x ?? 100, y: fl?.y ?? 100, z: 10, tx: fl?.x ?? 100, ty: fl?.y ?? 100, state: 'fly', t: this.rnd.int(0, 200), frogId: null });
    }
  }

  /** Centres of open-water tiles (no pads). */
  waterPoints(): [number, number][] {
    return (this.water ??= this.findWater());
  }

  private findWater(): [number, number][] {
    const pts: [number, number][] = [];
    for (let ty = 0; ty < this.map.rows; ty++) for (let tx = 0; tx < this.map.cols; tx++) {
      if (this.map.ground[ty][tx] !== 'water') continue;
      const x = tx * T.tile + 8, y = ty * T.tile + 8;
      if (!this.padAt(x, y)) pts.push([x, y]);
    }
    return pts;
  }

  private spawnBug() {
    const [hx, hy] = this.rnd.pick(this.bugHomes);
    const x = hx + this.rnd.int(-10, 10), y = hy + this.rnd.int(-8, 8);
    this.bugs.push({ id: this.nextId++, kind: this.rnd.chance(0.6) ? 'fly' : 'gnat', x, y, z: this.rnd.int(7, 13), homeX: x, homeY: y, phase: this.rnd.range(0, Math.PI * 2) });
  }

  /** Extra bugs near a point (Fly Feast swarms). */
  spawnBugNear(x: number, y: number) {
    x = Math.max(16, Math.min(this.map.width - 16, x));
    y = Math.max(32, Math.min(this.map.height - 16, y));
    this.bugs.push({ id: this.nextId++, kind: this.rnd.chance(0.6) ? 'fly' : 'gnat', x, y, z: this.rnd.int(7, 13), homeX: x, homeY: y, phase: this.rnd.range(0, Math.PI * 2) });
  }

  private scareSnail() {
    this.snail.state = 'hide'; this.snail.t = 0;
    this.sfx('sfx-snail', this.snail.x);
  }

  private curlHedgehog() {
    this.hedgehog.state = 'curl'; this.hedgehog.t = 0;
    this.sfx('sfx-hedgehog', this.hedgehog.x);
  }

  private stepCritters() {
    const t = this.tick;
    // Bugs drift around their homes; keep 6–12 (CR-01).
    for (const b of this.bugs) {
      // Calm, lazy drifting (fast jitter was too hard to follow).
      b.phase += T.bugDrift;
      const tx = b.homeX + Math.sin(b.phase * 1.3) * 9 + Math.sin(b.phase * 2.1) * 2;
      const ty = b.homeY + Math.cos(b.phase * 1.7) * 6 + Math.sin(b.phase * 1.9) * 1.5;
      b.x += (tx - b.x) * 0.04; b.y += (ty - b.y) * 0.04;
      b.z = 9 + Math.sin(b.phase * 1.5) * 2.5;
      // Slowly return towards a home that a croak scattered them from.
      b.homeX = Math.max(12, Math.min(this.map.width - 12, b.homeX));
      b.homeY = Math.max(24, Math.min(this.map.height - 8, b.homeY));
    }
    this.bugRespawnAt = this.bugRespawnAt.filter((at) => {
      if (at > t) return true;
      if (this.bugs.length < this.bugsMax) this.spawnBug();
      return false;
    });
    while (this.bugs.length < this.bugsMin && this.bugRespawnAt.length === 0) this.spawnBug();

    // Butterflies (CR-02): flower to flower; land on still frogs.
    const flowers = this.map.props.filter((p) => p.kind === 'flower');
    for (const b of this.butterflies) {
      b.t++;
      if (b.state === 'swirl') {
        const cx = this.map.width / 2, cy = this.map.height / 2;
        const a = b.t * 0.06 + b.id;
        b.x += (cx + Math.cos(a) * 60 - b.x) * 0.05; b.y += (cy + Math.sin(a) * 30 - b.y) * 0.05; b.z = 16;
        if (b.t > 180) { b.state = 'fly'; b.t = 0; }
        continue;
      }
      if (b.state === 'on-frog') {
        const f = this.frogs.find((x) => x.id === b.frogId);
        if (!f || f.state !== 'idle' && f.state !== 'crouch' || f.stillT === 0) { b.state = 'fly'; b.t = 0; b.frogId = null; b.z = 10; }
        else { b.x = f.x; b.y = f.y; b.z = 13; }
        continue;
      }
      if (b.state === 'rest') { if (b.t > 160) { b.state = 'fly'; b.t = 0; } continue; }
      const still = this.frogs.find((f) => (f.state === 'idle' || f.state === 'crouch') && f.medium === 'land' && f.stillT > T.butterflyLandAfterStill &&
        !this.butterflies.some((o) => o.frogId === f.id) && dist(f.x, f.y, b.x, b.y) < 90);
      if (still) { b.tx = still.x; b.ty = still.y; if (dist(b.x, b.y, still.x, still.y) < 3) { b.state = 'on-frog'; b.frogId = still.id; continue; } }
      else if (dist(b.x, b.y, b.tx, b.ty) < 3 && flowers.length) {
        if (b.t > 60 && this.rnd.chance(0.3)) { b.state = 'rest'; b.t = 0; b.z = 2; continue; }
        const fl = this.rnd.pick(flowers); b.tx = fl.x; b.ty = fl.y - 2; b.t = 0;
      }
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy) || 1;
      b.x += (dx / d) * T.butterflySpeed + Math.sin(b.t * 0.07) * 0.12;
      b.y += (dy / d) * T.butterflySpeed + Math.cos(b.t * 0.06) * 0.12;
      b.z = 8 + Math.sin(b.t * 0.06) * 3;
    }

    // Dragonflies (CR-03): dart over the pond, hover.
    const water = this.waterPoints();
    for (const d of this.dragonflies) {
      // Hovering: a slow, gentle bob (about one every 1.4 s).
      if (d.hoverT > 0) { d.hoverT--; d.z = 14 + Math.sin(t * T.dragonflyBob) * 1; continue; }
      const dx = d.tx - d.x, dy = d.ty - d.y, len = Math.hypot(dx, dy);
      if (len < 2) { d.hoverT = this.rnd.int(T.dragonflyHover[0], T.dragonflyHover[1]); const [x, y] = this.rnd.pick(water); d.tx = x + this.rnd.int(-6, 6); d.ty = y; continue; }
      d.x += (dx / len) * T.dragonflySpeed; d.y += (dy / len) * T.dragonflySpeed; d.flip = dx < 0;
    }

    // Snail (CR-04).
    const sn = this.snail;
    sn.t++;
    if (sn.state === 'crawl') {
      const path = MEADOW_OBJECTS.snailPath;
      const next = sn.dir === 1 ? sn.seg + 1 : sn.seg;
      const tgt = path[Math.max(0, Math.min(path.length - 1, next))];
      const dx = tgt[0] - sn.x, dy = tgt[1] - sn.y, len = Math.hypot(dx, dy);
      if (len < 0.5) {
        sn.seg += sn.dir;
        if (sn.seg >= path.length - 1) { sn.seg = path.length - 1; sn.dir = -1; }
        if (sn.seg <= 0 && sn.dir === -1) { sn.seg = 0; sn.dir = 1; }
        if (sn.dir === -1) sn.seg = Math.max(0, sn.seg - 1);
      } else { sn.x += (dx / len) * 0.05; sn.y += (dy / len) * 0.05; }
      if (t % 150 === 0) this.fx('fx-sparkle', sn.x - sn.dir * 5, sn.y - 1, 'trail');
    } else if (sn.state === 'hide' && sn.t > 15) { sn.state = 'shell'; sn.t = 0; }
    else if (sn.state === 'shell' && sn.t > T.critterHideTicks) { sn.state = 'emerge'; sn.t = 0; }
    else if (sn.state === 'emerge' && sn.t > 21) { sn.state = 'crawl'; sn.t = 0; }
    for (const f of this.frogs) if (sn.state === 'crawl' && f.z < 1 && f.state === 'hop' && dist(f.x, f.y, sn.x, sn.y) < 8) this.scareSnail();

    // Hedgehog (CR-05): sometimes waddles across.
    const h = this.hedgehog;
    if (!h.active) {
      if (this.playTicks >= h.nextAt && this.frogs.length) {
        const [ax, ay] = MEADOW_OBJECTS.hedgehogPath[0], [bx, by] = this.pinRight(MEADOW_OBJECTS.hedgehogPath[1]);
        const fromLeft = this.rnd.chance(0.5);
        h.active = true; h.state = 'walk'; h.t = 0; h.sniffed = new Set();
        h.dir = fromLeft ? 1 : -1;
        h.x = fromLeft ? ax : bx; h.y = fromLeft ? ay : by;
      }
    } else {
      h.t++;
      if (h.state === 'walk') {
        const [ax, ay] = MEADOW_OBJECTS.hedgehogPath[0], [bx, by] = this.pinRight(MEADOW_OBJECTS.hedgehogPath[1]);
        const ty = h.dir === 1 ? by : ay;
        h.x += h.dir * 0.3; h.y += (ty - h.y) * 0.002;
        const near = this.frogs.find((f) => f.state !== 'gone' && !h.sniffed.has(f.id) && dist(f.x, f.y, h.x, h.y) < 22);
        if (near) { h.state = 'sniff'; h.t = 0; h.sniffed.add(near.id); }
        if (h.x < ax - 4 || h.x > bx + 4) { h.active = false; h.nextAt = this.playTicks + this.rnd.int(T.hedgehogEvery[0], T.hedgehogEvery[1]); }
      } else if (h.state === 'sniff' && h.t > 30) { h.state = 'walk'; h.t = 0; }
      else if (h.state === 'curl' && h.t > 15) { h.state = 'ball'; h.t = 0; }
      else if (h.state === 'ball' && h.t > T.critterHideTicks) { h.state = 'uncurl'; h.t = 0; }
      else if (h.state === 'uncurl' && h.t > 21) { h.state = 'walk'; h.t = 0; }
      for (const f of this.frogs) if ((h.state === 'walk' || h.state === 'sniff') && f.z < 1 && (f.state === 'hop') && dist(f.x, f.y, h.x, h.y) < 9) this.curlHedgehog();
    }

    // Fish (CR-06).
    if (this.fish) { this.fish.t++; if (this.fish.t > 24) this.fish = null; }
    else if (t >= this.fishAt) {
      const [x, y] = this.rnd.pick(water);
      this.fish = { x, y, t: 0, flip: this.rnd.chance(0.5) };
      this.fx('fx-splash-s', x, y);
      this.sfx('sfx-fish', x);
      this.fishAt = t + this.rnd.int(T.fishEvery[0], T.fishEvery[1]);
    }
  }

  // ------------------------------------------------------------------ stork hooks

  /** Release a frog the stork was holding (used when a player leaves). */
  private dropStorkTarget(f: Frog) {
    if (this.stork.s.carrying === f.id) this.stork.letGo();
  }

  /** Throw a frog in an arc into the nearest water (stork drop, SK-04/SK-09). */
  dropIntoPond(f: Frog, fromX: number, fromY: number, fromZ: number) {
    const pts = this.waterPoints();
    let best = pts[0], bd = Infinity;
    for (const p of pts) { const d = dist(p[0], p[1], fromX, fromY); if (d < bd) { bd = d; best = p; } }
    f.x = fromX; f.y = fromY; f.z = fromZ;
    f.jump = { fromX, fromY, toX: best[0], toY: best[1], t: 0, dur: Math.max(16, Math.min(50, Math.round(bd / 2.5))), height: fromZ + 10, kind: 'drop' };
    this.setState(f, 'dropped', 'carried');
    f.medium = 'water';
  }

  setFrogState(f: Frog, state: Frog['state'], anim: string) { this.setState(f, state, anim); }
}
