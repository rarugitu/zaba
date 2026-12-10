/**
 * Żaba art generator (PRD §7.4).
 *
 *   npm run assets          regenerate every asset into public/assets/gen (+ icons, templates, preview gallery)
 *   npm run assets:check    regenerate in memory, validate, and fail if files on disk differ (determinism)
 *
 * Steps: draw every frame of every asset (tools/artgen/assets/*), assemble sheets (AT-07),
 * apply artist overrides from art/override (AG-07), validate everything (AG-05), write JSON,
 * export artist templates (AG-08) and the preview gallery (AG-06).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSETS, MUSIC_IDS, SFX_IDS, sheetRows, sheetSize, type AssetSpec } from '../../src/assets/spec.ts';
import { Pix } from './lib/pixel.ts';
import { allowedRGBA, decodePNG, encodePNG, encodeRGBA, rgba } from './lib/palette.ts';
import type { FrameResult, GeneratorModule } from './lib/types.ts';
import { modules } from './assets/index.ts';
import { buildGallery } from './lib/gallery.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'public/assets/gen');
const OVERRIDE = join(ROOT, 'art/override');
const TEMPLATES = join(ROOT, 'art/templates');
const CHECK = process.argv.includes('--check');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');

interface Output { path: string; bytes: Buffer }
const outputs: Output[] = [];
const errors: string[] = [];
const warnings: string[] = [];

function emit(path: string, bytes: Buffer | string) {
  outputs.push({ path, bytes: typeof bytes === 'string' ? Buffer.from(bytes) : bytes });
}

const allGenerators: GeneratorModule['generators'] = {};
const allExtras: NonNullable<GeneratorModule['extras']> = {};
for (const m of modules) {
  for (const [id, fn] of Object.entries(m.generators)) {
    if (allGenerators[id]) errors.push(`Two generators for "${id}"`);
    allGenerators[id] = fn;
  }
  Object.assign(allExtras, m.extras ?? {});
}

/** Groups whose frames must keep a transparent 1px border, so nothing gets clipped (AG-05). */
function needsBorder(spec: AssetSpec): boolean {
  if (spec.tile) return false;
  if (spec.group === 'ui' && ['ui-panel', 'ui-focus', 'ui-key'].includes(spec.id)) return false;
  if (spec.group === 'shadow') return false;
  return spec.w >= 8 && spec.h >= 8;
}

function buildAsset(spec: AssetSpec): { sheet: Pix; json: Record<string, unknown> } | null {
  const gen = allGenerators[spec.id];
  if (!gen) {
    errors.push(`No generator for asset "${spec.id}"`);
    return null;
  }
  const size = sheetSize(spec);
  const sheet = new Pix(size.w, size.h);
  const points: Record<string, Record<string, [number, number]>[]> = {};
  const rowIndex: Record<string, number> = {};
  for (const r of sheetRows(spec)) {
    rowIndex[`${r.variant ?? '-'}|${r.anim.name}|${r.facing ?? '-'}`] = r.row;
    for (let f = 0; f < r.anim.frames; f++) {
      let res: FrameResult;
      try {
        const out = gen({ spec, variant: r.variant, anim: r.anim.name, facing: r.facing, frame: f, frames: r.anim.frames });
        res = out instanceof Pix ? { pix: out } : out;
      } catch (e) {
        errors.push(`${spec.id} ${r.anim.name}/${r.facing}/${r.variant} frame ${f}: ${(e as Error).message}`);
        continue;
      }
      const where = `${spec.id} [${r.variant ?? '-'}|${r.anim.name}|${r.facing ?? '-'}|${f}]`;
      if (res.pix.w !== spec.w || res.pix.h !== spec.h) {
        errors.push(`${where}: frame is ${res.pix.w}×${res.pix.h}, template says ${spec.w}×${spec.h}`);
        continue;
      }
      // Palette check: every name must resolve.
      for (const c of res.pix.data) if (c !== null) { try { rgba(c); } catch (e) { errors.push(`${where}: ${(e as Error).message}`); break; } }
      if (needsBorder(spec)) {
        let touching = false;
        for (let x = 0; x < spec.w; x++) if (res.pix.get(x, 0) !== null || res.pix.get(x, spec.h - 1) !== null) touching = true;
        for (let y = 0; y < spec.h; y++) if (res.pix.get(0, y) !== null || res.pix.get(spec.w - 1, y) !== null) touching = true;
        if (touching) errors.push(`${where}: drawing touches the frame edge (may be clipped)`);
      }
      const isEmptyAllowed = spec.id === 'tile-canopy' && r.variant === '0';
      if (!isEmptyAllowed && res.pix.bounds() === null) errors.push(`${where}: frame is empty`);
      if (spec.points) {
        for (const p of spec.points) {
          const v = res.points?.[p];
          if (!v) { errors.push(`${where}: missing attachment point "${p}"`); continue; }
          if (v[0] < 0 || v[1] < 0 || v[0] >= spec.w || v[1] >= spec.h) errors.push(`${where}: point "${p}" outside the frame`);
        }
        const key = `${r.anim.name}:${r.facing ?? '-'}`;
        if (r.variant === (spec.variants?.[0] ?? null)) (points[key] ??= [])[f] = res.points ?? {};
      }
      sheet.blit(res.pix, f * spec.w, r.row * spec.h);
    }
  }
  const json = {
    id: spec.id,
    w: spec.w, h: spec.h, anchor: spec.anchor,
    cols: size.cols, rows: size.rows,
    sheet: { w: size.w, h: size.h },
    anims: spec.anims, variants: spec.variants ?? null, hitbox: spec.hitbox ?? null,
    rowIndex,
    points: spec.points ? points : null,
    license: 'CC0-1.0',
    source: 'generated',
  };
  return { sheet, json };
}

