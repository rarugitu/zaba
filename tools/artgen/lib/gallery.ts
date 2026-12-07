/**
 * Preview gallery (AG-06). Written to art/preview/index.html; open it through the dev server:
 *   npm run dev  →  http://localhost:5173/art/preview/index.html
 * Shows every sheet and animation at ×4/×5 on grass, water and tall grass, the four players side by side,
 * and color-blindness simulations.
 */
export function buildGallery(ids: string[]): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Żaba — asset preview gallery</title>
<style>
  body { font: 14px system-ui, sans-serif; background: #1f2433; color: #fbf7ef; margin: 16px; }
  h1 { font-size: 20px; } h2 { font-size: 15px; margin: 24px 0 6px; }
  .bar { position: sticky; top: 0; background: #1f2433; padding: 8px 0; z-index: 2; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  .asset { background: #2b3146; border-radius: 6px; padding: 10px; margin: 10px 0; }
  .anims { display: flex; flex-wrap: wrap; gap: 10px; }
  .anim { text-align: center; font-size: 11px; color: #b9c0cc; }
  canvas { image-rendering: pixelated; display: block; }
  .sheet { margin-top: 8px; background: repeating-conic-gradient(#3b4257 0 25%, #2b3146 0 50%) 0 0 / 16px 16px; }
  .players { display: flex; gap: 12px; }
  label { cursor: pointer; }
  #cvd-wrap.deut { filter: url(#deut); } #cvd-wrap.prot { filter: url(#prot); } #cvd-wrap.trit { filter: url(#trit); }
</style></head>
<body>
<svg width="0" height="0" style="position:absolute">
  <filter id="deut"><feColorMatrix type="matrix" values="0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0"/></filter>
  <filter id="prot"><feColorMatrix type="matrix" values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"/></filter>
  <filter id="trit"><feColorMatrix type="matrix" values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"/></filter>
</svg>
<h1>Żaba — asset preview gallery</h1>
<div class="bar">
  Background:
  <label><input type="radio" name="bg" value="grass" checked> grass</label>
  <label><input type="radio" name="bg" value="water"> water</label>
  <label><input type="radio" name="bg" value="tall"> tall grass</label>
  &nbsp; Scale: <select id="scale"><option>4</option><option selected>5</option><option>3</option></select>
  &nbsp; Vision: <select id="cvd"><option value="">normal</option><option value="deut">deuteranopia</option><option value="prot">protanopia</option><option value="trit">tritanopia</option></select>
  &nbsp; <label><input type="checkbox" id="showSheets"> show full sheets</label>
</div>
<div id="cvd-wrap"><div id="players"></div><div id="list"></div></div>
<script type="module">
const IDS = ${JSON.stringify(ids)};
const BASE = '/assets/gen/';
const BG = { grass: '#47913f', water: '#23808a', tall: '#2d6b3b' };
let bg = 'grass', scale = 5;
const loaded = {};
async function load(id) {
  if (loaded[id]) return loaded[id];
  const json = await (await fetch(BASE + id + '.json')).json();
  const img = new Image(); img.src = BASE + id + '.png'; await img.decode();
  return (loaded[id] = { json, img });
}
const players = [];
function rowOf(json, variant, anim, facing) {
  return json.rowIndex[(variant ?? '-') + '|' + anim + '|' + (facing ?? '-')];
}
function makeAnim(a, variant, anim, facing) {
  const { json, img } = a;
  const c = document.createElement('canvas');
  c.width = json.w; c.height = json.h;
  const ctx = c.getContext('2d');
  const spec = json.anims.find((x) => x.name === anim);
  const row = rowOf(json, variant, anim, facing);
  const start = performance.now();
  function draw(t) {
    const n = spec.frames, ms = spec.ms || 1e9;
    let f = Math.floor((t - start) / ms);
    f = spec.loop === true ? f % n : Math.min(n - 1, f % (n + 4));
    ctx.fillStyle = BG[bg]; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, f * json.w, row * json.h, json.w, json.h, 0, 0, json.w, json.h);
    c.style.width = json.w * scale + 'px';
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return c;
}
async function render() {
  const list = document.getElementById('list'); list.innerHTML = '';
  const pl = document.getElementById('players'); pl.innerHTML = '<h2>Four players side by side (idle, hop, croak, swim)</h2>';
  const row = document.createElement('div'); row.className = 'players'; pl.append(row);
  for (const id of ['frog-p1', 'frog-p2', 'frog-p3', 'frog-p4']) {
    if (!IDS.includes(id)) continue;
    const a = await load(id);
    for (const [anim, facing] of [['idle', 'D'], ['hop', 'S'], ['croak', 'D'], ['swim', 'D']]) row.append(makeAnim(a, null, anim, facing));
  }
  for (const id of IDS) {
    let a; try { a = await load(id); } catch { continue; }
    const box = document.createElement('div'); box.className = 'asset';
    box.innerHTML = '<b>' + id + '</b> — ' + a.json.w + '×' + a.json.h + ', anchor ' + a.json.anchor.join(',') + ', source: ' + a.json.source;
    const anims = document.createElement('div'); anims.className = 'anims';
    for (const variant of a.json.variants ?? [null]) for (const s of a.json.anims) for (const facing of (s.facings.length ? s.facings : [null])) {
      const cell = document.createElement('div'); cell.className = 'anim';
      cell.append(makeAnim(a, variant, s.name, facing));
      cell.append((variant ? variant + ' ' : '') + s.name + (facing ? ' ' + facing : ''));
      anims.append(cell);
    }
    box.append(anims);
    if (document.getElementById('showSheets').checked) {
      const sc = document.createElement('canvas'); sc.className = 'sheet';
      sc.width = a.img.width; sc.height = a.img.height; sc.getContext('2d').drawImage(a.img, 0, 0);
      sc.style.width = a.img.width * 3 + 'px'; box.append(sc);
    }
    list.append(box);
  }
}
document.querySelectorAll('input[name=bg]').forEach((r) => r.onchange = () => { bg = r.value; });
document.getElementById('scale').onchange = (e) => { scale = +e.target.value; };
document.getElementById('cvd').onchange = (e) => { document.getElementById('cvd-wrap').className = e.target.value; };
document.getElementById('showSheets').onchange = render;
render();
</script>
</body></html>
`;
}
