import { describe, expect, it, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { ASSETS, sheetSize } from '../../src/assets/spec.ts';

const gen = (args: string[]) => {
  try { return { ok: true, out: execFileSync('node', ['tools/artgen/main.ts', ...args], { encoding: 'utf8', stdio: 'pipe' }) }; }
  catch (e) { const x = e as { stdout?: string; stderr?: string }; return { ok: false, out: `${x.stdout}${x.stderr}` }; }
};
const OV = 'art/override/fx-heart.png';

describe('art generator (AG-01, AG-05, AG-07)', () => {
  afterAll(() => { if (existsSync(OV)) rmSync(OV); gen(['--only=fx-heart']); });

  it('every generated sheet matches its template size', () => {
    for (const spec of ASSETS) {
      const png = PNG.sync.read(readFileSync(`public/assets/gen/${spec.id}.png`));
      const size = sheetSize(spec);
      expect([spec.id, png.width, png.height]).toEqual([spec.id, size.w, size.h]);
    }
  });

  it('is deterministic: regenerating changes nothing', () => {
    const r = gen(['--check']);
    expect(r.out).toContain('Checked');
    expect(r.ok).toBe(true);
  }, 120_000);

  it('uses a valid artist override instead of the generated sheet', () => {
    copyFileSync('public/assets/gen/fx-heart.png', OV);
    const r = gen(['--only=fx-heart']);
    expect(r.ok).toBe(true);
    expect(JSON.parse(readFileSync('public/assets/gen/fx-heart.json', 'utf8')).source).toBe('override');
  }, 60_000);

  it('rejects an override that does not match the template', () => {
    const png = new PNG({ width: 5, height: 5 });
    png.data.fill(255);
    writeFileSync(OV, PNG.sync.write(png));
    const r = gen(['--only=fx-heart']);
    expect(r.ok).toBe(false);
    expect(r.out).toContain('rejected');
  }, 60_000);
});
