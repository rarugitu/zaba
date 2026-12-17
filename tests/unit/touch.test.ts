import { describe, expect, it } from 'vitest';
import { isIPad, isTablet, touchLayout, touchTarget, wheelDirs } from '../../src/input/touch.ts';
import { InputManager, TOUCH_KEY } from '../../src/input/input.ts';

const manager = () => new InputManager({ savedProfiles: () => ({}), getGamepads: () => [] });

describe('on-screen controls (IN-16)', () => {
  it('only an iPad gets them', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
    expect(isIPad({ userAgent: mac, maxTouchPoints: 5 })).toBe(true); // iPadOS Safari pretends to be a Mac
    expect(isIPad({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe(true);
    expect(isIPad({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
    expect(isIPad({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', maxTouchPoints: 10 })).toBe(false);
    expect(isIPad({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', maxTouchPoints: 5 })).toBe(false);
  });

  it('Android tablets get them too, phones and touch laptops do not (D38)', () => {
    const tab = 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
    const desktopSite = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
    const phone = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
    const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142';
    const env = (userAgent: string, fingerFirst: boolean, screenW: number, screenH: number) => ({ userAgent, maxTouchPoints: 10, fingerFirst, screenW, screenH });
    expect(isTablet(env(tab, true, 1280, 800))).toBe(true); // Galaxy Tab S9 in landscape
    expect(isTablet(env(tab, true, 800, 1280))).toBe(true); // ... and held upright
    expect(isTablet(env(desktopSite, true, 1280, 800))).toBe(true); // Chrome asking for desktop sites
    expect(isTablet(env('Mozilla/5.0 (Android 15; Tablet; rv:140.0) Gecko/140.0 Firefox/140.0', true, 1280, 800))).toBe(true);
    expect(isTablet(env(tab, true, 960, 600))).toBe(true); // small 8" tablet, right at the line
    expect(isTablet(env(phone, true, 915, 412))).toBe(false); // phone in landscape
    expect(isTablet(env(win, false, 1440, 960))).toBe(false); // laptop with a touch screen
    expect(isTablet({ ...env(desktopSite, true, 1280, 800), maxTouchPoints: 0 })).toBe(false);
    expect(isTablet(env('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', false, 1180, 820))).toBe(true); // iPad, whatever it reports
  });

  it('no phone gets them, whatever it calls itself (§3.2)', () => {
    const env = (userAgent: string, screenW: number, screenH: number) => ({ userAgent, maxTouchPoints: 5, fingerFirst: true, screenW, screenH });
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
    const androidPhone = 'Mozilla/5.0 (Linux; Android 15; SM-S938B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
    const desktopSite = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
    for (const [w, h] of [[375, 667], [390, 844], [440, 956]]) { // iPhone SE, 16, 16 Pro Max
      expect(isTablet(env(iphone, w, h))).toBe(false);
      expect(isTablet(env(iphone, h, w))).toBe(false); // turned sideways
      expect(isTablet(env(mac, w, h))).toBe(false); // Safari's "Request Desktop Website"
    }
    for (const [w, h] of [[360, 780], [412, 915], [480, 1067]]) { // small, typical and largest Android phones
      expect(isTablet(env(androidPhone, w, h))).toBe(false);
      expect(isTablet(env(desktopSite, h, w))).toBe(false); // Chrome's "Desktop site", sideways
    }
  });

  it('fits on the smallest picture, clear of the player slots, with nothing overlapping', () => {
    const l = touchLayout(384, 216);
    const all = [l.wheel, l.pause, ...l.buttons];
    for (const c of all) {
      expect(c.x - c.r).toBeGreaterThanOrEqual(0); expect(c.x + c.r).toBeLessThanOrEqual(384);
      expect(c.y - c.r).toBeGreaterThanOrEqual(0); expect(c.y + c.r).toBeLessThanOrEqual(216);
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r)));
    expect(l.wheel.x + l.wheel.r).toBeLessThan(384 / 2 - 46);
    for (const b of l.buttons) { expect(b.x - b.r).toBeGreaterThan(384 / 2 + 46); expect(touchTarget(l, b.x, b.y)).toBe(b.btn); }
    expect(touchTarget(l, l.wheel.x, l.wheel.y)).toBe('wheel');
    expect(touchTarget(l, l.pause.x, l.pause.y)).toBe('pause');
    expect(touchTarget(l, 192, 100)).toBe(null);
  });

  it('a quarter of the wheel is its arrow; near the line between two quarters both count', () => {
    const at = (deg: number, prev: Parameters<typeof wheelDirs>[2] = []) => wheelDirs(Math.cos((deg * Math.PI) / 180) * 20, Math.sin((deg * Math.PI) / 180) * 20, prev);
    expect([at(0), at(90), at(180), at(270)]).toEqual([['right'], ['down'], ['left'], ['up']]);
    expect([at(45), at(135), at(225), at(315)]).toEqual([['right', 'down'], ['down', 'left'], ['left', 'up'], ['up', 'right']]);
    expect([at(25), at(-25)]).toEqual([['right'], ['right']]);
    for (let a = 0; a < 360; a++) expect(at(a).length).toBeGreaterThan(0);
    // The hub has no direction of its own; wobbling over an edge keeps it, clearly crossing it changes it.
    expect(wheelDirs(1, 1, [])).toEqual([]);
    expect(at(30, ['right'])).toEqual(['right']);
    expect(at(36, ['right'])).toEqual(['right', 'down']);
    expect(at(180, ['right'])).toEqual(['left']);
  });

  it('goes diagonally with one thumb on the line or with two fingers', () => {
    for (const fingers of [[['up', 'right']], [['up'], ['right']]] as const) {
      const im = manager();
      im.touch.enabled = true;
      fingers.forEach((dirs, i) => im.touch.press(i, [...dirs]));
      im.poll(0);
      const p = im.takePlayerInput(TOUCH_KEY);
      expect(p.mx).toBeCloseTo(Math.SQRT1_2); expect(p.my).toBeCloseTo(-Math.SQRT1_2);
    }
  });

  it('works like a controller: steer with one finger, leap with another', () => {
    const im = manager();
    im.touch.enabled = true;
    im.touch.press(1, ['left']);
    im.poll(0);
    expect(im.joinPresses().map((c) => c.key)).toEqual([TOUCH_KEY]);
    im.takePlayerInput(TOUCH_KEY);
    im.touch.press(2, ['south']);
    im.poll(16);
    expect(im.takePlayerInput(TOUCH_KEY)).toMatchObject({ mx: -1, my: 0, leap: true });
    im.poll(32);
    expect(im.takePlayerInput(TOUCH_KEY)).toMatchObject({ mx: -1, leap: false });
    im.touch.release(1);
    im.poll(48);
    expect(im.takePlayerInput(TOUCH_KEY)).toMatchObject({ mx: 0, my: 0 });
  });

  it('a tap shorter than one frame counts once', () => {
    const im = manager();
    im.touch.enabled = true;
    im.touch.press(1, ['north']); im.touch.release(1);
    im.poll(0);
    expect(im.takePlayerInput(TOUCH_KEY).croak).toBe(true);
    im.poll(16);
    expect(im.takePlayerInput(TOUCH_KEY).croak).toBe(false);
  });

  it('is not there without a touch screen', () => {
    const im = manager();
    im.poll(0);
    expect(im.controllers.has(TOUCH_KEY)).toBe(false);
  });
});
