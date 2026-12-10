/**
 * The silly stork (PRD §6.4, SK-01..SK-09, D20).
 * Schedule: gentle start for a device's first 3 sessions (≤ 1 visit, not before ~8 min of play),
 * afterwards every 3–5 min ("sometimes") or 1.5–2.5 min ("often"), never in the first 2 minutes.
 */
import { T } from './tuning.ts';
import type { Frog, Stork } from './types.ts';
import type { World } from './world.ts';
import { MEADOW_OBJECTS } from '../data/meadow.ts';

const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

export class StorkBrain {
  readonly w: World;
  s: Stork;
  /** Play-time tick at which the next visit starts (Infinity = none planned). */
  nextVisitAt = Infinity;
  visitsThisSession = 0;

  constructor(w: World) {
    this.w = w;
    this.s = {
      state: 'away', t: 0, x: MEADOW_OBJECTS.storkEntry[0], y: MEADOW_OBJECTS.storkEntry[1], z: 60, flip: true,
      targetX: 0, targetY: 0, carrying: null, drops: 0, stayT: 0, hiddenAllT: 0, visitT: 0, warnT: 0,
    };
  }

  get gentle(): boolean { return this.w.sessionNumber <= T.storkGentleSessions; }

  get present(): boolean { return this.s.state !== 'away' && this.s.state !== 'warning'; }

  onSessionStart() { this.planNext(true); }

  /** Plan the next visit (or none). */
  planNext(first = false) {
    const freq = this.w.settings.stork;
    if (freq === 'never') { this.nextVisitAt = Infinity; return; }
    if (this.gentle) {
      this.nextVisitAt = this.visitsThisSession === 0 ? T.storkGentleDelay : Infinity;
      return;
    }
    const [a, b] = T.storkInterval[freq];
    const gap = this.w.rnd.int(a, b);
    this.nextVisitAt = first ? Math.max(T.storkFirstDelay, gap) : this.w.playTicks + gap;
  }

  /** Settings changed while playing. */
  settingsChanged() {
    if (this.w.settings.stork === 'never') { this.nextVisitAt = Infinity; if (this.s.state !== 'away') this.leaveNow(); }
    else if (this.nextVisitAt === Infinity && this.w.sessionStarted && !(this.gentle && this.visitsThisSession > 0)) this.planNext();
  }

  private set(state: Stork['state']) { this.s.state = state; this.s.t = 0; }

  /** Start a visit right away (tests and debugging). */
  startVisit() {
    const s = this.s;
    this.set('warning');
    s.warnT = 0; s.visitT = 0; s.drops = 0; s.carrying = null; s.hiddenAllT = 0;
    s.stayT = this.w.rnd.int(T.storkStay[0], T.storkStay[1]);
    this.visitsThisSession++;
    this.nextVisitAt = Infinity;
    this.w.emit({ type: 'stork', phase: 'warning' });
    this.w.sfx('sfx-stork-shadow');
  }

  private frogsInPlay(): Frog[] {
    return this.w.frogs.filter((f) => f.state !== 'gone' && f.state !== 'leave');
  }

  /** Can the stork see this frog? (SK-03) */
  canSee(f: Frog): boolean {
    if (f.state === 'gone' || f.state === 'leave' || f.state === 'join' || f.state === 'carried' || f.state === 'dropped') return false;
    if (f.hidden) return false;
    if (f.medium !== 'land') return false; // it only grabs frogs on land; pads and water are safe
    if (f.z > 2) return false;
    const d = dist(f.x, f.y, this.s.x, this.s.y);
    if (f.inTallGrass) return d < T.storkStandingGrassSee;
    return d < T.storkSeeDistance;
  }

