import { describe, expect, it } from 'vitest';
import { FEAST } from '../../src/sim/flyfeast.ts';
import { MEADOW_OBJECTS } from '../../src/data/meadow.ts';
import { run, worldWith } from './helpers.ts';

describe('Fly Feast (MG-02, D23)', () => {
  it('starts when every frog sits in the mushroom ring for 2 s, fills the shared jar, ends happily', () => {
    const w = worldWith(2, { previousSessions: 9 });
    const [cx, cy] = MEADOW_OBJECTS.mushroomRing;
    w.frogs.forEach((f, i) => { f.x = cx - 6 + i * 12; f.y = cy; f.medium = 'land'; f.state = 'idle'; });
    run(w, FEAST.gatherTicks + 5);
    expect(w.feast.phase).toBe('count-in');
    run(w, FEAST.countInTicks + 2);
    expect(w.feast.phase).toBe('play');
    for (let i = 0; i < 40; i++) w.feast.onCatch(100, 100);
    expect(w.feast.level).toBe(FEAST.levels);
    run(w, FEAST.playTicks);
    expect(['end', 'idle']).toContain(w.feast.phase);
    run(w, FEAST.endTicks + 2);
    expect(w.feast.phase).toBe('idle');
  });
  it('doesn\'t start if one frog is elsewhere, and the stork waits during the feast', () => {
    const w = worldWith(2, { previousSessions: 9 });
    const [cx, cy] = MEADOW_OBJECTS.mushroomRing;
    w.frogs[0].x = cx; w.frogs[0].y = cy;
    w.frogs[1].x = 300; w.frogs[1].y = 190;
    run(w, FEAST.gatherTicks + 5);
    expect(w.feast.phase).toBe('idle');
    w.feast.phase = 'play';
    w.stork.nextVisitAt = 0;
    run(w, 5);
    expect(w.stork.s.state).toBe('away');
  });
});
