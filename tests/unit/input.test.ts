import { describe, expect, it } from 'vitest';
import { decodeHat, familyOf, modelKey, parseIds, profileFor, STANDARD_PROFILE } from '../../src/input/profiles.ts';
import { InputManager } from '../../src/input/input.ts';
import { computeScale } from '../../src/app/platform.ts';

describe('controller identification (TC-04, Appendix A row 12)', () => {
  it('parses vendor/product from Chrome and Firefox id strings', () => {
    expect(parseIds('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toEqual({ vendor: '054c', product: '0ce6' });
    expect(parseIds('54c-ce6-DualSense Wireless Controller')).toEqual({ vendor: '054c', product: '0ce6' });
    expect(parseIds('DualSense Wireless Controller')).toEqual({ vendor: null, product: null });
  });
  it('detects families by vendor first, then by name (Safari gives only the name)', () => {
    expect(familyOf('X (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps');
    expect(familyOf('045e-0b13-Xbox Wireless Controller')).toBe('xbox');
    expect(familyOf('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)')).toBe('nintendo');
    expect(familyOf('DualSense Wireless Controller')).toBe('ps');
    expect(familyOf('Some HID Gamepad')).toBe('generic');
  });
  it('uses the standard layout when the browser reports it, built-in profiles otherwise (IN-02)', () => {
    expect(profileFor({ id: 'x (Vendor: 054c Product: 0ce6)', mapping: 'standard' }, {})).toBe(STANDARD_PROFILE);
    expect(profileFor({ id: 'DualSense (Vendor: 054c Product: 0ce6)', mapping: '' }, {}).hatAxis).toBe(9);
    expect(profileFor({ id: 'Some HID pad (Vendor: 1234 Product: 5678)', mapping: '' }, {})).toBe(STANDARD_PROFILE);
    const saved = { [modelKey('Pad (Vendor: 1234 Product: 5678)')]: { buttons: { south: 7 }, axes: { lx: 0, ly: 1, rx: 2, ry: 3 } } };
    expect(profileFor({ id: 'Pad (Vendor: 1234 Product: 5678)', mapping: 'standard' }, saved).buttons.south).toBe(7);
  });
  it('decodes D-pad hat axes', () => {
    expect(decodeHat(-1)).toMatchObject({ up: true, right: false });
    expect(decodeHat(-1 + 2 / 7 * 2)).toMatchObject({ right: true, up: false });
    expect(decodeHat(1.2857)).toEqual({ up: false, down: false, left: false, right: false });
    expect(decodeHat(0)).toEqual({ up: false, down: false, left: false, right: false });
  });
});

function fakePad(index: number, pressed: number[] = [], axes = [0, 0, 0, 0]) {
  return {
    id: 'DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index, connected: true, mapping: 'standard',
    buttons: Array.from({ length: 18 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0, touched: false })),
    axes, timestamp: 0, hapticActuators: [], vibrationActuator: null,
  } as unknown as Gamepad;
}

describe('InputManager', () => {
  it('turns buttons into frog actions on the press edge only (§8.3)', () => {
    let pads: (Gamepad | null)[] = [fakePad(0)];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    pads = [fakePad(0, [0, 2, 3, 1])];
    im.poll(16);
    const key = [...im.controllers.keys()][0];
    const a = im.takePlayerInput(key);
    expect(a).toMatchObject({ leap: true, tongue: true, croak: true, hide: true, any: true });
    im.poll(32); // still held: no new edges
    expect(im.takePlayerInput(key)).toMatchObject({ leap: false, tongue: false, any: false });
  });
  it('a stick resting off-centre after a push stops the frog (hysteresis)', () => {
    let pads: (Gamepad | null)[] = [fakePad(0, [], [-1, 0, 0, 0])];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    const key = [...im.controllers.keys()][0];
    expect(im.takePlayerInput(key).mx).toBe(-1);
    pads = [fakePad(0, [], [-0.3, 0.05, 0, 0])]; // worn stick: doesn't return to centre
    im.poll(16);
    expect(im.takePlayerInput(key)).toMatchObject({ mx: 0, my: 0 });
    pads = [fakePad(0, [], [-0.45, 0, 0, 0])]; // below the start threshold: still no movement
    im.poll(32);
    expect(im.takePlayerInput(key).mx).toBe(0);
  });
  it('either stick or the D-pad moves; small stick drift is ignored (MV-02, IN-12)', () => {
    let pads: (Gamepad | null)[] = [fakePad(0, [], [0.1, 0.1, 0, 0])];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    const key = [...im.controllers.keys()][0];
    expect(im.takePlayerInput(key)).toMatchObject({ mx: 0, my: 0 });
    pads = [fakePad(0, [], [0, 0, 0.9, 0])];
    im.poll(16);
    expect(im.takePlayerInput(key).mx).toBeCloseTo(0.9);
    pads = [fakePad(0, [12], [0, 0, 0, 0])];
    im.poll(32);
    expect(im.takePlayerInput(key)).toMatchObject({ mx: 0, my: -1 });
  });
  it('all shoulders and triggers are the tongue; stick clicks are "that\'s me"', () => {
    let pads: (Gamepad | null)[] = [fakePad(0)];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    const key = [...im.controllers.keys()][0];
    for (const b of [4, 5, 6, 7]) {
      pads = [fakePad(0, [b])]; im.poll(1);
      expect(im.takePlayerInput(key).tongue).toBe(true);
      pads = [fakePad(0)]; im.poll(2); im.takePlayerInput(key);
    }
    pads = [fakePad(0, [10])]; im.poll(3);
    expect(im.takePlayerInput(key).me).toBe(true);
  });
  it('Home never joins; disconnects are reported (MP-02, MP-06)', () => {
    let pads: (Gamepad | null)[] = [fakePad(0)];
    const lost: string[] = [];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.onDisconnect = (c) => lost.push(c.key);
    im.poll(0);
    pads = [fakePad(0, [16])]; im.poll(1);
    expect(im.joinPresses()).toHaveLength(0);
    pads = [fakePad(0, [9])]; im.poll(2);
    expect(im.joinPresses()).toHaveLength(1);
    pads = []; im.poll(3);
    expect(lost).toHaveLength(1);
  });
});

describe('whole-number scaling (AR-01, PF-03)', () => {
  it('fits by whole numbers in physical pixels', () => {
    expect(computeScale(1920, 1080, 1).scale).toBe(5);
    expect(computeScale(3840, 2160, 1).scale).toBe(10);
    expect(computeScale(2560, 1440, 1)).toMatchObject({ scale: 6, viewW: 427, viewH: 240 });
    // Retina MacBook Pro 14" in fullscreen: 1512×982 CSS px at 2×.
    expect(computeScale(1512, 982, 2)).toMatchObject({ scale: 7, viewW: 432, viewH: 281 });
    // Windows at 150 %: 1280×720 CSS px = 1920×1080 physical.
    expect(computeScale(1280, 720, 1.5).scale).toBe(5);
    // Tiny window: shrinks smoothly.
    expect(computeScale(300, 200, 1).scale).toBeLessThan(1);
  });
  it('covers the whole window at any size and zoom, by less than one extra game pixel (WD-07)', () => {
    expect(computeScale(1920, 1080, 1)).toMatchObject({ viewW: 384, viewH: 216, cssWidth: 1920, cssHeight: 1080 });
    for (const dpr of [1, 1.1, 1.25, 1.5, 2, 3]) for (let w = 250; w <= 3440; w += 97) for (const h of [Math.round(w * 0.4), Math.round(w * 0.5625), Math.round(w * 0.75), w]) {
      const r = computeScale(w, h, dpr);
      expect(r.viewW).toBeGreaterThanOrEqual(384);
      expect(r.viewH).toBeGreaterThanOrEqual(216);
      for (const [size, win] of [[r.cssWidth, w], [r.cssHeight, h]]) {
        expect(size * dpr).toBeGreaterThanOrEqual(win * dpr - 0.51);
        expect(size * dpr).toBeLessThan(win * dpr + r.scale + 0.51);
      }
    }
  });
  it('stops growing at the largest map', () => {
    expect(computeScale(400, 4000, 1)).toMatchObject({ scale: 1, viewW: 400, viewH: 1920 });
  });
});

describe('virtual controllers (IN-13)', () => {
  it('ignores Steam/vJoy/ViGEm virtual pads', () => {
    const virt = { ...fakePad(1), id: 'Steam Virtual Gamepad (Vendor: 28de Product: 11ff)' } as unknown as Gamepad;
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => [fakePad(0), virt] });
    im.poll(0);
    expect(im.controllers.size).toBe(1);
  });
});

