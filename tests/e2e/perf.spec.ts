import { expect, test } from '@playwright/test';

/**
 * PF-01/PF-06 smoke check in the test browser (software WebGL, so slower than a real Mac):
 * 4 frogs, the stork and all critters for 10 s; reports frame rate and memory.
 *
 * In CI (GitHub Actions sets CI=true) the frame rate is REPORT-ONLY: shared runners render WebGL in
 * software at unpredictable speeds, so a slow runner must not block a deploy. The real 60 fps check
 * is done on the reference Mac (PF-01). Memory is still asserted everywhere.
 */
const REPORT_ONLY_FPS = !!process.env.CI;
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
  const summary = `frame rate: ${result.fps.toFixed(1)} fps, JS heap: ${(result.heap / 1048576).toFixed(1)} MB`;
  console.log(summary);
  test.info().annotations.push({ type: 'performance', description: summary });
  if (REPORT_ONLY_FPS) {
    if (result.fps <= 30) test.info().annotations.push({ type: 'warning', description: `low frame rate in CI (${result.fps.toFixed(1)} fps), not failing` });
  } else {
    expect(result.fps).toBeGreaterThan(30);
  }
  expect(result.heap / 1048576).toBeLessThan(300);
});
