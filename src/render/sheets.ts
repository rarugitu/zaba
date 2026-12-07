/** Frame lookup for generated sheets (AT-07, AT-08), shared by all scenes. */
import { ASSETS, getSpec, frameIndex, type Facing, type AssetSpec } from '../assets/spec.ts';

export interface SheetJson {
  id: string; w: number; h: number; anchor: [number, number];
  rowIndex: Record<string, number>;
  points: Record<string, Record<string, [number, number]>[]> | null;
}

const jsons = new Map<string, SheetJson>();
export function setSheetJson(id: string, json: SheetJson) { jsons.set(id, json); }
export function sheetJson(id: string): SheetJson | undefined { return jsons.get(id); }

/** Every asset the game loads (v1.1-only assets are skipped). */
export const GAME_ASSETS: AssetSpec[] = ASSETS; // includes fx-jar: Fly Feast ships in v1.0 (D23)

/** Pick the facing to use for an animation that may not be drawn in every direction. */
export function facingFor(spec: AssetSpec, anim: string, want: Facing): Facing | null {
  const a = spec.anims.find((x) => x.name === anim);
  if (!a || a.facings.length === 0) return null;
  if (a.facings.includes(want)) return want;
  return a.facings[0];
}

/** Frame number within an animation after `ticks` simulation ticks (60 per second). */
export function animFrameAt(spec: AssetSpec, anim: string, ticks: number): number {
  const a = spec.anims.find((x) => x.name === anim);
  if (!a || a.frames <= 1 || a.ms === 0) return 0;
  const f = Math.floor((ticks * 1000) / 60 / a.ms);
  if (a.loop === true) return f % a.frames;
  return Math.min(a.frames - 1, f);
}

const specCache = new Map<string, AssetSpec>();
export function spec(id: string): AssetSpec {
  let s = specCache.get(id);
  if (!s) { s = getSpec(id); specCache.set(id, s); }
  return s;
}

/** Sprite-sheet frame index for an animation at a time. */
export function frameAt(id: string, anim: string, ticks: number, facing: Facing = 'D', variant: string | null = null): number {
  const sp = spec(id);
  const f = facingFor(sp, anim, facing);
  return frameIndex(sp, anim, animFrameAt(sp, anim, ticks), f, variant);
}

/** An attachment point for a frame (AT-03), mirrored when flipped. */
export function pointAt(id: string, anim: string, ticks: number, facing: Facing, name: string, flip: boolean): [number, number] | null {
  const sp = spec(id);
  const json = jsons.get(id);
  const f = facingFor(sp, anim, facing);
  const list = json?.points?.[`${anim}:${f ?? '-'}`];
  const p = list?.[animFrameAt(sp, anim, ticks)]?.[name];
  if (!p) return null;
  return flip ? [sp.w - 1 - p[0], p[1]] : p;
}
