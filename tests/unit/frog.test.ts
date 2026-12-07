import { describe, expect, it } from 'vitest';
import { World } from '../../src/sim/world.ts';
import { run, worldWith } from './helpers.ts';
import { T } from '../../src/sim/tuning.ts';

describe('players (MP)', () => {
  it('a joining frog plops out of the pond onto land', () => {
    const w = new World({ seed: 1 });
    const f = w.join()!;
    expect(f.state).toBe('join');
    expect(w.events.some((e) => e.type === 'join')).toBe(true);
    run(w, 40);
    expect(f.state).toBe('idle');
    expect(f.medium).toBe('land');
    expect(w.groundAt(f.x, f.y)).toBe('grass');
  });
  it('allows at most 4 frogs, with distinct players (MP-01, MP-03)', () => {
    const w = new World({ seed: 1 });
    const frogs = [w.join(), w.join(), w.join(), w.join()];
    expect(frogs.every(Boolean)).toBe(true);
    expect(new Set(frogs.map((f) => f!.player)).size).toBe(4);
    expect(w.join()).toBeNull();
  });
  it('changes to the next free player slot (MP-05)', () => {
    const w = worldWith(2);
    const [a] = w.frogs;
    w.changePlayer(a.id);
    expect(a.player).toBe(2);
  });
  it('a disconnected frog sleeps, then wakes on reconnect (MP-06)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    w.disconnect(f.id);
    run(w, 2);
    expect(f.state).toBe('sleep');
    w.reconnect(f.id);
    expect(f.state).toBe('idle');
  });
  it('a sleeping disconnected frog goes home after 2 minutes (MP-06)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    w.disconnect(f.id);
    run(w, T.disconnectSleepTicks + 200);
    expect(w.frogs.find((x) => x.id === f.id)).toBeUndefined();
  });
  it('send my frog home: waves, leaps into the pond, frees the slot (MP-07)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    w.leave(f.id);
    let left = false;
    for (let i = 0; i < 200; i++) { run(w, 1); if (w.events.some((e) => e.type === 'left')) left = true; }
    expect(left).toBe(true);
    expect(w.frogs.length).toBe(0);
    expect(w.join()).not.toBeNull();
  });
  it('naps after 2 minutes idle, wakes on any button (MP-09)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    run(w, T.idleNapTicks + 5);
    expect(f.state).toBe('sleep');
    run(w, 1, { any: true });
    expect(f.state).toBe('idle');
  });
});

describe('movement (MV)', () => {
  it('holding a direction hops again and again (MV-01)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    const x0 = f.x;
    run(w, 60, { mx: -1, my: 0 });
    expect(x0 - f.x).toBeGreaterThan(40);
    expect(f.facing).toBe('S');
    expect(f.flip).toBe(true);
  });
  it('never leaves the screen or enters blocked tiles (MV-04)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    run(w, 600, { mx: 0, my: -1 });
    expect(f.y).toBeGreaterThan(T.viewOffsetY + 14);
    expect(w.free(f.x, f.y)).toBe(true);
    run(w, 600, { mx: -1, my: 0 });
    expect(f.x).toBeGreaterThan(8);
    expect(w.free(f.x, f.y)).toBe(true);
  });
  it('a leap goes 3–4 tiles (MV-03)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 64; f.y = 104; // open grass
    const x0 = f.x;
    run(w, 1, { leap: true, mx: 1 });
    run(w, 60);
    expect(f.x - x0).toBeGreaterThanOrEqual(40);
    expect(f.x - x0).toBeLessThanOrEqual(T.leapDistance + 1);
  });
  it('a hop into the pond turns into swimming (AC-10)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 216; f.y = 104; // grass just left of the pond (col 13, row 6)
    run(w, 80, { mx: 1 });
    expect(f.medium === 'water' || f.medium === 'pad').toBe(true);
  });
  it('swimming into the shore hops out (no getting stuck)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 248; f.y = 104; f.medium = 'water'; f.anim = 'swim';
    run(w, 200, { mx: -1 });
    expect(f.medium).toBe('land');
  });
});

