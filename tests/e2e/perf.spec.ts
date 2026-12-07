import { expect, test } from '@playwright/test';

/**
 * PF-01/PF-06 smoke check in the test browser (software WebGL, so slower than a real Mac):
 * 4 frogs, the stork and all critters for 10 s; reports frame rate and memory.
 */
test('frame rate with 4 frogs and the stork', async ({ page }) => {
  await page.goto('/?test&seed=5');
  await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('meadow'), undefined, { timeout: 30_000 });
  await page.evaluate(() => {
    const { app } = (window as any).__zaba;
    for (let i = 0; i < 4; i++) app.world.join();
    app.world.stork.startVisit();
  });
  const result = await page.evaluate(() => new Promise<{ fps: number; heap: number }>((resolve) => {
    let frames = 0;
    const t0 = performance.now();
    const loop = () => {
      frames++;
      if (performance.now() - t0 < 10_000) requestAnimationFrame(loop);
      else resolve({ fps: frames / ((performance.now() - t0) / 1000), heap: (performance as any).memory?.usedJSHeapSize ?? 0 });
    };
    requestAnimationFrame(loop);
  }));
  console.log(`frame rate: ${result.fps.toFixed(1)} fps, JS heap: ${(result.heap / 1048576).toFixed(1)} MB`);
  expect(result.fps).toBeGreaterThan(30);
  expect(result.heap / 1048576).toBeLessThan(300);
});
