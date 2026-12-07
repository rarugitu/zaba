/**
 * Controller diagnostics (M0 compatibility table): open the game with ?padtest to see, for every controller,
 * the raw values the browser reports and what Żaba makes of them. Helps find mapping problems on real devices.
 */
import type { App } from './app.ts';
import { profileFor } from '../input/profiles.ts';
import { store } from './storage.ts';

export function startPadTest(app: App) {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9;margin:0;padding:8px 10px;max-width:96vw;background:rgba(31,36,51,.88);color:#fbf7ef;font:12px/1.4 ui-monospace,monospace;border-radius:6px;pointer-events:none;white-space:pre-wrap';
  document.body.append(box);
  const fmt = (v: number) => (v >= 0 ? ' ' : '') + v.toFixed(2);
  // Per pad: when the browser last delivered a new report, and the lowest/highest value seen on each axis.
  const seen = new Map<string, { ts: number; changedAt: number; reports: number; min: number[]; max: number[] }>();
  setInterval(() => {
    const lines: string[] = [`Żaba controller test — ${navigator.userAgent.match(/(Edg|Chrome|Firefox|Version)\/[\d.]+/g)?.join(' ') ?? ''}`];
    const pads = Array.from(navigator.getGamepads?.() ?? []);
    if (!pads.some(Boolean)) lines.push('No controller visible yet: press a button on it.');
    for (const p of pads) {
      if (!p) continue;
      const c = app.input.controllers.get(`pad:${p.index}:${p.id}`);
      const k = `${p.index}:${p.id}`;
      const now = performance.now();
      let h = seen.get(k);
      if (!h) { h = { ts: p.timestamp, changedAt: now, reports: 0, min: [...p.axes], max: [...p.axes] }; seen.set(k, h); }
      if (p.timestamp !== h.ts) { h.ts = p.timestamp; h.changedAt = now; h.reports++; }
      p.axes.forEach((v, i) => { h!.min[i] = Math.min(h!.min[i] ?? v, v); h!.max[i] = Math.max(h!.max[i] ?? v, v); });
      const age = now - h.changedAt;
      const prof = profileFor(p, store.profiles());
      lines.push('',
        `#${p.index} ${p.id}`,
        `  mapping: "${p.mapping}"  family: ${c?.family ?? '?'}  axes ${p.axes.length}  buttons ${p.buttons.length}`,
        `  last update from controller: ${age < 1000 ? `${Math.round(age)} ms` : `${(age / 1000).toFixed(1)} s`} ago (${h.reports} updates so far)`,
        `  raw axes: ${p.axes.map(fmt).join(' ')}`,
        `  min seen: ${h.min.map(fmt).join(' ')}`,
        `  max seen: ${h.max.map(fmt).join(' ')}`,
        `  rest:     ${(c?.rest ?? []).map((r) => (Number.isNaN(r) ? '  n/a' : fmt(r))).join(' ')}`,
        `  pressed buttons: ${p.buttons.map((b, i) => (b.pressed ? `${i}${b.value > 0 && b.value < 1 ? `(${b.value.toFixed(2)})` : ''}` : '')).filter(Boolean).join(' ') || '-'}`,
        `  profile: L(${prof.axes.lx},${prof.axes.ly}) R(${prof.axes.rx},${prof.axes.ry})${prof.hatAxis !== undefined ? ` hat ${prof.hatAxis}` : ''}`,
        `  game sees: move ${fmt(c?.mx ?? 0)},${fmt(c?.my ?? 0)} stick ${c?.stickOn ? 'ON' : 'off'} held [${[...(c?.held ?? [])].join(' ')}]`,
        `  frog: ${app.bindings.has(c?.key ?? '') ? 'yes' : 'no'}`);
    }
    box.textContent = lines.join('\n');
  }, 100);
}
