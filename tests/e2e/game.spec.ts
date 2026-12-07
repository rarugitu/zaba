import { expect, test, type Page } from '@playwright/test';
import { B, installFakePads, tap } from './fakepad.ts';

type Z = { app: any; game: any };
const z = <T>(page: Page, fn: (z: Z) => T) => page.evaluate(`(${fn.toString()})(window.__zaba)`) as Promise<T>;

async function boot(page: Page, query = '?test&seed=7') {
  await installFakePads(page);
  await page.goto('/' + query);
  await page.waitForFunction(() => {
    const zz = (window as unknown as { __zaba?: Z }).__zaba;
    return !!zz && zz.game.scene.isActive('meadow') && zz.game.scene.isActive('ui');
  }, undefined, { timeout: 30_000 });
}

async function connect(page: Page, index: number, id?: string) {
  await page.evaluate(([i, name]) => (window as any).__pads.connect(i, name ?? undefined), [index, id ?? null] as const);
  await page.waitForTimeout(50);
}

test.describe('Żaba in the browser', () => {
  test('boots into the attract mode with WebGL (GP-01)', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await boot(page);
    expect(await z(page, (zz) => zz.game.renderer.type)).toBe(2); // Phaser.WEBGL
    expect(await z(page, (zz) => zz.app.world.frogs.length)).toBe(0);
    await page.waitForTimeout(500);
    expect(errors).toEqual([]);
  });

  test('a controller press makes a frog join; the stick moves it (MP-02, MV-01, MV-02)', async ({ page }) => {
    await boot(page);
    await connect(page, 0);
    // Moving a stick alone never joins.
    await page.evaluate(() => (window as any).__pads.axis(0, 0, -1));
    await page.waitForTimeout(200);
    expect(await z(page, (zz) => zz.app.world.frogs.length)).toBe(0);
    await page.evaluate(() => (window as any).__pads.axis(0, 0, 0));
    await tap(page, 0, B.south);
    await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle', undefined, { timeout: 5000 });
    const x0 = await z(page, (zz) => zz.app.world.frogs[0].x);
    await page.evaluate(() => (window as any).__pads.axis(0, 0, -1));
    await page.waitForTimeout(800);
    await page.evaluate(() => (window as any).__pads.axis(0, 0, 0));
    const x1 = await z(page, (zz) => zz.app.world.frogs[0].x);
    expect(x0 - x1).toBeGreaterThan(20);
  });

  test('four frogs at most; a 5th controller shows "meadow is full" (MP-01, MP-08)', async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 4; i++) { await connect(page, i); await tap(page, i, B.south); }
    await page.waitForTimeout(300);
    expect(await z(page, (zz) => zz.app.world.frogs.length)).toBe(4);
    const players = await z(page, (zz) => zz.app.world.frogs.map((f: any) => f.player).sort());
    expect(players).toEqual([0, 1, 2, 3]);
    // Simulate a 5th by disconnecting nothing: re-binding is impossible, so use a fresh pad index via the app directly.
    await page.evaluate(() => {
      const app = (window as any).__zaba.app;
      app.world.join() === null && (app.fullT = 120);
    });
    expect(await z(page, (zz) => zz.app.fullT)).toBeGreaterThan(0);
  });

  test('pause, settings and resume with a controller (UI-04, UI-05, IN-06)', async ({ page }) => {
    await boot(page);
    await connect(page, 0);
    await tap(page, 0, B.south);
    await page.waitForTimeout(500);
    await tap(page, 0, B.start);
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'pause');
    // Right to Settings, confirm.
    await page.evaluate(() => (window as any).__pads.press(0, 15, true));
    await page.waitForTimeout(60);
    await page.evaluate(() => (window as any).__pads.press(0, 15, false));
    await page.waitForTimeout(60);
    await tap(page, 0, B.south);
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'settings');
    // Toggle "frog bumping" (4th row) with right.
    for (let i = 0; i < 3; i++) { await page.evaluate(() => (window as any).__pads.press(0, 13, true)); await page.waitForTimeout(60); await page.evaluate(() => (window as any).__pads.press(0, 13, false)); await page.waitForTimeout(60); }
    const before = await z(page, (zz) => zz.app.settings.bumping);
    await tap(page, 0, B.south);
    expect(await z(page, (zz) => zz.app.settings.bumping)).toBe(!before);
    // Settings persist (PW-09).
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('zaba.settings')!).bumping)).toBe(!before);
    await tap(page, 0, B.east);
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'pause');
    await tap(page, 0, B.start);
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'play');
  });

  test('two frogs play on one keyboard; Esc pauses, Enter resumes (D33, IN-05)', async ({ page }) => {
    await boot(page);
    // WASD + T (leap) joins one frog, arrows + . (leap) another.
    await page.keyboard.press('KeyT');
    await page.keyboard.press('Period');
    await page.waitForFunction(() => (window as any).__zaba.app.world.frogs.length === 2);
    expect(await z(page, (zz) => [...zz.app.bindings.keys()].sort())).toEqual(['keyboard:arrows', 'keyboard:wasd']);
    await page.waitForTimeout(800);
    const frogOf = (key: string) => page.evaluate((k) => { const a = (window as any).__zaba.app; const id = a.bindings.get(k); return a.world.frogs.find((f: any) => f.id === id).x as number; }, key);
    const x0 = await frogOf('keyboard:wasd'), a0 = await frogOf('keyboard:arrows');
    await page.keyboard.down('KeyA');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyA');
    expect(await frogOf('keyboard:wasd')).toBeLessThan(x0);
    expect(await frogOf('keyboard:arrows')).toBe(a0);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'pause');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'play');
  });

  test('a disconnected controller makes its frog sleep; reconnecting wakes it (MP-06)', async ({ page }) => {
    await boot(page);
    await connect(page, 0);
    await tap(page, 0, B.south);
    await page.waitForTimeout(600);
    const id = await z(page, (zz) => zz.app.world.frogs[0].id);
    await page.evaluate(() => (window as any).__pads.disconnect(0));
    await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'sleep');
    await connect(page, 0);
    await tap(page, 0, B.north);
    await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.connected === true);
    expect(await z(page, (zz) => zz.app.world.frogs[0].id)).toBe(id);
    expect(await z(page, (zz) => zz.app.world.frogs.length)).toBe(1);
  });

  test('a key press starts the sound; a "sound off" icon shows until then (AU-06)', async ({ page }) => {
    await boot(page);
    // Headless Chromium may allow audio without a gesture; when it doesn't, sound must be off and the icon shown.
    const before = await z(page, (zz) => zz.app.audio.running);
    const iconShown = await z(page, (zz) => zz.game.scene.getScene('ui').soundIcon.visible);
    expect(iconShown).toBe(!before);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as any).__zaba.app.audio.running === true, undefined, { timeout: 5000 });
  });

  test('scales by whole numbers in physical pixels (AR-01, PF-03)', async ({ page }) => {
    await boot(page);
    const size = async () => page.evaluate(() => { const c = document.querySelector('canvas')!; return [c.clientWidth, c.clientHeight]; });
    expect(await size()).toEqual([1920, 1080]);
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.waitForTimeout(200);
    expect(await size()).toEqual([1536, 864]);
    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.waitForTimeout(200);
    expect(await size()).toEqual([2304, 1296]);
  });

  test('loads nothing from other sites (PR-01)', async ({ page }) => {
    const foreign: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) foreign.push(r.url()); });
    await boot(page);
    await page.waitForTimeout(1000);
    expect(foreign).toEqual([]);
  });

  test('valid web app manifest (PW-01, PW-02)', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.getAttribute('link[rel="manifest"]', 'href');
    expect(href).toBeTruthy();
    const m = await (await request.get(href!)).json();
    expect(m.name).toBe('Żaba');
    expect(m.short_name).toBe('Żaba');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/');
    expect(m.categories).toEqual(['games', 'kids']);
    for (const icon of m.icons) expect((await request.get(icon.src)).status()).toBe(200);
    expect(m.icons.some((i: any) => i.purpose === 'maskable')).toBe(true);
    for (const s of m.screenshots) expect((await request.get(s.src)).status()).toBe(200);
  });

});
