/**
 * Local storage only (PW-09, PR-01): settings, the stork's session count, controller mappings.
 * Nothing ever leaves the device.
 */
import type { Profile } from '../input/profiles.ts';

export type Lang = 'auto' | 'en' | 'pl';

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  muted: boolean;
  lang: Lang;
  bumping: boolean; // AC-16
  stork: 'often' | 'sometimes' | 'never'; // SK-06
  rumble: boolean; // IN-14
  startFullscreen: boolean; // UI-09
  reduceMotion: boolean; // AX-06
}

export const DEFAULT_SETTINGS: Settings = {
  music: 0.5, sfx: 0.8, muted: false, lang: 'auto', bumping: true, stork: 'sometimes',
  rumble: true, startFullscreen: false, reduceMotion: false,
};

const KEY = { settings: 'zaba.settings', sessions: 'zaba.sessions', profiles: 'zaba.profiles' };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { globalThis.localStorage?.setItem(key, JSON.stringify(value)); } catch { /* private mode / quota: ignore */ }
}

export const store = {
  loadSettings(): Settings {
    const s = read<Settings>(KEY.settings, { ...DEFAULT_SETTINGS });
    s.music = clamp01(s.music); s.sfx = clamp01(s.sfx);
    if (!['auto', 'en', 'pl'].includes(s.lang)) s.lang = 'auto';
    if (!['often', 'sometimes', 'never'].includes(s.stork)) s.stork = 'sometimes';
    return s;
  },
  saveSettings(s: Settings) { write(KEY.settings, s); },
  /** Number of sessions this device has had (SK-01). */
  sessions(): number { return read<{ n: number }>(KEY.sessions, { n: 0 }).n; },
  addSession() { write(KEY.sessions, { n: store.sessions() + 1 }); },
  profiles(): Record<string, Profile> { return read<Record<string, Profile>>(KEY.profiles, {}); },
  saveProfile(model: string, p: Profile) { write(KEY.profiles, { ...store.profiles(), [model]: p }); },
  clearProfile(model: string) { const all = store.profiles(); delete all[model]; write(KEY.profiles, all); },
};

function clamp01(v: number) { return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5; }

/** Ask the browser to keep our data (PW-07). */
export async function requestPersistence() {
  try { await navigator.storage?.persist?.(); } catch { /* not supported */ }
}
