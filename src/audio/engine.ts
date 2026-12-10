/**
 * Żaba audio runtime (PRD §9, Web Audio).
 *
 * - init() creates the AudioContext (it may stay suspended until a user gesture) and generates
 *   every sound in ~10 ms slices, yielding between slices so the loading bar can update (SG-04).
 * - Music is sequenced live from pre-rendered note samples with sample-accurate
 *   AudioBufferSourceNode.start(when) calls and a short look-ahead, so loops are seamless and
 *   tails ring naturally across the loop point (SG-03).
 * - Graph: voices → sfx bus ─┐
 *          notes → track → duck → music bus ─┼→ master (mute/hidden) → limiter → speakers
 *          ambience loops ──────→ music bus  │
 *          music/sfx buses → reverb send ────┘
 *
 * Unlocking (AU-06): call resume() from inside any user-gesture handler. The engine also listens
 * for pointer/key presses and `gamepadconnected` itself, but Chrome's controller-press gesture is
 * only visible to the game's getGamepads() loop, so the game must call resume() on the first
 * controller button press too.
 */
import { MUSIC_IDS, SFX_IDS, type MusicId, type SfxId } from '../assets/spec.ts';
import { buildJobs } from './bank.ts';
import { getCompiled } from './music/index.ts';
import { DAMP_SEC, type CompiledNote, type CompiledTrack } from './music/types.ts';
import { SR } from './synth/core.ts';
import { makeRng } from './synth/rng.ts';

export interface AudioSettings { music: number; sfx: number; muted: boolean }

const MAX_SFX_VOICES = 12;
const LOOKAHEAD = 0.3;
const TICK_MS = 40;
const SLICE_MS = 10;
/** Bus trims: music sits under the effects. Slider values are squared (perceptual). */
const MUSIC_TRIM = 1.8;
const SFX_TRIM = 1.0;
const PAUSED_MUSIC = 0.35;
const REVERB_MUSIC = 0.2;
const REVERB_SFX = 0.07;
const AMBIENCE: [SfxId, number][] = [['amb-breeze', 0.7], ['amb-water', 0.55], ['amb-birds', 0.6]];
/** Effects that repeat a lot get a tiny random pitch variation unless the caller sets a rate. */
const VARY = new Set<SfxId>(['sfx-hop', 'sfx-land', 'sfx-swim', 'sfx-grass-rustle', 'sfx-bush', 'sfx-reeds', 'sfx-stork-step', 'sfx-tongue', 'sfx-crouch']);
const CROAK_MIN_GAP = 0.1;

interface Voice { id: SfxId; src: AudioBufferSourceNode; gain: GainNode; end: number }

interface Player {
  track: CompiledTrack;
  out: GainNode;
  pans: Map<number, AudioNode>;
  origin: number;
  cycle: number;
  idx: number;
  /** Stop scheduling notes that start after this time (fade-out end). */
  endAt: number;
  done: boolean;
}

/** Linear resampling (only used for the reverb impulse response when the context rate differs). */
function resample(src: Float32Array, from: number, to: number): Float32Array {
  const out = new Float32Array(Math.max(1, Math.round((src.length * to) / from)));
  const ratio = from / to;
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio, i0 = Math.floor(x), f = x - i0;
    out[i] = (src[i0] ?? 0) * (1 - f) + (src[i0 + 1] ?? 0) * f;
  }
  return out;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

function yieldToLoop(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) return s.yield();
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') return setTimeout(resolve, 0);
    const ch = new MessageChannel();
    ch.port1.onmessage = () => resolve();
    ch.port2.postMessage(0);
  });
}

