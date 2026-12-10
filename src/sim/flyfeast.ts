/**
 * Fly Feast (PRD §5.6 MG-02, D16, D23): the first mini-game, started from inside the meadow without menus.
 * - Start: every frog in play sits inside the mushroom ring for 2 s; a jar appears on the stump; a count-in plays.
 * - Play: for one song (~90 s) bug swarms drift in; every bug any frog catches flies into the one shared jar.
 * - The jar fills in 8 visible steps; the target scales with the number of frogs, so it's always reachable.
 * - End: the jar glows, the bugs are let free, all frogs do a happy dance. No scores, no losing.
 * (The sticker for finishing arrives with the sticker album in v1.1.)
 */
import { T, s } from './tuning.ts';
import type { World } from './world.ts';
import { MEADOW_OBJECTS } from '../data/meadow.ts';

export const FEAST = {
  ringRadius: 22,
  gatherTicks: s(2),
  countInTicks: s(3),
  playTicks: s(90),
  endTicks: s(4),
  swarmEvery: s(8),
  swarmSize: 5,
  maxBugs: 22,
  levels: 7, // fill levels 0..7 (8 frames)
};

export type FeastPhase = 'idle' | 'count-in' | 'play' | 'end';

export class FlyFeast {
  readonly w: World;
  phase: FeastPhase = 'idle';
  t = 0;
  gatherT = 0;
  caught = 0;
  perLevel = 3;
  level = 0;
  /** Bugs flying into the jar: [x, y, t]. */
  flying: { x: number; y: number; t: number }[] = [];

  constructor(w: World) { this.w = w; }

  get active(): boolean { return this.phase !== 'idle'; }

  /** Where the jar stands: on the stump closest to the mushroom ring. */
  get jar(): [number, number] {
    const [cx, cy] = MEADOW_OBJECTS.mushroomRing;
    let best: [number, number] = [88, 100], bd = Infinity;
    for (const p of this.w.map.props) {
      if (p.kind !== 'stump') continue;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < bd) { bd = d; best = [p.x, p.y - 6]; }
    }
    return best;
  }

  private inRing(x: number, y: number): boolean {
    const [cx, cy] = MEADOW_OBJECTS.mushroomRing;
    return Math.hypot(x - cx, y - cy) <= FEAST.ringRadius;
  }

  step() {
    const w = this.w;
    this.t++;
    for (const b of this.flying) b.t++;
    this.flying = this.flying.filter((b) => b.t < 30);
    switch (this.phase) {
      case 'idle': {
        const frogs = w.activeFrogs().filter((f) => f.state !== 'sleep');
        const all = frogs.length > 0 && frogs.every((f) => f.medium === 'land' && f.z < 1 && this.inRing(f.x, f.y) && (f.state === 'idle' || f.state === 'crouch' || f.state === 'gulp'));
        const storkBusy = w.stork.s.state !== 'away';
        this.gatherT = all && !storkBusy ? this.gatherT + 1 : 0;
        if (this.gatherT % 20 === 1) { const [cx, cy] = MEADOW_OBJECTS.mushroomRing; w.fx('fx-sparkle', cx + w.rnd.int(-10, 10), cy - w.rnd.int(4, 16)); }
        if (this.gatherT >= FEAST.gatherTicks) this.start(frogs.length);
        break;
      }
      case 'count-in':
        if (this.t % 60 === 1) w.sfx('sfx-mushroom', this.jar[0]);
        if (this.t >= FEAST.countInTicks) { this.phase = 'play'; this.t = 0; w.emit({ type: 'feast', phase: 'play' }); this.swarm(); }
        break;
      case 'play':
        if (this.t % FEAST.swarmEvery === 0) this.swarm();
        if (this.t >= FEAST.playTicks) this.finish();
        break;
      case 'end':
        if (this.t === 1) {
          for (const f of w.activeFrogs()) if (f.state === 'idle' || f.state === 'crouch') { w.setFrogState(f, 'high-five', 'high-five'); w.fx('fx-heart', f.x, f.y - 18); }
          for (let i = 0; i < 12; i++) w.fx('fx-sparkle', this.jar[0] + w.rnd.int(-14, 14), this.jar[1] - w.rnd.int(4, 28));
        }
        if (this.t >= FEAST.endTicks) { this.phase = 'idle'; this.t = 0; this.gatherT = 0; w.emit({ type: 'feast', phase: 'done' }); }
        break;
    }
  }

  private start(frogs: number) {
    this.phase = 'count-in';
    this.t = 0;
    this.caught = 0;
    this.level = 0;
    // Target scales with the number of frogs so it's always reachable (≈ one bug every 3–4 s per frog).
    this.perLevel = Math.max(2, Math.round((frogs * 22) / FEAST.levels / 2));
    this.w.emit({ type: 'feast', phase: 'start' });
  }

  private swarm() {
    const w = this.w;
    const n = Math.min(FEAST.swarmSize, FEAST.maxBugs + (w.bugsMax - T.bugsMax) - w.bugs.length);
    for (let i = 0; i < n; i++) w.spawnBugNear(this.jar[0] + w.rnd.int(-60, 120), this.jar[1] + w.rnd.int(-30, 50));
  }

  /** A frog caught a bug: during play it flies into the jar. */
  onCatch(x: number, y: number) {
    if (this.phase !== 'play') return;
    this.caught++;
    this.flying.push({ x, y, t: 0 });
    const level = Math.min(FEAST.levels, Math.floor(this.caught / this.perLevel));
    if (level > this.level) { this.level = level; this.w.emit({ type: 'feast', phase: 'level' }); }
  }

  private finish() {
    this.phase = 'end';
    this.t = 0;
    this.w.emit({ type: 'feast', phase: 'end' });
  }
}