  step() {
    const w = this.w, s = this.s;
    s.t++;
    if (s.state === 'away') {
      // Never during Fly Feast; the visit waits until it's over.
      if (w.playTicks >= this.nextVisitAt && this.frogsInPlay().length > 0 && !w.feast.active) this.startVisit();
      return;
    }
    s.visitT++;
    // Nobody left to visit: leave.
    if (this.frogsInPlay().length === 0 && this.present && !['takeoff', 'fly-out', 'startled'].includes(s.state)) { this.leaveNow(); return; }

    // SK-08: everyone hidden for 5 s → the stork shrugs and leaves.
    if (s.state === 'walk' || s.state === 'look') {
      s.hiddenAllT = this.frogsInPlay().every((f) => f.hidden) ? s.hiddenAllT + 1 : 0;
      if (s.hiddenAllT > T.storkAllHiddenLeave) { this.set('one-leg'); return; }
    }
    switch (s.state) {
      case 'warning':
        s.warnT++;
        if (s.t === 1) w.sfx('sfx-stork-clack');
        if (s.t >= T.storkWarningTicks) {
          this.set('fly-in');
          [s.x, s.y] = w.pinRight(MEADOW_OBJECTS.storkEntry);
          s.z = 50; s.flip = true;
          const spot = this.landingSpot();
          s.targetX = spot[0]; s.targetY = spot[1];
          w.emit({ type: 'stork', phase: 'arrive' });
          w.sfx('sfx-stork-fly');
        }
        break;
      case 'fly-in': {
        const dx = s.targetX - s.x, dy = s.targetY - s.y, d = Math.hypot(dx, dy);
        s.flip = dx < 0;
        if (d < T.storkFlySpeed) { s.x = s.targetX; s.y = s.targetY; this.set('land'); break; }
        s.x += (dx / d) * T.storkFlySpeed; s.y += (dy / d) * T.storkFlySpeed;
        s.z = Math.max(0, Math.min(50, d * 0.25));
        break;
      }
      case 'land':
        s.z = 0;
        if (s.t >= 18) { this.set('look'); w.sfx('sfx-stork-clack'); }
        break;
      case 'look':
        if (s.t >= 48) this.set('walk');
        break;
      case 'walk': this.walk(); break;
      case 'pick':
        if (s.t === 12) {
          const f = w.frog(s.carrying ?? -1);
          if (f && this.canSee(f)) {
            w.setFrogState(f, 'carried', 'carried');
            f.jump = null; f.tongue = null;
            w.sfx('sfx-stork-pick', f.x);
            w.emit({ type: 'rumble', frogId: f.id, strength: 0.5, ms: 160 });
          } else s.carrying = null;
        }
        if (s.t >= T.storkPickTicks) {
          if (s.carrying !== null) { this.set('carry'); const p = this.shorePoint(); s.targetX = p[0]; s.targetY = p[1]; }
          else this.set('look');
        }
        break;
      case 'carry': {
        const f = w.frog(s.carrying ?? -1);
        if (!f || f.state !== 'carried') { s.carrying = null; this.set('look'); break; }
        if (this.moveToward(s.targetX, s.targetY, T.storkCarrySpeed)) this.set('drop');
        this.holdFrog(f);
        break;
      }
      case 'drop': {
        const f = w.frog(s.carrying ?? -1);
        if (f) { this.holdFrog(f); }
        if (s.t === 8) {
          if (f) { w.dropIntoPond(f, f.x, f.y, f.z); w.sfx('sfx-stork-drop', f.x); }
          s.carrying = null;
          s.drops++;
        }
        if (s.t >= 20) {
          if (s.drops >= T.storkMaxDrops || s.visitT > s.stayT) this.set('one-leg');
          else this.set('look');
        }
        break;
      }
      case 'one-leg':
        if (s.t >= 120) { this.set('takeoff'); w.sfx('sfx-stork-fly'); }
        break;
      case 'startled':
        if (s.t === 1) w.sfx('sfx-stork-startled');
        if (s.t >= T.storkStartledTicks) { this.set('takeoff'); w.sfx('sfx-stork-fly'); }
        break;
      case 'takeoff':
        if (s.t >= 18) { this.set('fly-out'); s.targetX = MEADOW_OBJECTS.storkExit[0]; s.targetY = MEADOW_OBJECTS.storkExit[1]; }
        break;
      case 'fly-out': {
        const dx = s.targetX - s.x, dy = s.targetY - s.y, d = Math.hypot(dx, dy);
        s.flip = dx < 0;
        s.x += (dx / d) * T.storkFlySpeed * 1.2; s.y += (dy / d) * T.storkFlySpeed * 1.2;
        s.z = Math.min(60, s.z + 0.8);
        if (d < 4 || s.x < -60 || s.x > w.map.width + 60) {
          this.set('away');
          w.emit({ type: 'stork', phase: 'gone' });
          this.planNext();
        }
        break;
      }
    }
  }

