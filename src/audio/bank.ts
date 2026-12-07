/**
 * Everything the game needs generated at load time (SG-04, D36), as a flat list of small jobs
 * so the engine can run them in time slices and keep the loading bar moving.
 */
import { MUSIC_IDS, SFX_IDS, type MusicId, type SfxId } from '../assets/spec.ts';
import { noteKeysFor } from './music/index.ts';
import { renderNote } from './music/notes.ts';
import { renderSfx } from './sfx.ts';
import { reverbIR } from './synth/reverb.ts';

export type Job =
  | { kind: 'sfx'; id: SfxId; run: () => Float32Array }
  | { kind: 'note'; id: string; run: () => Float32Array }
  | { kind: 'ir'; id: 'reverb'; run: () => Float32Array[] };

export function buildJobs(music: readonly MusicId[] = MUSIC_IDS): Job[] {
  const jobs: Job[] = [{ kind: 'ir', id: 'reverb', run: () => reverbIR() }];
  for (const id of SFX_IDS) jobs.push({ kind: 'sfx', id, run: () => renderSfx(id) });
  for (const key of noteKeysFor(music)) jobs.push({ kind: 'note', id: key, run: () => renderNote(key) });
  return jobs;
}

export interface Bank {
  sfx: Map<SfxId, Float32Array>;
  notes: Map<string, Float32Array>;
  ir: Float32Array[];
}

/** Runs every job synchronously (Node tools and tests). */
export function generateAll(): Bank {
  const bank: Bank = { sfx: new Map(), notes: new Map(), ir: [] };
  for (const job of buildJobs()) {
    if (job.kind === 'sfx') bank.sfx.set(job.id, job.run());
    else if (job.kind === 'note') bank.notes.set(job.id, job.run());
    else bank.ir = job.run();
  }
  return bank;
}
