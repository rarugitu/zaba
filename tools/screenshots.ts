/**
 * Capture the manifest screenshots (PW-02) from the running game:
 *   npx vite preview --port 4173 &   then   node tools/screenshots.ts
 * Writes public/screenshots/meadow-wide.png and stork-wide.png at 1920×1080 (game frames at ×5).
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

delete process.env.WAYLAND_DISPLAY;
const URL = process.env.ZABA_URL ?? 'http://localhost:4173/?test&seed=3';
mkdirSync('public/screenshots', { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await page.goto(URL);
await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('meadow'), undefined, { timeout: 60_000 });
await page.evaluate(() => {
  const { app } = (window as any).__zaba;
  for (let i = 0; i < 4; i++) app.world.join();
});
await page.waitForTimeout(1500);
await page.evaluate(() => {
  const { app } = (window as any).__zaba;
  const spots = [[90, 104], [150, 150], [280, 90], [56, 56]];
  app.world.frogs.forEach((f: any, i: number) => { f.x = spots[i][0]; f.y = spots[i][1]; f.medium = i === 2 ? 'water' : 'land'; });
  app.world.frogs[1].meT = 0;
  app.world.frogs.forEach((f: any) => { f.meT = 0; });
});
await page.waitForTimeout(600);
await page.locator('canvas').screenshot({ path: 'public/screenshots/meadow-wide.png' });
await page.evaluate(() => { const { app } = (window as any).__zaba; app.world.stork.startVisit(); });
await page.waitForFunction(() => ['look', 'walk'].includes((window as any).__zaba.app.world.stork.s.state), undefined, { timeout: 30_000 });
await page.waitForTimeout(1500);
await page.locator('canvas').screenshot({ path: 'public/screenshots/stork-wide.png' });
await browser.close();
console.log('screenshots written to public/screenshots/');
