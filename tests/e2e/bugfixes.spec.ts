import { expect, test } from '@playwright/test';
import { B, installFakePads, tap } from './fakepad.ts';

async function boot(page: import('@playwright/test').Page) {
  await installFakePads(page);
  await page.goto('/?test&seed=7');
  await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('ui'), undefined, { timeout: 30_000 });
}

test('releasing the stick stops the frog, even if the stick rests off-centre', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle');
  await page.evaluate(() => (window as any).__pads.axis(0, 0, -1));
  await page.waitForTimeout(600);
  // A worn stick springs back only to -0.3.
  await page.evaluate(() => (window as any).__pads.axis(0, 0, -0.3));
  await page.waitForTimeout(400); // let the current hop finish
  const x1 = await page.evaluate(() => (window as any).__zaba.app.world.frogs[0].x);
  await page.waitForTimeout(1500);
  const x2 = await page.evaluate(() => (window as any).__zaba.app.world.frogs[0].x);
  expect(Math.abs(x2 - x1)).toBeLessThan(1);
});

test('frogs never disappear under the canopy at the top', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle');
  await page.evaluate(() => (window as any).__pads.axis(0, 1, -1));
  await page.waitForTimeout(4000);
  const y = await page.evaluate(() => (window as any).__zaba.app.world.frogs[0].y);
  expect(y).toBeGreaterThanOrEqual(46);
});

test('sound works when the browser runs audio at 48 kHz (Macs)', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (m) => { if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text()); });
  // Simulate a browser that ignores the requested rate and runs the context at 48 kHz.
  await page.addInitScript(() => {
    const Real = window.AudioContext;
    (window as any).AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super({ ...o, sampleRate: 48000 }); } };
  });
  await boot(page);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__zaba.app.audio.running === true, undefined, { timeout: 5000 });
  expect(warnings.filter((w) => /audio init failed|reverb disabled/i.test(w))).toEqual([]);
});

test('a quick D-pad tap or stick flick makes exactly one hop', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => (window as any).__pads.connect(0));
  await tap(page, 0, B.south);
  await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle');
  await page.evaluate(() => { const f = (window as any).__zaba.app.world.frogs[0]; f.x = 72; f.y = 136; });
  const hopsDuring = async (fn: () => Promise<void>) => {
    await page.evaluate(() => {
      const win = window as any, w = win.__zaba.app.world;
      win.__hops = 0;
      if (!win.__hopCounter) { win.__hopCounter = true; const step = w.step.bind(w); w.step = (m: unknown) => { step(m); if (w.events.some((e: any) => e.id === 'sfx-hop')) win.__hops++; }; }
    });
    await fn();
    await page.waitForTimeout(800);
    return page.evaluate(() => (window as any).__hops);
  };
  // D-pad right held for 0.3 s (longer than one hop).
  expect(await hopsDuring(async () => {
    await page.evaluate(() => (window as any).__pads.press(0, 15, true));
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as any).__pads.press(0, 15, false));
  })).toBe(1);
  // A stick flick of 0.3 s.
  expect(await hopsDuring(async () => {
    await page.evaluate(() => (window as any).__pads.axis(0, 0, 1));
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as any).__pads.axis(0, 0, 0));
  })).toBe(1);
});

test('a non-standard controller with a trigger axis resting at -1 does not move the frog', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const p = (window as any).__pads;
    p.connect(0, 'Generic HID Gamepad (Vendor: 1234 Product: 5678)');
    const pads = (navigator as any).getGamepads();
    pads[0].mapping = '';
    pads[0].axes = [0, 0, 0, 0, -1, -1, 0, 0, 0, 1.2857];
  });
  await tap(page, 0, 0);
  await page.waitForFunction(() => (window as any).__zaba.app.world.frogs[0]?.state === 'idle');
  const x1 = await page.evaluate(() => (window as any).__zaba.app.world.frogs[0].x);
  const y1 = await page.evaluate(() => (window as any).__zaba.app.world.frogs[0].y);
  await page.waitForTimeout(1500);
  const [x2, y2] = await page.evaluate(() => { const f = (window as any).__zaba.app.world.frogs[0]; return [f.x, f.y]; });
  expect(Math.hypot(x2 - x1, y2 - y1)).toBeLessThan(1);
});

test('?padtest shows the controller diagnostics', async ({ page }) => {
  await installFakePads(page);
  await page.goto('/?padtest');
  await page.evaluate(() => (window as any).__pads.connect(0));
  await page.waitForTimeout(400);
  await expect(page.locator('pre')).toContainText('Żaba controller test');
  await expect(page.locator('pre')).toContainText('raw axes');
});
