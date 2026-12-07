/**
 * Write an enlarged preview of generated sheets so they can be inspected as an image.
 *   node tools/artgen/peek.ts <id>[,<id>...] [scale=6] [bg=grass|water|dark|none] [out=dir]
 * Reads public/assets/gen/<id>.png (run `node tools/artgen/main.ts --only=<id>` first).
 * Output: <out>/peek-<id>.png (default out dir: art/preview/peek).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG, encodeRGBA } from './lib/palette.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const [idsArg, scaleArg = '6', bgArg = 'grass', outArg] = process.argv.slice(2);
if (!idsArg) { console.error('usage: node tools/artgen/peek.ts <id>[,<id>] [scale] [bg] [outDir]'); process.exit(1); }
const BG: Record<string, [number, number, number] | null> = {
  grass: [0x47, 0x91, 0x3f], water: [0x23, 0x80, 0x8a], dark: [0x1f, 0x24, 0x33], none: null,
};
const scale = Number(scaleArg);
const bg = BG[bgArg] ?? BG.grass;
const outDir = outArg ?? join(ROOT, 'art/preview/peek');
mkdirSync(outDir, { recursive: true });

for (const id of idsArg.split(',')) {
  const src = decodePNG(readFileSync(join(ROOT, 'public/assets/gen', `${id}.png`)));
  const json = JSON.parse(readFileSync(join(ROOT, 'public/assets/gen', `${id}.json`), 'utf8'));
  const gap = 1; // grid lines between frames
  const W = src.w * scale + (json.cols + 1) * gap, H = src.h * scale + (json.rows + 1) * gap;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) out.set([90, 90, 110, 255], i * 4);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const i = (y * src.w + x) * 4;
    const a = src.data[i + 3] / 255;
    const base = bg ?? [((x >> 2) + (y >> 2)) % 2 ? 60 : 80, 60, 80];
    const c = [0, 1, 2].map((k) => Math.round(src.data[i + k] * a + base[k] * (1 - a)));
    const ox = x * scale + (Math.floor(x / json.w) + 1) * gap, oy = y * scale + (Math.floor(y / json.h) + 1) * gap;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) out.set([c[0], c[1], c[2], 255], ((oy + dy) * W + ox + dx) * 4);
  }
  const file = join(outDir, `peek-${id}.png`);
  writeFileSync(file, encodeRGBA(W, H, out));
  console.log(file);
}