describe('stick calibration (sticks that rest off-centre, trigger axes on non-standard pads)', () => {
  it('axes resting near ±1 (triggers/hats) are never read as a stick', () => {
    const hid = (axes: number[]) => ({ ...fakePad(0, [], axes), mapping: '' }) as unknown as Gamepad;
    let pads: (Gamepad | null)[] = [hid([0, 0, 0, -1])]; // non-standard pad: "right stick Y" is really a trigger at rest
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    const key = [...im.controllers.keys()][0];
    expect(im.takePlayerInput(key)).toMatchObject({ mx: 0, my: 0 });
    pads = [hid([-1, 0, 0, -1])]; im.poll(16);
    expect(im.takePlayerInput(key).mx).toBe(-1);
    pads = [hid([0, 0, 0, -1])]; im.poll(32);
    expect(im.takePlayerInput(key)).toMatchObject({ mx: 0, my: 0 });
  });
  it('a stick that keeps resting off-centre becomes the new centre', () => {
    let pads: (Gamepad | null)[] = [fakePad(0, [], [0, 0, 0, 0])];
    const im = new InputManager({ keyboardFrogs: false, savedProfiles: () => ({}), getGamepads: () => pads });
    im.poll(0);
    const key = [...im.controllers.keys()][0];
    pads = [fakePad(0, [], [0.4, 0, 0, 0])];
    for (let t = 16; t < 1000; t += 16) im.poll(t);
    im.takePlayerInput(key);
    // A gentle push from the new rest position isn't a move; a real push is.
    pads = [fakePad(0, [], [0.6, 0, 0, 0])]; im.poll(1016);
    expect(im.takePlayerInput(key).mx).toBe(0);
    pads = [fakePad(0, [], [-0.7, 0, 0, 0])]; im.poll(1032);
    expect(im.takePlayerInput(key).mx).toBeLessThan(-0.5);
  });
});


