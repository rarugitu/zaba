/**
 * UI art (PRD §10, Appendix B.6, B.7): panel, focus frame, controller pictures and prompts, lily-pad slots,
 * logo, icons, plus the bitmap font and app icons as extras.
 * Helpers live in ui-*.ts next to this file.
 */
import { Pix } from '../lib/pixel.ts';
import type { FrameCtx, GeneratorModule } from '../lib/types.ts';
import { frogHead, oval, PLAYER_RAMP, rrDist, shade } from './ui-draw.ts';
import { buildFont } from './ui-font.ts';
import { controller, controllerLayoutFile, keyboard, keycap, pressAny, pressKeys, prompt } from './ui-gamepad.ts';
import { touchButton, touchPause, touchWheel } from './ui-touch.ts';
import { icon } from './ui-icons.ts';
import { logo } from './ui-logo.ts';
import { appIcons } from './ui-appicon.ts';

/** ui-panel: warm cream panel with a wooden frame. 9-slice with 8 px corners; edges are uniform along their length. */
function panel(): Pix {
  const W = 24, H = 24, R = 7;
  const p = new Pix(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, 0, 0, W, H, R);
    if (d <= 0.15) continue;
    const layer = Math.floor(d);
    // Which side is this pixel nearest to? Top/left are lit, bottom/right in shade.
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    let c: string;
    if (layer <= 0) c = 'ink';
    else if (layer === 1) c = lit ? 'wood-3' : 'wood-2';
    else if (layer === 2) c = lit ? 'wood-2' : 'wood-1';
    else if (layer === 3) c = 'wood-1';
    else if (layer === 4) c = 'wood-0';
    else if (layer === 5) c = lit ? 'wood-3' : 'cream';
    else c = 'cream';
    p.set(x, y, c);
  }
  return p;
}

/** ui-focus: bright pulsing frame, transparent center. 9-slice with 8 px corners. */
function focus(ctx: FrameCtx): Pix {
  const W = 24, H = 24;
  const p = new Pix(W, H);
  const inset = ctx.frame === 0 ? 0 : 1;
  const R = 6 - inset;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rrDist(x, y, inset, inset, W - inset * 2, H - inset * 2, R);
    if (d <= 0.15) continue;
    const layer = Math.floor(d);
    const lit = Math.min(x, y) <= Math.min(W - 1 - x, H - 1 - y);
    if (layer === 0) p.set(x, y, 'ink');
    else if (layer === 1) p.set(x, y, ctx.frame === 0 ? 'white' : lit ? 'white' : 'yellow');
    else if (layer === 2) p.set(x, y, 'yellow');
    else if (layer === 3) p.set(x, y, 'ink');
  }
  // Corner sparkle on the lit frame.
  if (ctx.frame === 0) {
    p.set(3, 1, 'white').set(1, 3, 'white');
  }
  return p;
}

/** ui-slot: a lily pad seen from above; joined players sit on it as a colored frog head. */
function slot(ctx: FrameCtx): Pix {
  const p = new Pix(20, 12);
  const v = ctx.variant ?? 'empty';
  const pad = new Pix(20, 12);
  const empty = v === 'empty';
  const fill = empty ? 'grass-1' : 'grass-2';
  oval(pad, 2, 4, 16, 6, fill);
  // The notch of the lily pad, from the middle to the lower right edge.
  pad.set(12, 8, null).set(13, 8, null).set(13, 9, null).set(14, 9, null).set(12, 9, null).set(11, 9, null);
  shade(pad, fill, empty ? 'grass-2' : 'grass-3', empty ? 'grass-0' : 'grass-1');
  // Veins radiating from the middle.
  const vein = empty ? 'grass-0' : 'grass-1';
  pad.set(6, 6, vein).set(5, 7, vein).set(8, 5, vein).set(13, 6, vein).set(14, 6, vein).set(8, 8, vein);
  pad.outline('ink');
  p.blit(pad, 0, 0);
  if (empty) {
    p.set(7, 5, 'grass-3').set(6, 5, 'grass-3');
  } else if (v === 'asleep') {
    frogHead(p, 4, 1, 12, 8, ['stone-0', 'stone-1', 'stone-2'], { sleep: true });
    p.set(16, 1, 'white').set(17, 1, 'white').set(17, 2, 'white').set(16, 3, 'white').set(17, 3, 'white');
  } else {
    frogHead(p, 4, 1, 12, 8, PLAYER_RAMP[v]);
  }
  return p;
}

/** ui-full: four frog heads side by side — "the meadow is full". */
function full(): Pix {
  const p = new Pix(48, 16);
  const ids = ['p1', 'p2', 'p3', 'p4'];
  ids.forEach((id, i) => frogHead(p, 1 + i * 11 + (i > 1 ? 1 : 0), 2, 12, 12, PLAYER_RAMP[id], { blush: true }));
  return p;
}

export const module: GeneratorModule = {
  generators: {
    'ui-panel': panel,
    'ui-focus': focus,
    'ui-controller': (ctx) => controller(ctx.variant ?? 'generic'),
    'ui-keyboard': keyboard,
    'ui-prompt': (ctx) => prompt(ctx.variant ?? 'diamond', ctx.anim),
    'ui-slot': slot,
    'ui-full': full,
    'ui-press-any': (ctx) => pressAny(ctx.frame),
    'ui-press-keys': (ctx) => pressKeys(ctx.frame),
    'ui-key': () => keycap(14, 15),
    'ui-touch-wheel': (ctx) => touchWheel(ctx.variant ?? 'none'),
    'ui-touch-button': (ctx) => touchButton(ctx.variant ?? 'up'),
    'ui-touch-pause': () => touchPause(),
    logo,
    'ui-icon': (ctx) => icon(ctx.variant ?? 'resume'),
  },
  extras: {
    font: buildFont,
    appIcons,
    controllerLayout: controllerLayoutFile,
  },
};
