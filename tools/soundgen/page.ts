/** Builds art/preview/sounds.html: the sound preview page (SG-07). It drives the real engine. */
import { MUSIC_IDS, SFX_IDS } from '../../src/assets/spec.ts';

export interface PageInfo { genMs: number; sfxSeconds: Record<string, number>; musicSeconds: Record<string, number> }

const GROUPS: [string, (id: string) => boolean][] = [
  ['Frog', (id) => /^sfx-(hop|leap|land|splash|swim|dive|surface|tongue|gulp|croak|chorus|boing|high-five|crouch|snore|wake|join|leave)/.test(id)],
  ['World', (id) => /^sfx-(flower|mushroom|grass|lily|dandelion|reeds|bush|fish|snail|hedgehog|dragonfly)/.test(id)],
  ['Stork', (id) => id.startsWith('sfx-stork')],
  ['Nature beds (loops)', (id) => id.startsWith('amb-')],
  ['UI', (id) => id.startsWith('ui-')],
];

export function buildPage(info: PageInfo): string {
  const sfxRows = GROUPS.map(([name, test]) => {
    const ids = SFX_IDS.filter(test);
    return `<h3>${name}</h3><div class="grid">${ids.map((id) => `
      <div class="snd"><button data-sfx="${id}">▶ ${id}</button>
        <small>${info.sfxSeconds[id].toFixed(2)} s</small>
        <audio controls preload="none" src="sounds/${id}.wav"></audio></div>`).join('')}</div>`;
  }).join('');
  const musicRows = MUSIC_IDS.map((id) => `
      <div class="snd"><button data-music="${id}">▶ ${id}</button>
        ${id === 'mus-chorus' ? '<button data-stinger="mus-chorus">stinger over music</button>' : ''}
        <small>${info.musicSeconds[id].toFixed(1)} s</small>
        <audio controls preload="none" src="sounds/${id}.wav"></audio></div>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Żaba — sound preview</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; background: #f4f1e6; color: #2d3a26; margin: 24px; }
  h1 { margin: 0 0 4px; } h2 { margin-top: 28px; border-bottom: 2px solid #b8c99a; }
  .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; background: #e5ecd4; padding: 10px; border-radius: 8px; position: sticky; top: 0; z-index: 1; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 8px; }
  .snd { background: #fffdf5; border-radius: 6px; padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .snd audio { height: 28px; width: 100%; }
  button { font: inherit; padding: 4px 10px; border-radius: 6px; border: 1px solid #8aa06a; background: #fff; cursor: pointer; }
  button:hover { background: #eef5dc; } small { color: #6b7a5c; }
  #state.off { color: #b0502a; font-weight: bold; } #state.on { color: #3c8a2e; font-weight: bold; }
  progress { width: 160px; }
</style></head><body>
<h1>Żaba — sound preview</h1>
<p>Every sound is synthesized by <code>src/audio</code>. Buttons use the real in-game engine (with limiter and reverb);
the players below each button are the offline WAV renders (<code>npm run sounds:preview</code>).
Node generation time for everything: <b>${info.genMs.toFixed(0)} ms</b>. Browser generation time: <b id="gen">…</b></p>
<div class="bar">
  <progress id="prog" max="1" value="0"></progress>
  <span>Sound: <span id="state" class="off">off — click anywhere</span></span>
  <label>Music <input id="music" type="range" min="0" max="1" step="0.05" value="0.5"></label>
  <label>Effects <input id="sfx" type="range" min="0" max="1" step="0.05" value="0.8"></label>
  <label><input id="muted" type="checkbox"> mute</label>
  <label><input id="paused" type="checkbox"> paused</label>
  <label><input id="hidden" type="checkbox"> hidden</label>
  <label><input id="amb" type="checkbox"> nature beds</label>
  <button data-music="">■ stop music</button>
</div>
<h2>Music</h2>
<p>Switching tracks crossfades (1.5 s). Try meadow → stork → meadow, and the chorus stinger over a loop.</p>
<div class="grid">${musicRows}</div>
<h2>Croaks and chimes (engine API)</h2>
<div class="grid"><div class="snd">
  ${[0, 1, 2, 3].map((p) => `<button data-croak="${p}">croak P${p + 1}</button><button data-croak-short="${p}">short</button>`).join('')}
</div><div class="snd">
  ${[0, 1, 2, 3].map((p) => `<button data-join="${p}">join P${p + 1}</button>`).join('')}
  <button id="chord">all four croaks (C6 chord)</button><button id="mash">croak mash ×12</button><button id="flood">voice cap: 30 hops</button>
</div></div>
<h2>Sound effects</h2>
${sfxRows}
<script type="module">
  import { AudioEngine } from '/src/audio/engine.ts';
  const engine = new AudioEngine();
  window.engine = engine;
  const $ = (id) => document.getElementById(id);
  const t0 = performance.now();
  engine.init((p) => { $('prog').value = p; }).then(() => {
    $('gen').textContent = (performance.now() - t0).toFixed(0) + ' ms';
    refresh();
  });
  const refresh = () => {
    $('state').textContent = engine.running ? 'on' : 'off — click anywhere';
    $('state').className = engine.running ? 'on' : 'off';
  };
  setInterval(refresh, 300);
  const settings = () => engine.setSettings({ music: +$('music').value, sfx: +$('sfx').value, muted: $('muted').checked });
  for (const id of ['music', 'sfx', 'muted']) $(id).addEventListener('input', settings);
  $('paused').addEventListener('change', (e) => engine.setPaused(e.target.checked));
  $('hidden').addEventListener('change', (e) => engine.setHidden(e.target.checked));
  $('amb').addEventListener('change', (e) => engine.setAmbience(e.target.checked));
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    await engine.resume();
    refresh();
    if (!b) return;
    const d = b.dataset;
    if (d.sfx) engine.play(d.sfx);
    if (d.music !== undefined) engine.setMusic(d.music === 'mus-chorus' ? null : d.music || null);
    if (d.music === 'mus-chorus' || d.stinger) engine.stinger('mus-chorus');
    if (d.croak) engine.croak(+d.croak, false, (+d.croak - 1.5) / 2);
    if (d.croakShort) engine.croak(+d.croakShort, true, (+d.croakShort - 1.5) / 2);
    if (d.join) engine.joinChime(+d.join);
    if (b.id === 'chord') [0, 1, 2, 3].forEach((p, i) => setTimeout(() => engine.croak(p, false, (p - 1.5) / 2), i * 60));
    if (b.id === 'mash') for (let i = 0; i < 12; i++) setTimeout(() => engine.croak(i % 4, i % 3 === 0), i * 70);
    if (b.id === 'flood') for (let i = 0; i < 30; i++) setTimeout(() => engine.play('sfx-hop', { pan: Math.sin(i) }), i * 20);
  });
</script>
</body></html>
`;
}
