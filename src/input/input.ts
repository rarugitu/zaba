/**
 * Input layer (TC-04, §8): turns each controller into one player's actions,
 * plus menu navigation for controllers, keyboard and mouse.
 *
 * Polled once per rendered frame; "just pressed" edges are kept until the next simulation step consumes them,
 * so nothing is lost on 120 Hz screens (PF-02).
 */
import { NO_INPUT, type PlayerInput } from '../sim/types.ts';
import { TouchPad } from './touch.ts';
import { decodeHat, familyOf, modelKey, profileFor, type Btn, type Family, type Profile } from './profiles.ts';

export interface Controller {
  /** Stable key for this physical connection: gamepad index + id, a keyboard scheme ("keyboard:wasd", "keyboard:arrows"), or "touch". */
  key: string;
  index: number;
  id: string;
  family: Family;
  model: string;
  connected: boolean;
  held: Set<Btn>;
  pressed: Set<Btn>;
  mx: number;
  my: number;
  /** Navigation directions this frame (with key-repeat), for menus. */
  nav: Set<'up' | 'down' | 'left' | 'right'>;
  navHeld: string;
  navRepeatAt: number;
  pad: Gamepad | null;
  lastActive: number;
  /** Stick hysteresis state: true while the stick counts as pushed. */
  stickOn: boolean;
  /** Per-axis resting values (calibration); NaN = this axis is not a stick (rests near ±1). */
  rest: number[];
  /** Per-axis last value and since when it hasn't changed (for re-calibrating a stick that rests off-centre). */
  still: { v: number; since: number }[];
}

export interface MenuInput {
  up: boolean; down: boolean; left: boolean; right: boolean;
  confirm: boolean; back: boolean; start: boolean;
  /** Which controller produced it ("mouse" for clicks). */
  from: string | null;
}

/** Stick hysteresis thresholds (both above the PRD's minimum dead zone of 0.25, MV-06). */
export const STICK_ON = 0.5;
export const STICK_OFF = 0.35;
/** A stick resting closer to the centre than this, still for AXIS_SETTLE_MS, is re-centred there. */
export const AXIS_REST_MAX = 0.45;
export const AXIS_SETTLE_MS = 600;

/** Virtual controllers that duplicate real ones (IN-13). */
export const VIRTUAL_PAD = /steam virtual|vjoy|vigem|virtual gamepad|virtual controller/i;

const EMPTY_MENU: MenuInput = { up: false, down: false, left: false, right: false, confirm: false, back: false, start: false, from: null };

/**
 * Two frogs can share one keyboard (D33, IN-05, §8.3), each scheme acting like a controller.
 * Keys are physical positions (KeyboardEvent.code), so they sit in the same place on every layout.
 */
export const KEYBOARD_SCHEMES: { key: string; id: string; move: { up: string; down: string; left: string; right: string }; buttons: [string, Btn][] }[] = [
  {
    key: 'keyboard:wasd', id: 'Keyboard (WASD)',
    move: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    buttons: [['KeyR', 'west'], ['KeyT', 'south'], ['KeyY', 'north']],
  },
  {
    key: 'keyboard:arrows', id: 'Keyboard (arrows)',
    move: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    buttons: [['Comma', 'west'], ['Period', 'south'], ['Slash', 'north']],
  },
];

/** What's printed on a key (US layout), from its physical position (KeyboardEvent.code). */
export function keyLabel(code: string): string {
  const named: Record<string, string> = {
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Comma: ',', Period: '.', Slash: '/', Escape: 'Esc',
  };
  return named[code] ?? code.replace(/^Key/, '');
}

/** Keys the game uses, so the browser doesn't also scroll the page or open Firefox's quick find. */
const GAME_KEYS = new Set(['Space', 'Tab', ...KEYBOARD_SCHEMES.flatMap((s) => [...Object.values(s.move), ...s.buttons.map(([k]) => k)])]);

export const isKeyboard = (key: string) => key.startsWith('keyboard:');
/** The on-screen controls on a tablet (IN-16), as one more controller. */
export const TOUCH_KEY = 'touch';

export interface InputOptions {
  /** The keyboard can play as up to two frogs (D33, IN-05). Default on; off in tests that only use pads. */
  keyboardFrogs?: boolean;
  savedProfiles: () => Record<string, Profile>;
  getGamepads?: () => (Gamepad | null)[];
}