export class AudioEngine {
  #ctx: AudioContext | null = null;
  #initPromise: Promise<void> | null = null;
  #ready = false;
  #sfx = new Map<SfxId, AudioBuffer>();
  #notes = new Map<string, AudioBuffer>();
  /** SG-08: musician/sound-designer files that replace generated music (played as one looping note). */
  #overrideTracks = new Map<MusicId, CompiledTrack>();
  #master!: GainNode;
  #musicBus!: GainNode;
  #duck!: GainNode;
  #sfxBus!: GainNode;
  #ambGain!: GainNode;
  #reverb!: ConvolverNode;
  #voices: Voice[] = [];
  #players: Player[] = [];
  #ambSources: AudioBufferSourceNode[] = [];
  #lastPlay = new Map<SfxId, number>();
  #lastCroak = [-1, -1, -1, -1];
  #musicId: MusicId | null = null;
  #ambOn = false;
  #settings: AudioSettings = { music: 0.5, sfx: 0.8, muted: false };
  #paused = false;
  #hidden = false;
  #rng = makeRng(0x5eed);
  #unlockEvents = ['pointerdown', 'mousedown', 'touchend', 'keydown', 'click', 'gamepadconnected'];

  constructor() {}

  init(onProgress?: (p: number) => void): Promise<void> {
    this.#initPromise ??= this.#init(onProgress);
    return this.#initPromise;
  }

