/**
 * Characters (PRD §7, B.1–B.2): the parametric frog, player recolors with baked hats,
 * the hats themselves, the tongue tip, and the silly stork.
 */
import { Pix } from '../lib/pixel.ts';
import { palette } from '../lib/palette.ts';
import type { FrameCtx, FrameResult, GeneratorModule } from '../lib/types.ts';
import { PLAYER_HATS, type Facing, type PlayerId } from '../../../src/assets/spec.ts';
import { drawFrog, type FrogFrame } from './characters-frog.ts';
import { POSES } from './characters-poses.ts';
import { drawHat } from './characters-hats.ts';
import { drawStork, drawStorkFly } from './characters-stork.ts';

const frogCache = new Map<string, FrogFrame>();
/** Frames where part of the baked hat would leave the frame (checked while developing). */
export const clippedHats: string[] = [];

function frogFrame(ctx: FrameCtx): FrogFrame {
  const facing: Facing = ctx.facing ?? 'D';
  const key = `${ctx.anim}|${facing}|${ctx.frame}`;
  let f = frogCache.get(key);
  if (!f) {
    const fn = POSES[ctx.anim];
    if (!fn) throw new Error(`No frog pose for animation "${ctx.anim}"`);
    f = drawFrog(facing, fn(ctx.frame, facing));
    frogCache.set(key, f);
  }
  return f;
}

const base = (ctx: FrameCtx): FrameResult => {
  const f = frogFrame(ctx);
  return { pix: f.pix.clone(), points: { ...f.points } };
};

const player = (id: PlayerId) => (ctx: FrameCtx): FrameResult => {
  const f = frogFrame(ctx);
  const facing: Facing = ctx.facing ?? 'D';
  const pix = f.pix.swap(palette.playerSwap[id]);
  if (f.hat) {
    const hat = drawHat(PLAYER_HATS[id], facing);
    const [hx, hy] = f.points.head;
    const ox = hx - 6, oy = hy - 9;
    for (let y = 0; y < hat.h; y++) for (let x = 0; x < hat.w; x++) {
      const c = hat.get(x, y);
      if (c === null) continue;
      const X = ox + x, Y = oy + y;
      if (X < 1 || Y < 1 || X >= pix.w - 1 || Y >= pix.h - 1) { clippedHats.push(`${id} ${ctx.anim}/${facing}/${ctx.frame}`); continue; }
      // The hat sits behind the eyes (D and S), so the eyes always stay visible.
      if (facing !== 'U' && f.front.has(Y * pix.w + X) && pix.get(X, Y) !== null) continue;
      pix.set(X, Y, c);
    }
  }
  return { pix, points: { ...f.points } };
};

const hat = (id: string) => (ctx: FrameCtx): Pix => drawHat(id, ctx.facing ?? 'D');

function tongueTip(): Pix {
  const p = new Pix(4, 4);
  p.stamp([
    '.pp.',
    'pwpp',
    'pppr',
    '.pr.',
  ], 0, 0, { p: 'pink', w: 'white', r: 'red' });
  return p;
}

export const module: GeneratorModule = {
  generators: {
    frog: base,
    'frog-p1': player('p1'),
    'frog-p2': player('p2'),
    'frog-p3': player('p3'),
    'frog-p4': player('p4'),
    'hat-flower': hat('hat-flower'),
    'hat-acorn': hat('hat-acorn'),
    'hat-leaf': hat('hat-leaf'),
    'hat-mushroom': hat('hat-mushroom'),
    'tongue-tip': tongueTip,
    stork: (ctx) => drawStork(ctx.anim, ctx.frame),
    'stork-fly': (ctx) => drawStorkFly(ctx.frame),
  },
};