export class InputManager {
  controllers = new Map<string, Controller>();
  readonly touch = new TouchPad();
  private opts: InputOptions;
  private keysHeld = new Set<string>();
  /** Keys pressed during the current frame (swapped in by poll, so scene update order doesn't matter). */
  private keysPressed = new Set<string>();
  private pendingKeys = new Set<string>();
  private now = 0;
  /** Called after a gamepad press has been read (Chromium counts it as a user gesture: start audio/fullscreen). */
  onGesture: (() => void) | null = null;
  onConnect: ((c: Controller) => void) | null = null;
  onDisconnect: ((c: Controller) => void) | null = null;
  /** Controller setup wizard (IN-04): when set, raw button/axis events go here instead of the game. */
  rawListener: ((padKey: string, kind: 'button' | 'axis', index: number, value: number) => void) | null = null;
  private lastRaw = new Map<string, { buttons: boolean[]; axes: number[] }>();

  constructor(opts: InputOptions) {
    this.opts = opts;
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
      if (e.repeat) return;
      this.keyDown(e.code);
      this.onGesture?.();
    });
    window.addEventListener('keyup', (e) => this.keyUp(e.code));
    window.addEventListener('blur', () => this.keysHeld.clear());
    // Safari only counts a controller as a gesture at the moment it connects (AU-06).
    window.addEventListener('gamepadconnected', () => this.onGesture?.());
  }

  /** A key went down / up (KeyboardEvent.code). Called by the window listeners, and by tests. */
  keyDown(code: string) { this.keysHeld.add(code); this.pendingKeys.add(code); }
  keyUp(code: string) { this.keysHeld.delete(code); }

  private pads(): (Gamepad | null)[] {
    if (this.opts.getGamepads) return this.opts.getGamepads();
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
    return Array.from(navigator.getGamepads());
  }

  /** Read every controller. Call once per rendered frame. */
  poll(nowMs: number) {
    this.now = nowMs;
    this.keysPressed = this.pendingKeys;
    this.pendingKeys = new Set();
    for (const c of this.controllers.values()) c.nav.clear();
    const seen = new Set<string>();
    const saved = this.opts.savedProfiles();
    let gesture = false;
    for (const pad of this.pads()) {
      if (!pad || !pad.connected) continue;
      // IN-13: ignore virtual duplicates (Steam Input, vJoy, ViGEm) where they can be recognized.
      if (VIRTUAL_PAD.test(pad.id)) continue;
      const key = `pad:${pad.index}:${pad.id}`;
      seen.add(key);
      let c = this.controllers.get(key);
      if (!c) {
        c = {
          key, index: pad.index, id: pad.id, family: familyOf(pad.id), model: modelKey(pad.id), connected: true,
          held: new Set(), pressed: new Set(), mx: 0, my: 0, nav: new Set(), navHeld: '', navRepeatAt: 0, pad, lastActive: nowMs, stickOn: false,
          rest: pad.axes.map((v) => (pad.mapping !== 'standard' && Math.abs(v) > 0.9 ? NaN : Math.abs(v) < AXIS_REST_MAX ? v : 0)), still: pad.axes.map((v) => ({ v, since: nowMs })),
        };
        this.controllers.set(key, c);
        this.onConnect?.(c);
      }
      c.pad = pad;
      c.connected = true;
      if (this.rawListener) { this.feedRaw(key, pad); continue; }
      const prof = profileFor(pad, saved);
      const held = new Set<Btn>();
      for (const [b, i] of Object.entries(prof.buttons) as [Btn, number][]) {
        const btn = pad.buttons[i];
        if (!btn) continue;
        const v = typeof btn === 'object' ? btn.value : Number(btn);
        const isTrigger = b === 'l2' || b === 'r2';
        if (btn.pressed && (!isTrigger || v > 0.5 || v === 0)) held.add(b);
      }
      if (prof.hatAxis !== undefined && pad.axes[prof.hatAxis] !== undefined) {
        const h = decodeHat(pad.axes[prof.hatAxis]);
        if (h.up) held.add('up'); if (h.down) held.add('down'); if (h.left) held.add('left'); if (h.right) held.add('right');
      }
      for (const b of held) if (!c.held.has(b)) { c.pressed.add(b); if (b !== 'home') gesture = true; }
      c.held = held;
      // Either stick or the D-pad moves (MV-02). Sticks use a radial dead zone with hysteresis (IN-12, MV-06):
      // a push must pass STICK_ON to start moving and drop below STICK_OFF to stop, so a worn stick that
      // rests slightly off-centre after a push doesn't keep the frog hopping.
      this.calibrate(c, pad, nowMs);
      const ax = (i: number) => {
        const v = pad.axes[i];
        const r = c.rest[i];
        if (v === undefined || Number.isNaN(r)) return 0; // missing, or not a stick (rests near ±1)
        return Math.max(-1, Math.min(1, v - (r ?? 0)));
      };
      const lx = ax(prof.axes.lx), ly = ax(prof.axes.ly);
      const rx = ax(prof.axes.rx), ry = ax(prof.axes.ry);
      const useLeft = Math.hypot(lx, ly) >= Math.hypot(rx, ry);
      const sx = useLeft ? lx : rx, sy = useLeft ? ly : ry;
      const mag = Math.hypot(sx, sy);
      c.stickOn = c.stickOn ? mag > STICK_OFF : mag > STICK_ON;
      let dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
      let dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
      if (dx === 0 && dy === 0 && c.stickOn) { dx = sx; dy = sy; }
      c.mx = dx; c.my = dy;
      if (held.size || dx || dy) c.lastActive = nowMs;
      this.updateNav(c);
    }
    for (const c of this.controllers.values()) {
      if (isKeyboard(c.key) || c.key === TOUCH_KEY || seen.has(c.key) || !c.connected) continue;
      c.connected = false;
      c.held.clear();
      this.onDisconnect?.(c);
      this.controllers.delete(c.key);
    }
    if (this.opts.keyboardFrogs !== false) for (const s of KEYBOARD_SCHEMES) this.pollKeyboard(s, nowMs);
    if (this.touch.enabled) this.pollButtons(TOUCH_KEY, 'Touch screen', this.touch.held, this.touch.takeTaps(), nowMs);
    if (gesture) this.onGesture?.();
  }

  /**
   * Stick calibration: a stick that sits still near the centre for a while becomes the new centre, so a stick
   * that rests off-centre after a push (worn springs, some Bluetooth pads) doesn't keep the frog moving.
   */
  private calibrate(c: Controller, pad: Gamepad, nowMs: number) {
    pad.axes.forEach((v, i) => {
      const s = (c.still[i] ??= { v, since: nowMs });
      if (c.rest[i] === undefined) c.rest[i] = pad.mapping !== 'standard' && Math.abs(v) > 0.9 ? NaN : 0;
      if (Math.abs(v - s.v) > 0.02) { s.v = v; s.since = nowMs; return; }
      if (nowMs - s.since < AXIS_SETTLE_MS) return;
      // Still for a while near the centre: this is where the stick rests. (An axis first seen at ±1 on a
      // non-standard pad — probably a trigger — becomes usable once it is seen resting at the centre.)
      if (Number.isNaN(c.rest[i])) { if (Math.abs(v) < 0.1) c.rest[i] = v; return; }
      if (Math.abs(v) < AXIS_REST_MAX) c.rest[i] = v;
    });
  }

  private feedRaw(key: string, pad: Gamepad) {
    const prev = this.lastRaw.get(key) ?? { buttons: [], axes: [] };
    pad.buttons.forEach((b, i) => { if (b.pressed && !prev.buttons[i]) this.rawListener?.(key, 'button', i, b.value); });
    pad.axes.forEach((v, i) => { if (Math.abs(v) > 0.6 && Math.abs(prev.axes[i] ?? 0) <= 0.6) this.rawListener?.(key, 'axis', i, v); });
    this.lastRaw.set(key, { buttons: pad.buttons.map((b) => b.pressed), axes: [...pad.axes] });
  }

  /** One keyboard scheme as a controller: its movement keys are a D-pad, its three keys face buttons (§8.3). */
  private pollKeyboard(s: (typeof KEYBOARD_SCHEMES)[number], nowMs: number) {
    const held = new Set<Btn>(), tapped = new Set<Btn>();
    const map: [string, Btn][] = [[s.move.up, 'up'], [s.move.down, 'down'], [s.move.left, 'left'], [s.move.right, 'right'], ...s.buttons];
    for (const [code, b] of map) {
      if (this.keysHeld.has(code)) held.add(b);
      if (this.keysPressed.has(code)) tapped.add(b);
    }
    this.pollButtons(s.key, s.id, held, tapped, nowMs);
  }

  /**
   * A controller made of plain buttons (keys, or fingers on the screen). `tapped`: pressed since the last frame,
   * so quick taps (down and up within one frame) still count.
   */
  private pollButtons(key: string, id: string, held: Set<Btn>, tapped: Set<Btn>, nowMs: number) {
    let c = this.controllers.get(key);
    if (!c) {
      c = { key, index: -1, id, family: 'generic', model: key, connected: true, held: new Set(), pressed: new Set(), mx: 0, my: 0, nav: new Set(), navHeld: '', navRepeatAt: 0, pad: null, lastActive: nowMs, stickOn: false, rest: [], still: [] };
      this.controllers.set(key, c);
    }
    for (const b of tapped) c.pressed.add(b);
    for (const b of held) if (!c.held.has(b)) c.pressed.add(b);
    c.held = held;
    const dx = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
    const dy = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
    const len = Math.hypot(dx, dy) || 1;
    c.mx = dx / len; c.my = dy / len;
    if (held.size) c.lastActive = nowMs;
  }

  private updateNav(c: Controller) {
    const dir = c.held.has('up') || c.my < -0.6 ? 'up' : c.held.has('down') || c.my > 0.6 ? 'down'
      : c.held.has('left') || c.mx < -0.6 ? 'left' : c.held.has('right') || c.mx > 0.6 ? 'right' : '';
    if (!dir) { c.navHeld = ''; return; }
    if (dir !== c.navHeld) { c.navHeld = dir; c.navRepeatAt = this.now + 400; c.nav.add(dir); }
    else if (this.now >= c.navRepeatAt) { c.navRepeatAt = this.now + 140; c.nav.add(dir); }
  }

  /** The game input for one controller; consumes its "just pressed" edges. */
  takePlayerInput(key: string): PlayerInput {
    const c = this.controllers.get(key);
    if (!c) return NO_INPUT;
    const p = c.pressed;
    const any = [...p].some((b) => b !== 'home');
    const inp: PlayerInput = {
      mx: c.mx, my: c.my,
      leap: p.has('south'),
      tongue: p.has('west') || p.has('l1') || p.has('r1') || p.has('l2') || p.has('r2'),
      croak: p.has('north'),
      hide: p.has('east'),
      me: p.has('l3') || p.has('r3'),
      select: p.has('select'),
      any,
    };
    p.clear();
    return inp;
  }

  /** Controllers that pressed a "join" button (anything but Home; sticks never join, MP-02). */
  joinPresses(): Controller[] {
    return [...this.controllers.values()].filter((c) => [...c.pressed].some((b) => b !== 'home'));
  }

  /** Did this controller press Start/Options? (consumes it) */
  takeStart(key: string): boolean {
    const c = this.controllers.get(key);
    if (!c?.pressed.has('start')) return false;
    c.pressed.delete('start');
    return true;
  }

  /** Menu input from one controller (or any, when key is null), plus the keyboard (D33: keyboard and mouse work menus). */
  takeMenuInput(key: string | null): MenuInput {
    const m: MenuInput = { ...EMPTY_MENU };
    for (const c of this.controllers.values()) {
      if (isKeyboard(c.key)) continue;
      if (key !== null && c.key !== key) { continue; }
      if (c.nav.has('up')) m.up = true;
      if (c.nav.has('down')) m.down = true;
      if (c.nav.has('left')) m.left = true;
      if (c.nav.has('right')) m.right = true;
      if (c.pressed.has('south')) m.confirm = true;
      if (c.pressed.has('east')) m.back = true;
      if (c.pressed.has('start')) m.start = true;
      if (m.up || m.down || m.left || m.right || m.confirm || m.back || m.start) m.from = c.key;
    }
    // Anyone's Start resumes (UI-04).
    if (key !== null) for (const c of this.controllers.values()) if (c.pressed.has('start')) { m.start = true; m.from ??= c.key; }
    const kp = this.keysPressed;
    if (kp.has('ArrowUp') || kp.has('KeyW') || (kp.has('Tab') && this.keysHeld.has('ShiftLeft'))) m.up = true;
    if (kp.has('ArrowDown') || kp.has('KeyS') || (kp.has('Tab') && !this.keysHeld.has('ShiftLeft'))) m.down = true;
    if (kp.has('ArrowLeft') || kp.has('KeyA')) m.left = true;
    if (kp.has('ArrowRight') || kp.has('KeyD')) m.right = true;
    if (kp.has('Enter') || kp.has('NumpadEnter')) m.confirm = true;
    if (kp.has('Escape') || kp.has('Backspace')) m.back = true;
    if (!m.from && (m.up || m.down || m.left || m.right || m.confirm || m.back || m.start)) m.from = 'keyboard-menu';
    return m;
  }

  /** Clear edges at the end of a frame that didn't use them (menus open). */
  endFrame() {
    // Edges are swapped at the start of each poll(); nothing to do here.
  }

  clearPresses() {
    for (const c of this.controllers.values()) { c.pressed.clear(); c.nav.clear(); }
    this.keysPressed.clear();
  }

  /** Was Escape pressed this frame (keyboard opens the pause menu, IN-05)? */
  keyPressed(code: string): boolean { return this.keysPressed.has(code); }

  /** Short, soft rumble where supported (IN-14). */
  rumble(key: string, strength: number, ms: number) {
    const c = this.controllers.get(key);
    const act = (c?.pad as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } }) | null)?.vibrationActuator;
    if (!act?.playEffect) return;
    act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength * 0.6, weakMagnitude: strength }).catch(() => {});
  }
}
