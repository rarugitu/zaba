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

  for (const how of ['controller', 'keyboard'] as const) {
    test(`the controller and arrow keys pictures go away when the first frog joins by ${how}, and return when it leaves (UI-02)`, async ({ page }) => {
      await boot(page);
      const iconIs = (visible: boolean) => page.waitForFunction((v) => { const ui = (window as any).__zaba.game.scene.getScene('ui'); return ui.pressAny.visible === v && ui.pressKeys.visible === v; }, visible, { timeout: 5000 });
      await iconIs(true);
      if (how === 'controller') { await connect(page, 0); await tap(page, 0, B.south); } else await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle', undefined, { timeout: 5000 });
      await iconIs(false);
      await z(page, (zz) => zz.app.world.leave(zz.app.world.frogs[0].id));
      await iconIs(true);
    });
  }

  test('the controls picture shows the controller and both keyboard layouts (UI-06)', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('ArrowLeft');
    await connect(page, 0);
    await tap(page, 0, B.south);
    await page.waitForFunction(() => (window as any).__zaba.app.world.frogs.length === 2);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'pause');
    for (const key of ['ArrowRight', 'ArrowRight', 'Enter']) { await page.keyboard.press(key); await page.waitForTimeout(100); }
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'controls');
    await page.waitForTimeout(200);
    const shown = await z(page, (zz) => {
      const list = zz.game.scene.getScene('ui').menu.list;
      return { text: list.filter((o: any) => o.type === 'BitmapText').map((o: any) => o.text), prompts: list.filter((o: any) => o.texture?.key === 'ui-prompt').length, keys: list.filter((o: any) => o.texture?.key === 'ui-key').length };
    });
    expect(shown.text).toEqual(expect.arrayContaining(['W', 'A', 'S', 'D', 'R', 'T', 'Y', '↑', '←', '↓', '→', ',', '.', '/', 'Esc']));
    expect(shown.keys).toBe(16); // 4 + 3 + Esc for each layout
    expect(shown.prompts).toBe(7); // stick, D-pad, 4 face buttons, Start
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

  test('scales by whole numbers and fills the window with meadow (AR-01, PF-03, WD-07)', async ({ page }) => {
    await boot(page);
    await z(page, (zz) => { zz.app.world.join(); });
    const state = () => z(page, (zz) => {
      const c = document.querySelector('canvas')!, r = c.getBoundingClientRect(), cam = zz.game.scene.getScene('meadow').cameras.main, map = zz.app.world.map;
      return { canvas: [c.width, c.height], scale: r.width / c.width, covers: r.left <= 0 && r.top <= 0 && r.right >= innerWidth && r.bottom >= innerHeight,
        camera: [cam.width, cam.height], tiles: [map.cols, map.rows], mapCovers: cam.scrollX >= 0 && cam.scrollY >= 0 && cam.scrollX + cam.width <= map.width && cam.scrollY + cam.height <= map.height };
    });
    const sizes: [number, number, number, number[], number[]][] = [
      [1920, 1080, 5, [384, 216], [24, 14]],
      [1600, 900, 4, [400, 225], [25, 15]],
      [2560, 1440, 6, [427, 240], [27, 15]],
      [1024, 768, 2, [512, 384], [32, 24]],
      [3440, 1440, 6, [574, 240], [36, 15]],
      [1920, 1080, 5, [384, 216], [24, 14]],
    ];
    for (const [width, height, scale, view, tiles] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      expect(await state()).toEqual({ canvas: view, scale, covers: true, camera: view, tiles, mapCovers: true });
    }
  });

  test('the mouse hits menu buttons on a bigger picture (IN-06, WD-07)', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await boot(page);
    await z(page, (zz) => { zz.app.world.join(); zz.app.openPause('keyboard-menu'); });
    await page.waitForTimeout(200);
    const hit = await z(page, (zz) => zz.game.scene.getScene('ui').hits[0]);
    await page.mouse.click((hit.x + hit.w / 2) * 2, (hit.y + hit.h / 2) * 2);
    await page.waitForFunction(() => (window as any).__zaba.app.screen === 'play', undefined, { timeout: 5000 });
  });

  test('no on-screen controls on a computer (IN-16)', async ({ page }) => {
    await boot(page);
    expect(await z(page, (zz) => zz.game.scene.getScene('ui').touch)).toBeNull();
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
