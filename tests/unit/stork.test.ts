import { describe, expect, it } from 'vitest';
import { T } from '../../src/sim/tuning.ts';
import { run, worldWith } from './helpers.ts';

describe('stork schedule (SK-01, SK-06, D20)', () => {
  it('gentle start: first 3 sessions, one visit not before ~8 minutes', () => {
    const w = worldWith(1, { previousSessions: 0 });
    expect(w.stork.gentle).toBe(true);
    expect(w.stork.nextVisitAt).toBe(T.storkGentleDelay);
    w.stork.startVisit();
    expect(w.stork.nextVisitAt).toBe(Infinity);
    w.stork.planNext();
    expect(w.stork.nextVisitAt).toBe(Infinity); // only one visit per gentle session
  });
  it('after 3 sessions: every 3–5 minutes, never in the first 2 minutes', () => {
    const w = worldWith(1, { previousSessions: 5 });
    expect(w.stork.gentle).toBe(false);
    expect(w.stork.nextVisitAt).toBeGreaterThanOrEqual(T.storkFirstDelay);
    expect(w.stork.nextVisitAt).toBeLessThanOrEqual(T.storkInterval.sometimes[1]);
  });
  it('"never" means no visits', () => {
    const w = worldWith(1, { previousSessions: 5, settings: { bumping: true, stork: 'never' } });
    expect(w.stork.nextVisitAt).toBe(Infinity);
  });
  it('a visit starts when play time reaches the plan', () => {
    const w = worldWith(1, { previousSessions: 5 });
    w.stork.nextVisitAt = w.playTicks + 5;
    run(w, 10);
    expect(w.stork.s.state).toBe('warning');
  });
});

describe('stork visit (SK-02..SK-09)', () => {
  function storkLanded(previousSessions = 5) {
    const w = worldWith(1, { previousSessions });
    w.stork.startVisit();
    run(w, T.storkWarningTicks + 400);
    return w;
  }
  it('warns, flies in and lands', () => {
    const w = storkLanded();
    expect(['look', 'walk', 'pick', 'carry', 'drop', 'one-leg']).toContain(w.stork.s.state);
    expect(w.stork.s.z).toBe(0);
  });
  it('catches a visible frog and drops it in the pond, playable again within ~3 s (SK-04)', () => {
    const w = storkLanded();
    const f = w.frogs[0];
    const s = w.stork.s;
    s.state = 'walk'; s.t = 0; s.visitT = 0; s.stayT = 99999;
    f.x = s.x + 4; f.y = s.y; f.medium = 'land'; f.state = 'idle';
    let carried = false, dropped = false;
    for (let i = 0; i < 3000 && !dropped; i++) {
      run(w, 1);
      if ((f.state as string) === 'carried') carried = true;
      const st = f.state as string;
      if (carried && (st === 'surface' || (f.medium as string) === 'water' && st === 'idle')) dropped = true;
    }
    expect(carried).toBe(true);
    expect(dropped).toBe(true);
    run(w, T.storkDropRecoverTicks + 30);
    expect(f.stunT).toBe(0);
    expect(f.medium).toBe('water');
  });
  it('cannot see frogs crouching in tall grass or diving (SK-03)', () => {
    const w = storkLanded();
    const f = w.frogs[0];
    f.x = 56; f.y = 56; f.state = 'crouch'; f.medium = 'land';
    run(w, 1, {});
    f.state = 'crouch'; f.inTallGrass = true; f.hidden = true;
    expect(w.stork.canSee(f)).toBe(false);
  });
  it('a chorus scares it away, dropping a carried frog gently (SK-09)', () => {
    const w = storkLanded();
    const f = w.frogs[0];
    const s = w.stork.s;
    s.state = 'carry'; s.carrying = f.id; f.state = 'carried';
    w.stork.chorus();
    expect(s.state).toBe('startled');
    expect(f.state).toBe('dropped');
    run(w, 400);
    expect(['fly-out', 'away']).toContain(s.state);
  });
  it('leaves after everyone stays hidden for 5 s (SK-08)', () => {
    const w = storkLanded();
    const f = w.frogs[0];
    w.stork.s.state = 'walk'; w.stork.s.carrying = null;
    f.x = 56; f.y = 56; f.medium = 'land'; f.state = 'idle'; f.stunT = 0; f.jump = null;
    run(w, 1, { hide: true });
    run(w, T.storkAllHiddenLeave + 40);
    expect(['one-leg', 'takeoff', 'fly-out', 'away']).toContain(w.stork.s.state);
  });
});
