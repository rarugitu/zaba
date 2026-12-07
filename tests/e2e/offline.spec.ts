import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';

/**
 * PW-03: after the first visit, the game launches and runs with no server at all.
 * Uses its own preview server so it can be stopped (a real outage, not browser emulation).
 */
const PORT = 4179;
const URL = `http://127.0.0.1:${PORT}/?test`;

async function startServer(): Promise<ChildProcess> {
  const p = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { stdio: 'pipe', detached: true });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return p; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('preview server did not start');
}

test('works offline after the first visit (PW-03)', async ({ page }) => {
  const server = await startServer();
  try {
    await page.goto(URL);
    await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('meadow'), undefined, { timeout: 30_000 });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
    await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('meadow'), undefined, { timeout: 30_000 });
  } finally {
    process.kill(-server.pid!, 'SIGTERM');
  }
  await new Promise((r) => setTimeout(r, 800));
  let serverGone = false;
  try { await fetch(`http://127.0.0.1:${PORT}/`); } catch { serverGone = true; }
  expect(serverGone).toBe(true);
  // No server now: the service worker serves everything.
  await page.reload();
  await page.waitForFunction(() => (window as any).__zaba?.game.scene.isActive('meadow'), undefined, { timeout: 30_000 });
  // And the game is playable: a frog can join.
  await page.evaluate(() => (window as any).__zaba.app.world.join());
  expect(await page.evaluate(() => (window as any).__zaba.app.world.frogs.length)).toBe(1);
});
