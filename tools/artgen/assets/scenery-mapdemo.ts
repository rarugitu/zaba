/**
 * Compose the PRD §6.1 map template from the generated scenery sheets, to judge the meadow as a whole.
 *   node tools/artgen/main.ts --only=<scenery ids>   (first)
 *   node tools/artgen/assets/scenery-mapdemo.ts [frame=0]
 * Output: art/preview/peek/meadow-demo.png (384×224, scaled ×3). The game itself is not affected.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG, encodeRGBA } from '../lib/palette.ts';
import { hashSeed, rng } from '../lib/pixel.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const GEN = join(ROOT, 'public/assets/gen');
const FRAME = Number(process.argv[2] ?? 0);
const SCALE = 3;

const MAP = [
  '^^^^^^^^^^^^^^^^^^^^^^^^',
  '^T^^T^^^^^T^^^^^^T^^^^T^',
  'T,,"",,*,,,,d,,,,,,,,,,T',
  'B,""""",,m,,,,,,|~~~~|,B',
  'B,,"",,,mm,,*,,~~o~~~~,B',
  'T,,,,,,,,,,,,,~~~~~o~~|T',
  'B,*,,s,,,,,,,,~o~~S~~~,B',
  'T,,,,,,,,==,,,,~~~~o~~,T',
  'B,,d,,,,,,,,*,,|~~~~~,,B',
  'B,*,,,,r,,,,,,,,,,,,*,,B',
  'T,,,"""",,,,,R,,,,""",,T',
  'B,,,"""",*,,,,,,,,"""",B',
  'B,m,,,,,,,,,,,d,,,,,,,,B',
  'BB""BB""BBB""BB""BBB""BB',
];
const W = 24, H = 14, PW = W * 16, PH = H * 16;

interface Sheet { w: number; h: number; data: Uint8Array; json: { w: number; h: number; anchor: [number, number]; rowIndex: Record<string, number>; anims: { name: string; frames: number }[] } }
const sheets = new Map<string, Sheet | null>();
function sheet(id: string): Sheet | null {
  if (!sheets.has(id)) {
    const png = join(GEN, `${id}.png`);
    if (!existsSync(png)) { sheets.set(id, null); return null; }
    const img = decodePNG(readFileSync(png));
    sheets.set(id, { ...img, json: JSON.parse(readFileSync(join(GEN, `${id}.json`), 'utf8')) });
  }
  return sheets.get(id)!;
}

const out = new Float64Array(PW * PH * 3);
function put(x: number, y: number, r: number, g: number, b: number, a: number) {
  if (x < 0 || y < 0 || x >= PW || y >= PH || a === 0) return;
  const i = (y * PW + x) * 3, k = a / 255;
  out[i] = out[i] * (1 - k) + r * k; out[i + 1] = out[i + 1] * (1 - k) + g * k; out[i + 2] = out[i + 2] * (1 - k) + b * k;
}

/** Draw a frame with its top-left at (x, y). */
function drawAt(id: string, x: number, y: number, anim: string, frame = 0, variant: string | null = null, facing: string | null = null) {
  const s = sheet(id);
  if (!s) return;
  const row = s.json.rowIndex[`${variant ?? '-'}|${anim}|${facing ?? '-'}`];
  if (row === undefined) throw new Error(`${id}: no row for ${variant}|${anim}`);
  const a = s.json.anims.find((q) => q.name === anim)!;
  const f = Math.min(frame, a.frames - 1);
  for (let j = 0; j < s.json.h; j++) for (let i = 0; i < s.json.w; i++) {
    const si = ((row * s.json.h + j) * s.w + f * s.json.w + i) * 4;
    put(x + i, y + j, s.data[si], s.data[si + 1], s.data[si + 2], s.data[si + 3]);
  }
}
/** Draw a frame so that its anchor lands on (ax, ay). */
const drawAnchored = (id: string, ax: number, ay: number, anim: string, frame = 0, variant: string | null = null, facing: string | null = null) => {
  const s = sheet(id);
  if (!s) return;
  drawAt(id, ax - s.json.anchor[0], ay - s.json.anchor[1], anim, frame, variant, facing);
};

const cell = (c: number, r: number) => (c < 0 || r < 0 || c >= W || r >= H ? '' : MAP[r][c]);
const isWater = (c: number, r: number) => '~o|S'.includes(cell(c, r)) && cell(c, r) !== '';
const isCanopy = (c: number, r: number) => r < 0 ? true : cell(c, r) === '^' || (r <= 0 && cell(c, r) === '');
const isForest = (c: number, r: number) => 'TB^'.includes(cell(c, r));
const h01 = (...p: (string | number)[]) => rng(hashSeed('demo', ...p))();

// 1. Ground on the normal grid.
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  if (isForest(c, r)) drawAt('tile-forest-floor', c * 16, r * 16, 'still', 0, String(Math.floor(h01(c, r, 'ff') * 4)));
  else if (h01(c, r, 'clover') < 0.13) drawAt('tile-clover', c * 16, r * 16, 'still', 0, String(Math.floor(h01(c, r, 'cv') * 4)));
  else drawAt('tile-grass', c * 16, r * 16, 'still', 0, String(Math.floor(h01(c, r, 'gv') * 6)));
}

