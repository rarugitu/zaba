import { expect, test, type Page } from '@playwright/test';
import { installFakePads } from './fakepad.ts';

// Chromium pretending to be Android devices. The full touch play is covered in ipad.spec.ts; these check that
// Android tablets get the same controls (D38) and phones still don't. Real tablets still need a hand test.
const z = <T>(page: Page, fn: (zz: any) => T) => page.evaluate(`(${fn.toString()})(window.__zaba)`) as Promise<T>;

async function boot(page: Page) {
  await installFakePads(page);
  await page.goto('/?test&seed=7');
  await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('ui'), undefined, { timeout: 30_000 });
}
const hasControls = (page: Page) => z(page, (zz) => zz.app.platform.touchControls as boolean);

/** An 11" Galaxy Tab S9 in landscape, with Chrome's address bar taking some of the screen. */
const tablet = { viewport: { width: 1280, height: 712 }, screen: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };

test.describe('Android tablet', () => {
  test.use({ ...tablet, userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36' });

  test('gets the on-screen controls, and a touch starts the game and steers (D38, IN-16)', async ({ page }) => {
    await boot(page);
    expect(await hasControls(page)).toBe(true);
    await page.touchscreen.tap(640, 300);
    await page.waitForFunction(() => (window as any).__zaba.app.frogFor('touch')?.state === 'idle', undefined, { timeout: 5000 });
    const left = await z(page, (zz) => { const l = zz.game.scene.getScene('ui').touch.layout, k = innerWidth / zz.app.platform.viewW; return { x: (l.wheel.x - 20) * k, y: l.wheel.y * k }; });
    const x0 = await z(page, (zz) => zz.app.frogFor('touch').x as number);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...left, id: 0 }] });
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(x0 - await z(page, (zz) => zz.app.frogFor('touch').x as number)).toBeGreaterThan(20);
  });
});

test.describe('Android tablet with Chrome asking for desktop sites', () => {
  test.use({ ...tablet, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36' });

  test('still gets the on-screen controls (D38)', async ({ page }) => {
    await boot(page);
    expect(await hasControls(page)).toBe(true);
  });
});

test.describe('Android phone', () => {
  test.use({
    viewport: { width: 915, height: 380 }, screen: { width: 915, height: 412 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  });

  test('gets no on-screen controls: phones are out of scope (§3.2)', async ({ page }) => {
    await boot(page);
    expect(await hasControls(page)).toBe(false);
  });
});

// Not Android, but the same promise: an iPhone never gets the controls, even when Safari asks for the desktop site
// and says it is a Mac with a touch screen, like an iPad does.
const iphone = { viewport: { width: 844, height: 340 }, screen: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true };
for (const [name, userAgent] of [
  ['iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'],
  ['iPhone asking for the desktop site', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'],
]) {
  test.describe(name, () => {
    test.use({ ...iphone, userAgent });

    test('gets no on-screen controls: phones are out of scope (§3.2)', async ({ page }) => {
      await boot(page);
      expect(await hasControls(page)).toBe(false);
    });
  });
}
