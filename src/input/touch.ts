/**
 * On-screen controls for tablets, iPad and Android (D38, IN-16): where they are and what a finger on them means.
 * No drawing here (see src/render/touch.ts); everything is in picture pixels.
 */
import type { Btn } from './profiles.ts';

export type Dir = 'up' | 'down' | 'left' | 'right';
export type TouchBtn = 'south' | 'west' | 'north' | 'east';

/** iPadOS Safari says it is a Mac; only the touch screen gives it away (Macs have none). */
export function isIPad(nav: { userAgent: string; maxTouchPoints?: number }): boolean {
  return /iPad/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

/** What `isTablet` looks at; the game passes the real browser in `tabletEnv`. */
export interface TabletEnv {
  userAgent: string;
  maxTouchPoints?: number;
  /** The main pointer is a finger and nothing hovers: `(pointer: coarse) and (hover: none)`. */
  fingerFirst: boolean;
  /** The screen's size in CSS pixels (the whole screen, not the window, so split screen doesn't change it). */
  screenW: number;
  screenH: number;
}

/** Android calls a device a tablet from a shorter side of 600 dp; phones (out of scope, §3.2) are narrower. */
export const TABLET_MIN_SIDE = 600;

/**
 * A tablet held by fingers: an iPad, an Android tablet, or another touch-first device with a tablet-sized screen.
 * Not the brand in the user agent: Chrome on large Android tablets asks for desktop sites and says "Linux x86_64".
 * Laptops with touch screens don't count (their main pointer is the trackpad), and neither do phones.
 */
export function isTablet(env: TabletEnv): boolean {
  // Size first, for every device: an iPhone asking for the desktop site says it is a Mac with a touch screen,
  // just like an iPad does (isIPad), and only the screen tells them apart.
  if (Math.min(env.screenW, env.screenH) < TABLET_MIN_SIDE || (env.maxTouchPoints ?? 0) === 0) return false;
  return isIPad(env) || env.fingerFirst;
}

/** The current browser, for `isTablet`. */
export function tabletEnv(): TabletEnv {
  return {
    userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints,
    fingerFirst: typeof matchMedia === 'function' && matchMedia('(pointer: coarse) and (hover: none)').matches,
    screenW: screen.width, screenH: screen.height,
  };
}

export interface TouchLayout {
  wheel: { x: number; y: number; r: number };
  /** Same places as on a controller, so the two feel alike. */
  buttons: { btn: TouchBtn; x: number; y: number; r: number }[];
  pause: { x: number; y: number; r: number };
}

/** The wheel under the left thumb, the buttons under the right one, pause out of the way. */
export function touchLayout(viewW: number, viewH: number): TouchLayout {
  const bx = viewW - 50, by = viewH - 52, d = 25;
  return {
    wheel: { x: 42, y: viewH - 44, r: 32 },
    buttons: [
      { btn: 'south', x: bx, y: by + d, r: 15 }, { btn: 'west', x: bx - d, y: by, r: 15 },
      { btn: 'north', x: bx, y: by - d, r: 15 }, { btn: 'east', x: bx + d, y: by, r: 15 },
    ],
    pause: { x: viewW - 17, y: 17, r: 11 },
  };
}

/** Which control is at a point? Small fingers miss a little, so each reaches a bit past its edge. */
export function touchTarget(l: TouchLayout, x: number, y: number): 'wheel' | 'pause' | TouchBtn | null {
  const far = (c: { x: number; y: number }) => Math.hypot(x - c.x, y - c.y);
  if (far(l.pause) <= l.pause.r + 5) return 'pause';
  if (far(l.wheel) <= l.wheel.r + 8) return 'wheel';
  // The closest button wins where their margins overlap.
  const near = l.buttons.reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(near) <= near.r + 6 ? near.btn : null;
}

/** Around the wheel, clockwise from the right: each quarter's arrow, and both arrows between two quarters. */
const AROUND: Dir[][] = [['right'], ['right', 'down'], ['down'], ['down', 'left'], ['left'], ['left', 'up'], ['up'], ['up', 'right']];
/** Half the angle around a dividing line that counts as both quarters; the middle of a quarter is only its arrow. */
const DIAGONAL = 18;
/** How much further than its edge a direction holds on (degrees). */
const STICKY = 5;

/**
 * The directions under a thumb at (dx, dy) from the wheel's centre: one in the middle of a quarter, two near the
 * line between quarters. Near the hub, and just past an edge, they stay what they were, so a wobbling thumb
 * doesn't make the frog zigzag.
 */
export function wheelDirs(dx: number, dy: number, prev: Dir[]): Dir[] {
  if (Math.hypot(dx, dy) < 5) return prev;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const off = (i: number) => Math.abs(((angle - i * 45 + 540) % 360) - 180);
  const half = (i: number) => (i % 2 ? DIAGONAL : 45 - DIAGONAL);
  const was = AROUND.findIndex((d) => d.join() === prev.join());
  if (was >= 0 && off(was) <= half(was) + STICKY) return prev;
  return AROUND.find((_, i) => off(i) <= half(i)) ?? prev;
}

/** What the on-screen controls are doing; the input manager reads it like a controller. */
export class TouchPad {
  /** Set once the controls are on the screen. */
  enabled = false;
  private fingers = new Map<number, Btn[]>();
  private taps = new Set<Btn>();

  /** A finger went down on, or slid to, these buttons (two on the line between quarters of the wheel, none on its hub). */
  press(finger: number, btns: Btn[]) {
    const before = this.fingers.get(finger) ?? [];
    for (const b of btns) if (!before.includes(b)) this.taps.add(b);
    this.fingers.set(finger, btns);
  }
  release(finger: number) { this.fingers.delete(finger); }
  clear() { this.fingers.clear(); this.taps.clear(); }

  get held(): Set<Btn> { return new Set([...this.fingers.values()].flat()); }
  /** Buttons tapped since the last call, even if the finger is already gone. */
  takeTaps(): Set<Btn> { const t = this.taps; this.taps = new Set(); return t; }
}