// 2. Pond on the dual grid (offset by -8, -8).
for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
  const m = (isWater(i - 1, j - 1) ? 1 : 0) | (isWater(i, j - 1) ? 2 : 0) | (isWater(i - 1, j) ? 4 : 0) | (isWater(i, j) ? 8 : 0);
  if (m === 0) continue;
  if (m === 15) drawAt('tile-water', i * 16 - 8, j * 16 - 8, 'ripple', FRAME);
  else drawAt('tile-shore', i * 16 - 8, j * 16 - 8, 'ripple', FRAME, String(m));
}

// 3. Props, sorted by anchor y.
interface Item { y: number; draw: () => void }
const items: Item[] = [];
const front: (() => void)[] = [];
const add = (id: string, ax: number, ay: number, anim: string, frame = 0, variant: string | null = null) =>
  items.push({ y: ay, draw: () => drawAnchored(id, ax, ay, anim, frame, variant) });
const FLOWERS = ['buttercup', 'poppy', 'bellflower'];
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  const ch = MAP[r][c], x = c * 16, y = r * 16;
  switch (ch) {
    case '"':
      add('prop-tall-grass', x + 8, y + 15, 'sway', FRAME % 2);
      // Fill-in tuft over the 2 px seam between two neighbouring tall-grass cells.
      if (MAP[r][c + 1] === '"') add('prop-tall-grass', x + 16, y + 15, 'sway', (FRAME + 1) % 2);
      break;
    case '*': {
      const v = FLOWERS[Math.floor(h01(c, r, 'fl') * 3)], v2 = FLOWERS[Math.floor(h01(c, r, 'fl2') * 3)];
      add('prop-flower', x + 5, y + 9, h01(c, r, 'o') < 0.5 ? 'open' : 'closed', 2, v);
      add('prop-flower', x + 11, y + 14, h01(c, r, 'o2') < 0.6 ? 'open' : 'closed', 2, v2);
      break;
    }
    case 'd': add('prop-dandelion', x + 8, y + 12, 'still'); break;
    case 'm': add('prop-mushroom', x + 8, y + 13, 'still', 0, String(1 + Math.floor(h01(c, r, 'm') * 3))); break;
    case 'o': add('prop-lily-pad', x + 8, y + 9, 'idle'); break;
    case '|': add('prop-reeds', x + 8, y + 14, 'sway', FRAME % 3); break;
    case 'r': add('prop-rock-s', x + 8, y + 12, 'still'); break;
    case 'R': add('prop-rock-l', x + 8, y + 14, 'still'); break;
    case '=': if (MAP[r][c - 1] !== '=') add('prop-log', x + 16, y + 12, 'still'); break;
    case 's': add('prop-stump', x + 8, y + 12, 'still'); break;
    case 'B': add('prop-bush', x + 8, y + 15, 'still'); break;
    case 'T':
      add('tree-trunk', x + 8, y + 14, 'still');
      front.push(() => drawAnchored('tree-canopy', x + 8, y + 14, 'still'));
      break;
  }
}
// Optional frogs (if the character sheets exist) to judge contrast: one swimming, one in tall grass, one on the meadow.
for (const [id, ax, ay] of [['frog-p2', 17 * 16 + 8, 5 * 16 + 12], ['frog-p1', 3 * 16 + 8, 3 * 16 + 14], ['frog-p3', 10 * 16 + 8, 9 * 16 + 12]] as [string, number, number][]) {
  const s = sheet(id);
  if (!s) continue;
  const [v, anim, facing] = Object.keys(s.json.rowIndex)[0].split('|');
  items.push({ y: ay, draw: () => drawAnchored(id, ax, ay, anim, 0, v === '-' ? null : v, facing === '-' ? null : facing) });
}
items.sort((a, b) => a.y - b.y).forEach((it) => it.draw());

// 4. Front layer: tree canopies, then the canopy band (dual grid).
front.forEach((f) => f());
for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) {
  const m = (isCanopy(i - 1, j - 1) ? 1 : 0) | (isCanopy(i, j - 1) ? 2 : 0) | (isCanopy(i - 1, j) ? 4 : 0) | (isCanopy(i, j) ? 8 : 0);
  if (m) drawAt('tile-canopy', i * 16 - 8, j * 16 - 8, 'still', 0, String(m));
}

// 5. Scale up, and dim the top 8 px that the screen cuts off.
const SW = PW * SCALE, SH = PH * SCALE;
const img = new Uint8Array(SW * SH * 4);
for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
  const sx = Math.floor(x / SCALE), sy = Math.floor(y / SCALE), i = (sy * PW + sx) * 3;
  const dim = sy < 8 ? 0.55 : 1;
  img.set([Math.round(out[i] * dim), Math.round(out[i + 1] * dim), Math.round(out[i + 2] * dim), 255], (y * SW + x) * 4);
}
const dir = join(ROOT, 'art/preview/peek');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'meadow-demo.png'), encodeRGBA(SW, SH, img));
console.log(join(dir, 'meadow-demo.png'));
