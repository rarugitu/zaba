/**
 * Simulated gamepads for end-to-end tests: replaces navigator.getGamepads in the page.
 * Real controllers can't be plugged into a headless browser, so tests drive this fake.
 */
import type { Page } from '@playwright/test';

export async function installFakePads(page: Page) {
  await page.addInitScript(() => {
    type Pad = { id: string; index: number; connected: boolean; mapping: string; buttons: { pressed: boolean; value: number; touched: boolean }[]; axes: number[]; timestamp: number };
    const pads: (Pad | null)[] = [null, null, null, null];
    const w = window as unknown as Record<string, unknown>;
    w.__pads = {
      connect(index: number, id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)') {
        pads[index] = { id, index, connected: true, mapping: 'standard', buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0, touched: false })), axes: [0, 0, 0, 0], timestamp: performance.now() };
        window.dispatchEvent(new Event('gamepadconnected'));
      },
      disconnect(index: number) { pads[index] = null; },
      press(index: number, button: number, down = true) {
        const p = pads[index]; if (!p) return;
        p.buttons[button] = { pressed: down, value: down ? 1 : 0, touched: down };
        p.timestamp = performance.now();
      },
      axis(index: number, a: number, v: number) { const p = pads[index]; if (p) { p.axes[a] = v; p.timestamp = performance.now(); } },
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads.slice(), configurable: true });
  });
}

/** Press and release a button over a few frames. */
export async function tap(page: Page, index: number, button: number) {
  await page.evaluate(([i, b]) => (window as unknown as { __pads: { press: (i: number, b: number, d?: boolean) => void } }).__pads.press(i, b, true), [index, button]);
  await page.waitForTimeout(80);
  await page.evaluate(([i, b]) => (window as unknown as { __pads: { press: (i: number, b: number, d?: boolean) => void } }).__pads.press(i, b, false), [index, button]);
  await page.waitForTimeout(80);
}

export const B = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, select: 8, start: 9, l3: 10, home: 16 } as const;