  private walk() {
    const w = this.w, s = this.s;
    // Leave when the visit is over (SK-05) or everyone stayed hidden for 5 s (SK-08).
    const visible = this.frogsInPlay().filter((f) => this.canSee(f));
    if (s.visitT > s.stayT) { this.set('one-leg'); return; }
    if (s.t % 30 === 0) w.sfx('sfx-stork-step', s.x);
    let target: Frog | null = null, bd = Infinity;
    for (const f of visible) { const d = dist(f.x, f.y, s.x, s.y); if (d < bd) { bd = d; target = f; } }
    if (target) {
      if (bd < T.storkPickDistance) { s.carrying = target.id; this.set('pick'); s.flip = target.x < s.x; return; }
      this.moveToward(target.x, target.y, T.storkWalkSpeed);
    } else {
      if (dist(s.x, s.y, s.targetX, s.targetY) < 3 || s.t % 400 === 0) {
        const p = this.landingSpot(); s.targetX = p[0]; s.targetY = p[1];
        if (w.rnd.chance(0.5)) { this.set('look'); return; }
      }
      this.moveToward(s.targetX, s.targetY, T.storkWalkSpeed);
    }
    if (s.t > 180 && s.t % 200 === 0) this.set('look');
  }

  /** Move on land, sliding around obstacles. Returns true when arrived. */
  private moveToward(x: number, y: number, speed: number): boolean {
    const w = this.w, s = this.s;
    const dx = x - s.x, dy = y - s.y, d = Math.hypot(dx, dy);
    if (d < speed) { s.x = x; s.y = y; return true; }
    if (Math.abs(dx) > 0.5) s.flip = dx < 0;
    const nx = s.x + (dx / d) * speed, ny = s.y + (dy / d) * speed;
    const ok = (px: number, py: number) => w.free(px, py, true) && w.groundAt(px, py) !== 'water';
    if (ok(nx, ny)) { s.x = nx; s.y = ny; }
    else if (ok(nx, s.y)) s.x = nx;
    else if (ok(s.x, ny)) s.y = ny;
    else { const p = this.landingSpot(); s.targetX = p[0]; s.targetY = p[1]; }
    return false;
  }

  private holdFrog(f: Frog) {
    f.x = this.s.x + (this.s.flip ? -14 : 14);
    f.y = this.s.y;
    f.z = 22;
  }

  /** A grass spot in the open meadow. */
  private landingSpot(): [number, number] {
    const w = this.w;
    for (let i = 0; i < 40; i++) {
      const x = w.rnd.int(60, w.map.width - 60), y = w.rnd.int(60, w.map.height - 40);
      if (w.free(x, y) && w.groundAt(x, y) === 'grass' && !w.isTallGrass(x, y)) return [x, y];
    }
    return [200, 140];
  }

  /** A grass point next to the water, nearest to the stork. */
  private shorePoint(): [number, number] {
    const w = this.w;
    let best: [number, number] = [200, 140], bd = Infinity;
    for (const [x, y] of w.waterPoints()) {
      for (const [dx, dy] of [[-16, 0], [16, 0], [0, 16], [0, -16]]) {
        const px = x + dx, py = y + dy;
        if (w.groundAt(px, py) !== 'grass' || !w.free(px, py)) continue;
        const d = dist(px, py, this.s.x, this.s.y);
        if (d < bd) { bd = d; best = [px, py]; }
      }
    }
    return best;
  }

  /** The meadow changed size (WD-07): keep the stork and where it's heading on the map. */
  mapResized() {
    const w = this.w, s = this.s;
    if (!this.present || s.state === 'takeoff' || s.state === 'fly-out') return;
    if (s.state !== 'fly-in' && !w.free(s.x, s.y, true)) [s.x, s.y] = w.nearestGrass(s.x, s.y);
    if (!w.free(s.targetX, s.targetY, true)) [s.targetX, s.targetY] = w.nearestGrass(s.targetX, s.targetY);
  }

  /** A chorus chases the stork away (SK-09). */
  chorus() {
    const s = this.s;
    if (!this.present || ['startled', 'takeoff', 'fly-out', 'fly-in'].includes(s.state)) return;
    const f = this.w.frog(s.carrying ?? -1);
    if (f && f.state === 'carried') this.w.dropIntoPond(f, f.x, f.y, f.z);
    s.carrying = null;
    this.set('startled');
    this.w.emit({ type: 'stork', phase: 'startled' });
  }

  /** A single croak nearby makes it turn its head (AC-09). */
  heardCroak(f: Frog) {
    if (this.s.state === 'walk' && dist(f.x, f.y, this.s.x, this.s.y) < 70) { this.s.flip = f.x < this.s.x; this.set('look'); }
  }

  letGo() {
    const f = this.w.frog(this.s.carrying ?? -1);
    if (f && f.state === 'carried') this.w.dropIntoPond(f, f.x, f.y, f.z);
    this.s.carrying = null;
  }

  private leaveNow() {
    this.letGo();
    if (this.s.state === 'warning') { this.set('away'); this.w.emit({ type: 'stork', phase: 'gone' }); this.planNext(); return; }
    this.set('takeoff');
    this.w.emit({ type: 'stork', phase: 'leave' });
  }
}
