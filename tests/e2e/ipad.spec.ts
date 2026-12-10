import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { B, installFakePads, tap } from './fakepad.ts';

// Chromium pretending to be an 11" iPad. Safari itself still needs a real iPad.
test.use({
  viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
});

const z = <T>(page: Page, fn: (zz: any) => T) => page.evaluate(`(${fn.toString()})(window.__zaba)`) as Promise<T>;
type Point = { x: number; y: number };

async function boot(page: Page) {
  await installFakePads(page);
  await page.goto('/?test&seed=7');
  await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('ui'), undefined, { timeout: 30_000 });
  return page.context().newCDPSession(page);
}
/** Screen positions of the controls. */
const controls = (page: Page) => z(page, (zz) => {
  const l = zz.game.scene.getScene('ui').touch.layout, k = innerWidth / zz.app.platform.viewW;
  const at = (c: any, dx = 0) => ({ x: (c.x + dx) * k, y: c.y * k });
  return { left: at(l.wheel, -20), right: at(l.wheel, 20), up: { x: l.wheel.x * k, y: (l.wheel.y - 20) * k }, upRight: { x: (l.wheel.x + 15) * k, y: (l.wheel.y - 15) * k }, leap: at(l.buttons[0]), pause: at(l.pause) };
});
const fingers = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Point[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
const touchFrog = (page: Page) => z(page, (zz) => { const f = zz.app.frogFor('touch'); return { x: f.x as number, state: f.state as string }; });
const untilIdle = (page: Page) => page.waitForFunction(() => (window as any).__zaba.app.frogFor('touch')?.state === 'idle', undefined, { timeout: 5000 });

test('a touch starts the game; the wheel and the buttons work together (IN-16)', async ({ page }) => {
  const cdp = await boot(page);
  expect(await z(page, (zz) => zz.game.scene.getScene('ui').pressKeys.visible)).toBe(false);
  await page.touchscreen.tap(590, 300);
  await untilIdle(page);
  const c = await controls(page);
  const x0 = (await touchFrog(page)).x;
  await fingers(cdp, 'touchStart', c.left);
  await page.waitForTimeout(800);
  const x1 = (await touchFrog(page)).x;
  expect(x0 - x1).toBeGreaterThan(20);
  await fingers(cdp, 'touchStart', c.left, c.leap);
  await page.waitForFunction(() => (window as any).__zaba.app.frogFor('touch').state === 'leap-air', undefined, { timeout: 2000 });
  // Sliding to the other side of the wheel turns the frog around.
  await fingers(cdp, 'touchEnd', c.left);
  await fingers(cdp, 'touchMove', c.right);
  await page.waitForTimeout(900);
  const x2 = (await touchFrog(page)).x;
  await page.waitForTimeout(600);
  expect((await touchFrog(page)).x).toBeGreaterThan(x2);
  await fingers(cdp, 'touchEnd');
  await untilIdle(page);
  const x3 = (await touchFrog(page)).x;
  await page.waitForTimeout(400);
  expect((await touchFrog(page)).x).toBe(x3);
});

test('the wheel goes diagonally, with one thumb or two fingers (IN-16)', async ({ page }) => {
  const cdp = await boot(page);
  await page.touchscreen.tap(590, 300);
  await untilIdle(page);
  const c = await controls(page);
  for (const points of [[c.upRight], [c.up, c.right]]) {
    const start = await z(page, (zz) => { const f = zz.app.frogFor('touch'); f.x = 72; f.y = 200; f.medium = 'land'; return { x: f.x, y: f.y }; });
    await fingers(cdp, 'touchStart', ...points);
    await page.waitForTimeout(900);
    expect(await z(page, (zz) => zz.game.scene.getScene('ui').touch.wheel.frame.name)).toBe(6); // up-right lit
    await fingers(cdp, 'touchEnd');
    await untilIdle(page);
    const end = await z(page, (zz) => { const f = zz.app.frogFor('touch'); return { x: f.x, y: f.y }; });
    expect(end.x - start.x).toBeGreaterThan(15);
    expect(start.y - end.y).toBeGreaterThan(15);
  }
});

test('holding a finger down opens no system popups, and a touch still starts the sound (IN-16, AU-06)', async ({ page }) => {
  const cdp = await boot(page);
  await page.evaluate(() => {
    const seen: [string, boolean][] = (window as any).__seen = [];
    for (const t of ['touchstart', 'contextmenu', 'selectstart']) window.addEventListener(t, (e) => seen.push([t, e.defaultPrevented]));
  });
  await page.touchscreen.tap(590, 300);
  await page.waitForFunction(() => (window as any).__zaba.app.audio.running === true, undefined, { timeout: 5000 });
  await untilIdle(page);
  await fingers(cdp, 'touchStart', (await controls(page)).left);
  await page.waitForTimeout(1500);
  expect(await z(page, (zz) => [...zz.app.input.touch.held])).toEqual(['left']); // still steering
  await fingers(cdp, 'touchEnd');
  const seen = await page.evaluate(() => (window as any).__seen as [string, boolean][]);
  expect(seen.filter(([t]) => t === 'touchstart').length).toBe(2);
  expect(seen.every(([, prevented]) => prevented)).toBe(true);
});

test('a friend with a controller plays at the same time, and the controls stay (D38)', async ({ page }) => {
  await boot(page);
  await page.touchscreen.tap(590, 300);
  await untilIdle(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await page.waitForTimeout(50);
  await tap(page, 0, B.south);
  await page.waitForFunction(() => (window as any).__zaba.app.world.frogs.length === 2);
  await page.waitForTimeout(300);
  expect(await z(page, (zz) => [...zz.app.bindings.keys()][0])).toBe('touch');
  expect(await z(page, (zz) => zz.game.scene.getScene('ui').touch.box.visible)).toBe(true);
});

test('pause and menus by touch: volume goes down too, long pages scroll (IN-16)', async ({ page }) => {
  const cdp = await boot(page);
  await page.touchscreen.tap(590, 300);
  await untilIdle(page);
  const { pause } = await controls(page);
  await page.touchscreen.tap(pause.x, pause.y);
  await page.waitForFunction(() => (window as any).__zaba.app.screen === 'pause');
  await page.waitForFunction(() => !(window as any).__zaba.game.scene.getScene('ui').touch.box.visible, undefined, { timeout: 2000 });
  const tapItem = async (index: number, side = 0) => {
    await page.waitForTimeout(150);
    const p = await page.evaluate(([i, s]) => {
      const zz = (window as any).__zaba, h = zz.game.scene.getScene('ui').hits.find((x: any) => x.index === i), k = innerWidth / zz.app.platform.viewW;
      return { x: (s ? h.split + s * 15 : h.x + h.w / 2) * k, y: (h.y + h.h / 2) * k };
    }, [index, side]);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(150);
  };
  const screen = () => z(page, (zz) => zz.app.screen);
  const music = () => z(page, (zz) => zz.app.settings.music);
  await tapItem(1);
  expect(await screen()).toBe('settings');
  const v = await music();
  await tapItem(0, -1);
  expect(await music()).toBeCloseTo(v - 0.1);
  await tapItem(0, 1);
  expect(await music()).toBeCloseTo(v);
  await tapItem(-1);
  expect(await screen()).toBe('pause');
  await tapItem(4);
  await tapItem(2);
  expect(await screen()).toBe('parent-page');
  await page.waitForTimeout(200);
  await fingers(cdp, 'touchStart', { x: 590, y: 600 });
  for (let y = 580; y >= 300; y -= 20) await fingers(cdp, 'touchMove', { x: 590, y });
  await fingers(cdp, 'touchEnd');
  await page.waitForTimeout(150);
  expect(await screen()).toBe('parent-page');
  expect(await z(page, (zz) => zz.game.scene.getScene('ui').scroll)).toBeGreaterThan(2);
});
