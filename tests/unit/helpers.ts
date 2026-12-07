import { World, type WorldOptions } from '../../src/sim/world.ts';
import { NO_INPUT, type PlayerInput } from '../../src/sim/types.ts';

export const input = (p: Partial<PlayerInput> = {}): PlayerInput => ({ ...NO_INPUT, ...p });

/** Run the world for n ticks with the same input for every frog (or a function per tick). */
export function run(w: World, n: number, inp: Partial<PlayerInput> | ((tick: number, frogId: number) => Partial<PlayerInput>) = {}) {
  for (let i = 0; i < n; i++) {
    const m = new Map<number, PlayerInput>();
    for (const f of w.frogs) m.set(f.id, input(typeof inp === 'function' ? inp(i, f.id) : inp));
    w.step(m);
  }
}

/** A world with n frogs that finished joining. */
export function worldWith(n: number, opts: WorldOptions = {}): World {
  const w = new World({ seed: 7, ...opts });
  for (let i = 0; i < n; i++) w.join();
  run(w, 40);
  return w;
}