describe('two frogs on one keyboard (D33, IN-05, §8.3)', () => {
  const kb = () => new InputManager({ savedProfiles: () => ({}), getGamepads: () => [] });
  const tap = (im: InputManager, code: string, t: number) => { im.keyDown(code); im.poll(t); im.keyUp(code); };

  it('WASD + R tongue, T leap, Y croak', () => {
    const im = kb();
    tap(im, 'KeyR', 0);
    expect(im.takePlayerInput('keyboard:wasd')).toMatchObject({ tongue: true, leap: false, croak: false });
    tap(im, 'KeyT', 16);
    expect(im.takePlayerInput('keyboard:wasd')).toMatchObject({ leap: true, tongue: false });
    tap(im, 'KeyY', 32);
    expect(im.takePlayerInput('keyboard:wasd')).toMatchObject({ croak: true, leap: false });
    im.keyDown('KeyD'); im.keyDown('KeyW'); im.poll(48);
    const m = im.takePlayerInput('keyboard:wasd');
    expect(m.mx).toBeCloseTo(Math.SQRT1_2); expect(m.my).toBeCloseTo(-Math.SQRT1_2);
  });

  it('arrows + , tongue, . leap, / croak', () => {
    const im = kb();
    tap(im, 'Comma', 0);
    expect(im.takePlayerInput('keyboard:arrows')).toMatchObject({ tongue: true });
    tap(im, 'Period', 16);
    expect(im.takePlayerInput('keyboard:arrows')).toMatchObject({ leap: true });
    tap(im, 'Slash', 32);
    expect(im.takePlayerInput('keyboard:arrows')).toMatchObject({ croak: true });
    im.keyDown('ArrowLeft'); im.poll(48);
    expect(im.takePlayerInput('keyboard:arrows')).toMatchObject({ mx: -1, my: 0 });
  });

  it('the two schemes are separate players, and either can join', () => {
    const im = kb();
    im.keyDown('KeyD'); im.keyDown('Period'); im.poll(0);
    expect(im.takePlayerInput('keyboard:wasd')).toMatchObject({ mx: 1, leap: false });
    expect(im.takePlayerInput('keyboard:arrows')).toMatchObject({ mx: 0, leap: true });
    im.keyUp('KeyD'); im.keyUp('Period');
    tap(im, 'KeyT', 16);
    expect(im.joinPresses().map((c) => c.key)).toEqual(['keyboard:wasd']);
  });

  it('keyboard frogs never disconnect and never drive menus as a controller', () => {
    const im = kb();
    tap(im, 'KeyT', 0);
    im.poll(16);
    expect(im.controllers.has('keyboard:wasd')).toBe(true);
    im.keyDown('Enter'); im.poll(32);
    expect(im.takeMenuInput(null)).toMatchObject({ confirm: true, from: 'keyboard-menu' });
  });
});
