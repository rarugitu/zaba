/** On-screen controls for the iPad (IN-16): the direction wheel, round buttons and pause. */
import { Pix } from '../lib/pixel.ts';
import { disc, inkEdge, stampC } from './ui-draw.ts';

const ARROW: Record<string, string[]> = {
  up: ['....#....', '...###...', '..#####..', '.#######.', '#########'],
  down: ['#########', '.#######.', '..#####..', '...###...', '....#....'],
  left: ['....#', '...##', '..###', '.####', '#####', '.####', '..###', '...##', '....#'],
  right: ['#....', '##...', '###..', '####.', '#####', '####.', '###..', '##...', '#....'],
};

/** A round, slightly raised button of diameter d: light top, shaded lower edge. */
function roundKey(size: number, d: number, pressed: boolean): Pix {
  const p = new Pix(size, size);
  const o = (size - d) / 2;
  disc(p, o, o, d, pressed ? 'orange' : 'stone-2');
  // The face sits a little higher than the base, so a shaded edge shows below it.
  const face = new Pix(size, size);
  disc(face, o + 1, o + (pressed ? 1 : 0), d - 2, pressed ? 'yellow' : 'cream');
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (face.get(x, y) !== null && p.get(x, y) !== null) p.set(x, y, face.get(x, y));
  return inkEdge(p);
}

/** The wheel: a circle cut into four quarters, each with the arrow it stands for. `lit` = the pressed quarter(s), like 'up' or 'up-left'. */
export function touchWheel(lit: string): Pix {
  const size = 66, c = (size - 1) / 2;
  const p = roundKey(size, 64, false);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = p.get(x, y);
    if (v === null || v === 'ink') continue;
    const dx = x - c, dy = y - c, ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.abs(ax - ay) < 1) { p.set(x, y, 'ink'); continue; }
    const quarter = ax > ay ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
    if (lit.split('-').includes(quarter)) p.set(x, y, v === 'stone-2' ? 'orange' : 'yellow');
  }
  for (const [dir, dx, dy] of [['up', 0, -19], ['down', 0, 19], ['left', -19, 0], ['right', 19, 0]] as const) stampC(p, ARROW[dir], c + dx, c + dy, { '#': 'ink' });
  // The hub.
  const hub = new Pix(size, size);
  disc(hub, c - 4.5, c - 4.5, 10, 'stone-1');
  inkEdge(hub);
  return p.blit(hub, 0, 0);
}

export const touchButton = (variant: string): Pix => roundKey(32, 30, variant === 'pressed');

export function touchPause(): Pix {
  const p = roundKey(24, 22, false);
  return p.rect(8, 7, 3, 9, 'ink').rect(13, 7, 3, 9, 'ink');
}