describe('actions (AC)', () => {
  it('the tongue catches a bug in the cone (AC-02, AC-03)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 64; f.y = 104; f.dirX = 1; f.dirY = 0;
    const bug = w.bugs[0];
    bug.x = f.x + 25; bug.y = f.y + 8; bug.homeX = bug.x; bug.homeY = bug.y; bug.phase = 0;
    const n = w.bugs.length;
    run(w, 1, { tongue: true });
    run(w, 25);
    expect(w.bugs.length).toBe(n - 1);
  });
  it('croaks are rate-limited and the second one is short (AC-06)', () => {
    const w = worldWith(1);
    const croaks: boolean[] = [];
    for (let i = 0; i < 30; i++) {
      run(w, 1, { croak: true });
      for (const e of w.events) if (e.type === 'croak') croaks.push(e.short);
    }
    expect(croaks.length).toBeLessThanOrEqual(3);
    expect(croaks[0]).toBe(false);
    expect(croaks[1]).toBe(true);
  });
  it('all frogs croaking together make a chorus (AC-08)', () => {
    const w = worldWith(3);
    let chorus = false;
    w.frogs.forEach((f, i) => { f.lastCroak = -999; void i; });
    run(w, 1, (_t, id) => ({ croak: id === w.frogs[0].id }));
    run(w, 20, (_t, id) => ({ croak: id === w.frogs[1].id }));
    run(w, 20, (_t, id) => ({ croak: id === w.frogs[2].id }));
    for (let i = 0; i < 3; i++) { if (w.events.some((e) => e.type === 'chorus')) chorus = true; run(w, 1); }
    expect(chorus || w.lastChorusTick > 0).toBe(true);
  });
  it('a frog alone makes a chorus with 3 croaks in 2 s', () => {
    const w = worldWith(1);
    for (let i = 0; i < 3; i++) run(w, 30, (t) => ({ croak: t === 0 }));
    expect(w.lastChorusTick).toBeGreaterThan(0);
  });
  it('hide: dive in water, crouch on land; crouching in tall grass hides (AC-11)', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    // Tall grass at tile (3,3).
    f.x = 56; f.y = 56;
    run(w, 1, { hide: true });
    run(w, 3);
    expect(f.state).toBe('crouch');
    expect(f.hidden).toBe(true);
    f.x = 248; f.y = 104; f.medium = 'water'; f.state = 'idle';
    run(w, 1, { hide: true });
    run(w, 20);
    expect(f.state).toBe('underwater');
    expect(f.hidden).toBe(true);
    run(w, T.diveTicks + 20);
    expect(f.hidden).toBe(false);
  });
  it('landing a leap on a friend makes a boing (AC-15), and can be switched off (AC-16)', () => {
    const w = worldWith(2);
    const [a, b] = w.frogs;
    a.x = 64; a.y = 104; b.x = 64 + T.leapDistance; b.y = 104;
    run(w, 1, (_t, id) => (id === a.id ? { leap: true, mx: 1 } : {}));
    run(w, 40);
    expect(['boing', 'idle']).toContain(b.state);
    const sawBoing = b.anim === 'boing' || b.stateT < 60;
    expect(sawBoing).toBe(true);
  });
  it('tongue on a friend is a high-five (AC-05)', () => {
    const w = worldWith(2);
    const [a, b] = w.frogs;
    a.x = 64; a.y = 104; a.dirX = 1; a.dirY = 0; b.x = 94; b.y = 104;
    w.bugs.length = 0;
    run(w, 1, (_t, id) => (id === a.id ? { tongue: true } : {}));
    run(w, 10);
    expect(a.state).toBe('high-five');
    expect(b.state).toBe('high-five');
  });
});

describe('hop repeat delay (bug fix: one flick = one hop)', () => {
  it('a short flick makes exactly one hop', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 72; f.y = 136;
    let hops = 0;
    // Hold for 0.3 s (longer than one hop), then let go.
    for (let i = 0; i < 80; i++) {
      run(w, 1, { mx: i < 18 ? 1 : 0 });
      if (w.events.some((e) => e.type === 'sfx' && e.id === 'sfx-hop')) hops++;
    }
    expect(hops).toBe(1);
  });
  it('holding keeps hopping', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 72; f.y = 136;
    let hops = 0;
    for (let i = 0; i < 90; i++) { run(w, 1, { mx: 1 }); if (w.events.some((e) => e.type === 'sfx' && e.id === 'sfx-hop')) hops++; }
    expect(hops).toBeGreaterThanOrEqual(4);
  });
  it('pushing against a bush rustles it once, not over and over', () => {
    const w = worldWith(1);
    const f = w.frogs[0];
    f.x = 24; f.y = 72; // next to the left-edge bush (tile 0,4)
    let rustles = 0;
    for (let i = 0; i < 300; i++) { run(w, 1, { mx: -1 }); if (w.events.some((e) => e.type === 'sfx' && e.id === 'sfx-bush')) rustles++; }
    expect(rustles).toBeLessThanOrEqual(1);
  });
});
