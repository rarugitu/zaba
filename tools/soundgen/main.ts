/**
 * Żaba sound generator preview (SG-07).
 *
 *   npm run sounds:preview
 *
 * Generates every sound exactly as the game does (and times it), renders every effect and
 * music track to WAV in art/preview/sounds/, and writes art/preview/sounds.html, a page that
 * plays everything through the real engine. Open it via the Vite dev server:
 *   npm run dev  →  http://localhost:5173/art/preview/sounds.html
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSIC_IDS, SFX_IDS } from '../../src/assets/spec.ts';
import { generateAll } from '../../src/audio/bank.ts';
import { getCompiled } from '../../src/audio/music/index.ts';
import { mixTrack } from '../../src/audio/music/render.ts';
import { SR, peak } from '../../src/audio/synth/core.ts';
import { encodeWav } from './wav.ts';
import { buildPage } from './page.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'art/preview/sounds');
const PAGE = join(ROOT, 'art/preview/sounds.html');
/** Must match the engine's reverb send for music. */
const MUSIC_REVERB = 0.2;

const t0 = performance.now();
const bank = generateAll();
const genMs = performance.now() - t0;
let samples = 0;
for (const b of bank.sfx.values()) samples += b.length;
for (const b of bank.notes.values()) samples += b.length;
console.log(`Generated ${bank.sfx.size} effects + ${bank.notes.size} note samples (${(samples / SR).toFixed(1)} s of audio, ${((samples * 4) / 1e6).toFixed(1)} MB) in ${genMs.toFixed(0)} ms`);

mkdirSync(OUT, { recursive: true });
const sfxSeconds: Record<string, number> = {};
for (const id of SFX_IDS) {
  const b = bank.sfx.get(id)!;
  sfxSeconds[id] = b.length / SR;
  writeFileSync(join(OUT, `${id}.wav`), encodeWav([b], SR));
}
const musicSeconds: Record<string, number> = {};
for (const id of MUSIC_IDS) {
  const t = performance.now();
  const ct = getCompiled(id);
  const [L, R] = mixTrack(ct, (k) => bank.notes.get(k)!, { reverb: { wet: MUSIC_REVERB, ir: [bank.ir[0], bank.ir[1]] }, tail: 0.5 });
  musicSeconds[id] = L.length / SR;
  writeFileSync(join(OUT, `${id}.wav`), encodeWav([L, R], SR));
  console.log(`  ${id.padEnd(14)} ${(L.length / SR).toFixed(1).padStart(6)} s  ${ct.notes.length} notes  peak ${Math.max(peak(L), peak(R)).toFixed(2)}  (mixdown ${(performance.now() - t).toFixed(0)} ms)`);
}
writeFileSync(PAGE, buildPage({ genMs, sfxSeconds, musicSeconds }));
console.log(`Wrote ${SFX_IDS.length + MUSIC_IDS.length} WAVs to art/preview/sounds/ and art/preview/sounds.html`);
console.log(`Total generation time (what the game does at load): ${genMs.toFixed(0)} ms; whole tool: ${(performance.now() - t0).toFixed(0)} ms`);