  async #init(onProgress?: (p: number) => void): Promise<void> {
    const Ctx = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) {
      onProgress?.(1);
      return; // no Web Audio: the game runs silently
    }
    // iPad: without this, Silent Mode mutes Web Audio although Safari shows the tab as playing (AU-06).
    const session = (globalThis.navigator as (Navigator & { audioSession?: { type: string } }) | undefined)?.audioSession;
    if (session) try { session.type = 'playback'; } catch { /* keep the default */ }
    let ctx: AudioContext;
    try {
      // Run the context at our synthesis rate (44.1 kHz); the browser resamples to the device (e.g. 48 kHz on Macs).
      // The convolver (reverb) requires its buffer rate to match the context rate exactly.
      try { ctx = new Ctx({ latencyHint: 'interactive', sampleRate: SR }); }
      catch { ctx = new Ctx({ latencyHint: 'interactive' }); }
    } catch {
      onProgress?.(1);
      return;
    }
    this.#ctx = ctx;
    this.#buildGraph(ctx);
    ctx.addEventListener('statechange', () => this.#onState());
    this.#installUnlock();

    const jobs = buildJobs();
    let sliceStart = performance.now();
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (job.kind === 'ir') {
        const ir = job.run();
        try {
          // If the context couldn't run at SR, resample the impulse response to the context rate.
          const rate = ctx.sampleRate;
          const chans = rate === SR ? ir : ir.map((ch) => resample(ch, SR, rate));
          const b = ctx.createBuffer(2, chans[0].length, rate);
          b.getChannelData(0).set(chans[0]);
          b.getChannelData(1).set(chans[1]);
          this.#reverb.normalize = false;
          this.#reverb.buffer = b;
        } catch (e) {
          // Never let the reverb stop the sound: play dry instead.
          console.warn('reverb disabled', e);
        }
      } else {
        const data = job.run();
        const b = ctx.createBuffer(1, data.length, SR);
        b.getChannelData(0).set(data);
        if (job.kind === 'sfx') this.#sfx.set(job.id, b);
        else this.#notes.set(job.id, b);
      }
      if (performance.now() - sliceStart > SLICE_MS) {
        onProgress?.((i + 1) / jobs.length);
        await yieldToLoop();
        sliceStart = performance.now();
      }
    }
    await this.#loadOverrides(ctx);
    this.#ready = true;
    onProgress?.(1);
    setInterval(() => this.#tick(), TICK_MS);
    this.#onState();
  }

  #track(id: MusicId): CompiledTrack {
    return this.#overrideTracks.get(id) ?? getCompiled(id);
  }

  /**
   * SG-08: files listed in assets/audio/overrides.json (copied from art/override/audio/ by `npm run assets`)
   * replace the generated sound with the same ID. Missing list or undecodable files are ignored.
   */
  async #loadOverrides(ctx: AudioContext): Promise<void> {
    let list: { id: string; file: string }[] = [];
    try {
      const res = await fetch('assets/audio/overrides.json');
      if (res.ok) list = (await res.json()).files ?? [];
    } catch { return; }
    for (const { id, file } of list) {
      try {
        const buf = await ctx.decodeAudioData(await (await fetch(`assets/audio/${file}`)).arrayBuffer());
        if ((SFX_IDS as readonly string[]).includes(id)) this.#sfx.set(id as SfxId, buf);
        else if ((MUSIC_IDS as readonly string[]).includes(id)) {
          const key = `override:${id}`;
          this.#notes.set(key, buf);
          this.#overrideTracks.set(id as MusicId, { id: id as MusicId, loop: id !== 'mus-chorus', length: buf.duration, notes: [{ time: 0, key, gain: 1, pan: 0 }] });
        }
      } catch { /* bad file: keep the generated sound */ }
    }
  }

  #buildGraph(ctx: AudioContext): void {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    this.#master = ctx.createGain();
    this.#master.connect(limiter);
    this.#reverb = ctx.createConvolver();
    this.#reverb.connect(this.#master);
    this.#musicBus = ctx.createGain();
    this.#musicBus.connect(this.#master);
    const mSend = ctx.createGain();
    mSend.gain.value = REVERB_MUSIC;
    this.#musicBus.connect(mSend).connect(this.#reverb);
    this.#duck = ctx.createGain();
    this.#duck.connect(this.#musicBus);
    this.#ambGain = ctx.createGain();
    this.#ambGain.gain.value = 0;
    this.#ambGain.connect(this.#musicBus);
    this.#sfxBus = ctx.createGain();
    this.#sfxBus.connect(this.#master);
    const sSend = ctx.createGain();
    sSend.gain.value = REVERB_SFX;
    this.#sfxBus.connect(sSend).connect(this.#reverb);
    this.#applyGains(true);
  }

  #installUnlock(): void {
    if (typeof window === 'undefined') return;
    for (const ev of this.#unlockEvents) window.addEventListener(ev, this.#unlock, { capture: true, passive: true });
  }

  #unlock = (): void => {
    void this.resume();
  };

  async resume(): Promise<boolean> {
    const ctx = this.#ctx;
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state === 'running') return true;
    try {
      // Safari/iOS: starting a silent buffer synchronously inside the gesture unlocks output.
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch { /* ignore */ }
    try {
      // Chrome keeps resume() pending until a gesture arrives; don't wait for it forever.
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 300))]);
    } catch { /* not allowed yet */ }
    return this.running;
  }

  get running(): boolean {
    return this.#ctx?.state === 'running';
  }

  #onState(): void {
    if (!this.running || !this.#ready) return;
    if (typeof window !== 'undefined') {
      for (const ev of this.#unlockEvents) window.removeEventListener(ev, this.#unlock, { capture: true });
    }
    const playing = this.#players.some((p) => !p.done && p.endAt === Infinity && p.track.loop);
    if (this.#musicId && !playing) this.#switchMusic(600);
    if (this.#ambOn && this.#ambSources.length === 0) this.#startAmbience();
  }

  // ---------------------------------------------------------------- effects

  play(id: SfxId, opts: { volume?: number; pan?: number; rate?: number } = {}): void {
    const ctx = this.#ctx;
    if (!ctx || !this.running || this.#hidden) return;
    if (this.#paused && !id.startsWith('ui-')) return;
    const buf = this.#sfx.get(id);
    if (!buf) return;
    const now = ctx.currentTime;
    const last = this.#lastPlay.get(id);
    if (last !== undefined && now - last < 0.03) return; // identical sounds stacking only get louder
    this.#lastPlay.set(id, now);
    this.#reapVoices(now);
    while (this.#voices.length >= MAX_SFX_VOICES) this.#stopVoice(this.#voices.shift()!, now);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = opts.rate ?? (VARY.has(id) ? 1 + (this.#rng() * 2 - 1) * 0.04 : 1);
    src.playbackRate.value = Math.min(4, Math.max(0.25, rate));
    const gain = ctx.createGain();
    gain.gain.value = Math.min(2, Math.max(0, opts.volume ?? 1));
    src.connect(gain);
    if (opts.pan !== undefined && opts.pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.min(1, Math.max(-1, opts.pan));
      gain.connect(p).connect(this.#sfxBus);
    } else {
      gain.connect(this.#sfxBus);
    }
    src.start(now);
    const voice: Voice = { id, src, gain, end: now + buf.duration / src.playbackRate.value };
    src.onended = () => {
      gain.disconnect();
      const i = this.#voices.indexOf(voice);
      if (i >= 0) this.#voices.splice(i, 1);
    };
    this.#voices.push(voice);
  }

  croak(player: 0 | 1 | 2 | 3, short = false, pan?: number): void {
    const ctx = this.#ctx;
    if (!ctx) return;
    if (ctx.currentTime - this.#lastCroak[player] < CROAK_MIN_GAP) return;
    this.#lastCroak[player] = ctx.currentTime;
    const id = `sfx-croak-p${player + 1}${short ? '-short' : ''}` as SfxId;
    this.play(id, { pan });
  }

  joinChime(player: 0 | 1 | 2 | 3): void {
    this.play(`sfx-join-p${player + 1}` as SfxId);
  }

  #stopVoice(v: Voice, now: number): void {
    try {
      v.gain.gain.cancelScheduledValues(now);
      v.gain.gain.setValueAtTime(v.gain.gain.value, now);
      v.gain.gain.linearRampToValueAtTime(0, now + 0.03);
      v.src.stop(now + 0.035);
    } catch { /* already stopped */ }
  }

  #reapVoices(now: number): void {
    this.#voices = this.#voices.filter((v) => v.end > now);
  }

  // ---------------------------------------------------------------- music

  setMusic(id: MusicId | null, fadeMs = 1500): void {
    if (id === this.#musicId) return;
    this.#musicId = id;
    if (this.running && this.#ready) this.#switchMusic(fadeMs);
  }

  #switchMusic(fadeMs: number): void {
    const ctx = this.#ctx!;
    const now = ctx.currentTime;
    const fade = Math.max(0.02, fadeMs / 1000);
    let fadingOut = false;
    for (const p of this.#players) {
      if (p.done || p.endAt !== Infinity || !p.track.loop) continue;
      fadingOut = true;
      p.endAt = now + fade;
      const g = p.out.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + fade);
      setTimeout(() => p.out.disconnect(), (fade + 3) * 1000);
    }
    if (!this.#musicId) return;
    const p = this.#newPlayer(this.#track(this.#musicId), now + 0.05, this.#duck);
    const g = p.out.gain;
    g.setValueAtTime(0, now);
    g.linearRampToValueAtTime(1, now + (fadingOut ? fade : Math.min(fade, 0.6)));
    this.#schedule(p, now, now + LOOKAHEAD);
  }

  stinger(id: MusicId): void {
    const ctx = this.#ctx;
    if (!ctx || !this.running || !this.#ready || this.#hidden) return;
    const now = ctx.currentTime;
    const track = this.#track(id);
    const p = this.#newPlayer(track, now + 0.03, this.#musicBus);
    p.out.gain.value = 1.1;
    this.#schedule(p, now, now + track.length + 1);
    p.done = true;
    setTimeout(() => p.out.disconnect(), (track.length + 4) * 1000);
    // duck the loop under the stinger, then bring it back
    const d = this.#duck.gain;
    d.cancelScheduledValues(now);
    d.setValueAtTime(d.value, now);
    d.linearRampToValueAtTime(0.3, now + 0.15);
    d.setValueAtTime(0.3, now + track.length * 0.8);
    d.linearRampToValueAtTime(1, now + track.length + 0.8);
  }

  #newPlayer(track: CompiledTrack, origin: number, dest: AudioNode): Player {
    const ctx = this.#ctx!;
    const out = ctx.createGain();
    out.connect(dest);
    const p: Player = { track, out, pans: new Map(), origin, cycle: 0, idx: 0, endAt: Infinity, done: false };
    this.#players = this.#players.filter((q) => !q.done);
    this.#players.push(p);
    return p;
  }

  #tick(): void {
    const ctx = this.#ctx;
    if (!ctx || !this.running) return;
    const now = ctx.currentTime;
    for (const p of this.#players) this.#schedule(p, now, now + LOOKAHEAD);
    this.#players = this.#players.filter((p) => !p.done);
  }

  #schedule(p: Player, now: number, horizon: number): void {
    const { notes, length, loop } = p.track;
    if (p.done || notes.length === 0) return;
    // After a long stall (hidden tab, suspended context) jump straight to the current loop cycle.
    if (loop && p.origin + (p.cycle + 1) * length < now) {
      p.cycle = Math.floor((now - p.origin) / length);
      p.idx = 0;
    }
    for (;;) {
      if (p.idx >= notes.length) {
        if (!loop) { p.done = true; return; }
        p.idx = 0;
        p.cycle++;
      }
      const n = notes[p.idx];
      const when = p.origin + p.cycle * length + n.time;
      if (when >= horizon) return;
      if (when > p.endAt) { p.done = true; return; }
      if (when >= now - 0.02) this.#playNote(p, n, Math.max(when, now));
      p.idx++;
    }
  }

  #playNote(p: Player, n: CompiledNote, when: number): void {
    const ctx = this.#ctx!;
    const buf = this.#notes.get(n.key);
    if (!buf) return;
    let pan = p.pans.get(n.pan);
    if (!pan) {
      if (n.pan === 0) pan = p.out;
      else {
        const sp = ctx.createStereoPanner();
        sp.pan.value = n.pan;
        sp.connect(p.out);
        pan = sp;
      }
      p.pans.set(n.pan, pan);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = n.gain;
    src.connect(g).connect(pan);
    src.start(when);
    if (n.stop !== undefined && n.stop < buf.duration) {
      g.gain.setValueAtTime(n.gain, when + n.stop);
      g.gain.linearRampToValueAtTime(0, when + n.stop + DAMP_SEC);
      src.stop(when + n.stop + DAMP_SEC + 0.01);
    }
    src.onended = () => g.disconnect();
  }

  // ---------------------------------------------------------------- ambience

  setAmbience(on: boolean): void {
    if (on === this.#ambOn) return;
    this.#ambOn = on;
    const ctx = this.#ctx;
    if (!ctx || !this.running || !this.#ready) return;
    if (on) this.#startAmbience();
    else {
      const now = ctx.currentTime;
      const g = this.#ambGain.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0, now + 1.5);
      const srcs = this.#ambSources;
      this.#ambSources = [];
      for (const s of srcs) s.stop(now + 1.6);
    }
  }

  #startAmbience(): void {
    const ctx = this.#ctx!;
    const now = ctx.currentTime;
    for (const s of this.#ambSources) s.stop();
    this.#ambSources = [];
    for (const [id, level] of AMBIENCE) {
      const buf = this.#sfx.get(id);
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = ctx.createGain();
      g.gain.value = level;
      src.connect(g).connect(this.#ambGain);
      src.onended = () => g.disconnect();
      // start each bed at a different point so they never line up the same way twice
      src.start(now, this.#rng() * buf.duration);
      this.#ambSources.push(src);
    }
    const g = this.#ambGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(1, now + 2);
  }

  // ---------------------------------------------------------------- settings / state

  setSettings(s: AudioSettings): void {
    this.#settings = { music: clamp01(s.music), sfx: clamp01(s.sfx), muted: !!s.muted };
    this.#applyGains();
  }

  setPaused(paused: boolean): void {
    if (paused === this.#paused) return;
    this.#paused = paused;
    const ctx = this.#ctx;
    if (ctx && paused) {
      const now = ctx.currentTime;
      for (const v of this.#voices) this.#stopVoice(v, now);
      this.#voices = [];
    }
    this.#applyGains();
  }

  setHidden(hidden: boolean): void {
    if (hidden === this.#hidden) return;
    this.#hidden = hidden;
    this.#applyGains();
  }

  #applyGains(immediate = false): void {
    const ctx = this.#ctx;
    if (!ctx) return;
    const { music, sfx, muted } = this.#settings;
    const now = ctx.currentTime;
    const set = (param: AudioParam, v: number, tau: number) => {
      if (immediate) param.value = v;
      else {
        param.cancelScheduledValues(now);
        param.setTargetAtTime(v, now, tau);
      }
    };
    set(this.#musicBus.gain, MUSIC_TRIM * music * music * (this.#paused ? PAUSED_MUSIC : 1), this.#paused ? 0.25 : 0.1);
    set(this.#sfxBus.gain, SFX_TRIM * sfx * sfx, 0.05);
    set(this.#master.gain, muted || this.#hidden ? 0 : 1, 0.04);
  }
}
