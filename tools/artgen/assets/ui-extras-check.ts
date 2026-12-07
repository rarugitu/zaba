/**
 * Dev helper: run only the UI extras (font, app icons, controller layout) and write them, plus enlarged previews
 * in art/preview/peek/. Usage: node tools/artgen/assets/ui-extras-check.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePNG, encodePNG, encodeRGBA } from '../lib/palette.ts';
import { module } from './ui.ts';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const write = (rel: string, b: Buffer | string) => { const p = join(ROOT, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, b); };
function peek(name: string, png: Buffer, scale: number) {
  const s = decodePNG(png);
  const out = new Uint8Array(s.w * scale * s.h * scale * 4);
  for (let y = 0; y < s.h * scale; y++) for (let x = 0; x < s.w * scale; x++) {
    const i = (Math.floor(y / scale) * s.w + Math.floor(x / scale)) * 4;
    const a = s.data[i + 3] / 255;
    const bg = ((x >> 4) + (y >> 4)) % 2 ? [60, 64, 84] : [40, 44, 60];
    out.set([0, 1, 2].map((k) => Math.round(s.data[i + k] * a + bg[k] * (1 - a))).concat(255), (y * s.w * scale + x) * 4);
  }
  write(`art/preview/peek/extra-${name}.png`, encodeRGBA(s.w * scale, s.h * scale, out));
}
for (const [name, fn] of Object.entries(module.extras ?? {})) {
  for (const f of fn()) {
    if (f.png) { const b = encodePNG(f.png); write(f.path, b); peek(f.path.split('/').pop()!.replace('.png', ''), b, 8); }
    if (f.bytes) { write(f.path, f.bytes); const s = decodePNG(f.bytes); if (s.w <= 32) peek(f.path.split('/').pop()!.replace('.png', ''), f.bytes, 8); else peek(f.path.split('/').pop()!.replace('.png', ''), f.bytes, 1); }
    if (f.json !== undefined) write(f.path.replace(/\.png$/, '.json'), JSON.stringify(f.json, null, 1));
  }
  console.log('extra', name, 'ok');
}