/** Validate an artist override PNG against the template (AG-05/AG-07). */
function checkOverride(spec: AssetSpec, buf: Buffer): string[] {
  const problems: string[] = [];
  const img = decodePNG(buf);
  const size = sheetSize(spec);
  if (img.w !== size.w || img.h !== size.h) problems.push(`size ${img.w}×${img.h}, expected ${size.w}×${size.h}`);
  const allowed = allowedRGBA();
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] === 0) continue;
    const key = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]},${img.data[i + 3]}`;
    if (!allowed.has(key)) { problems.push(`color rgba(${key}) is not in the palette`); break; }
  }
  return problems;
}

/** Artist template: frame grid, anchors, palette strip (AG-08). */
function buildTemplate(spec: AssetSpec): { png: Buffer; legend: string } {
  const size = sheetSize(spec);
  const paletteNames = Object.keys(JSON.parse(readFileSync(join(ROOT, 'art/palette.json'), 'utf8')).colors);
  const stripH = 6;
  const w = Math.max(size.w, paletteNames.length * 4);
  const h = size.h + stripH;
  const data = new Uint8Array(w * h * 4);
  const put = (x: number, y: number, c: [number, number, number, number]) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    data.set(c, (y * w + x) * 4);
  };
  for (let r = 0; r < size.rows; r++) for (let c = 0; c < size.cols; c++) {
    for (let i = 0; i < spec.w; i++) { put(c * spec.w + i, r * spec.h, [200, 200, 200, 90]); }
    for (let j = 0; j < spec.h; j++) { put(c * spec.w, r * spec.h + j, [200, 200, 200, 90]); }
    put(c * spec.w + spec.anchor[0], r * spec.h + spec.anchor[1], [255, 0, 0, 255]);
  }
  paletteNames.forEach((n, i) => {
    const v = rgba(n);
    for (let x = 0; x < 4; x++) for (let y = 0; y < stripH - 1; y++) put(i * 4 + x, size.h + 1 + y, v);
  });
  const legend = [
    `Template for "${spec.id}" — frames ${spec.w}×${spec.h}, anchor (${spec.anchor[0]}, ${spec.anchor[1]}) shown in red.`,
    `Sheet ${size.w}×${size.h}: ${size.cols} columns (frames) × ${size.rows} rows. Use only palette colors (strip at the bottom, see art/palette.json).`,
    `Keep a transparent 1px border in every frame unless the asset is a tile. Save the finished sheet WITHOUT the grid as art/override/${spec.id}.png.`,
    spec.points ? `Attachment points (${spec.points.join(', ')}) come from the generated JSON; keep the pose close to the generated frames.` : '',
    'Rows:',
    ...sheetRows(spec).map((r) => `  row ${r.row}: ${r.variant ? `variant ${r.variant}, ` : ''}${r.anim.name}${r.facing ? ` facing ${r.facing}` : ''} — ${r.anim.frames} frame(s), ${r.anim.ms} ms, ${r.anim.loop === true ? 'loops' : r.anim.loop === 'hold' ? 'holds last frame' : 'plays once'}`),
  ].filter(Boolean).join('\n');
  return { png: encodeRGBA(w, h, data), legend };
}

// ---------- Run ----------
const specs = ASSETS.filter((s) => !ONLY || ONLY.includes(s.id));
const index: { id: string; group: string; source: string }[] = [];
for (const spec of specs) {
  const built = buildAsset(spec);
  if (!built) continue;
  const overridePath = join(OVERRIDE, `${spec.id}.png`);
  let png = encodePNG(built.sheet);
  if (existsSync(overridePath)) {
    const buf = readFileSync(overridePath);
    const problems = checkOverride(spec, buf);
    if (problems.length) errors.push(`Override art/override/${spec.id}.png rejected: ${problems.join('; ')}`);
    else { png = buf; built.json.source = 'override'; }
  }
  emit(`public/assets/gen/${spec.id}.png`, png);
  emit(`public/assets/gen/${spec.id}.json`, JSON.stringify(built.json, null, 1));
  index.push({ id: spec.id, group: spec.group, source: String(built.json.source) });
  const t = buildTemplate(spec);
  emit(`art/templates/${spec.id}-template.png`, t.png);
  emit(`art/templates/${spec.id}-template.txt`, t.legend + '\n');
}

if (!ONLY) {
  for (const [name, fn] of Object.entries(allExtras)) {
    try {
      for (const f of fn()) {
        if (f.png) emit(f.path, encodePNG(f.png));
        if (f.bytes) emit(f.path, f.bytes);
        if (f.json !== undefined) emit(f.path.replace(/\.png$/, '.json'), JSON.stringify(f.json, null, 1));
      }
    } catch (e) {
      errors.push(`extra "${name}": ${(e as Error).message}`);
    }
  }
  emit('public/assets/gen/index.json', JSON.stringify({ assets: index }, null, 1));
  // SG-08: sound and music overrides from art/override/audio/<id>.(wav|mp3|ogg|m4a) — must be CC0 (PR-05).
  const AUDIO_OVERRIDE = join(OVERRIDE, 'audio');
  const audioFiles: { id: string; file: string }[] = [];
  if (existsSync(AUDIO_OVERRIDE)) {
    for (const f of readdirSync(AUDIO_OVERRIDE).sort()) {
      const m = /^(.+)\.(wav|mp3|ogg|m4a)$/i.exec(f);
      if (!m) continue;
      if (![...SFX_IDS, ...MUSIC_IDS].includes(m[1] as never)) { errors.push(`Audio override art/override/audio/${f}: "${m[1]}" is not a sound or music ID`); continue; }
      audioFiles.push({ id: m[1], file: f });
      emit(`public/assets/audio/${f}`, readFileSync(join(AUDIO_OVERRIDE, f)));
    }
  }
  emit('public/assets/audio/overrides.json', JSON.stringify({ files: audioFiles }, null, 1));
  emit('art/preview/index.html', buildGallery(specs.map((s) => s.id)));
}

for (const id of Object.keys(allGenerators)) if (!ASSETS.find((a) => a.id === id)) warnings.push(`Generator "${id}" has no template in spec.ts`);

if (CHECK) {
  const differ = outputs.filter((o) => {
    const p = join(ROOT, o.path);
    return !existsSync(p) || !readFileSync(p).equals(o.bytes);
  });
  for (const d of differ) errors.push(`Not up to date or not deterministic: ${d.path} (run npm run assets)`);
} else {
  for (const o of outputs) {
    const p = join(ROOT, o.path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, o.bytes);
  }
}

for (const w of warnings) console.warn('warning:', w);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors.slice(0, 60)) console.error(' -', e);
  if (errors.length > 60) console.error(` … and ${errors.length - 60} more`);
  process.exit(1);
}
console.log(`${CHECK ? 'Checked' : 'Generated'} ${specs.length} assets, ${outputs.length} files${existsSync(OVERRIDE) ? `, overrides: ${readdirSync(OVERRIDE).filter((f) => f.endsWith('.png')).length}` : ''}.`);
void TEMPLATES; void OUT;
