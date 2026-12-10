/**
 * AudioEngine against a minimal fake Web Audio API: init/progress, the gesture gate, voice cap,
 * pause, croak rate limit and sample-accurate, seamless music scheduling.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCompiled } from '../../src/audio/music/index.ts';

class FakeParam {
  value: number;
  events: [string, number, number][] = [];
  constructor(v = 1) { this.value = v; }
  setValueAtTime(v: number, t: number) { this.events.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number) { this.events.push(['ramp', v, t]); this.value = v; return this; }
  setTargetAtTime(v: number, t: number) { this.events.push(['target', v, t]); this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  ctx: FakeCtx;
  outputs: FakeNode[] = [];
  constructor(ctx: FakeCtx) { this.ctx = ctx; }
  connect<T extends FakeNode>(n: T): T { this.outputs.push(n); return n; }
  disconnect() { this.outputs = []; }
}
class FakeGain extends FakeNode { gain = new FakeParam(1); }
class FakeBuffer {
  data: Float32Array[];
  sampleRate: number;
  constructor(ch: number, len: number, sr: number) { this.data = Array.from({ length: ch }, () => new Float32Array(len)); this.sampleRate = sr; }
  get length() { return this.data[0].length; }
  get duration() { return this.length / this.sampleRate; }
  getChannelData(c: number) { return this.data[c]; }
}
class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam(1);
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  onended: (() => void) | null = null;
  start(when = 0) { this.startedAt = when; this.ctx.sources.push(this); }
  stop(when = 0) { this.stoppedAt = when; }
}
class FakeCtx {
  state: 'suspended' | 'running' = 'suspended';
  currentTime = 0;
  sampleRate = 48000;
  destination = new FakeNode(this);
  sources: FakeSource[] = [];
  listeners: (() => void)[] = [];
  static last: FakeCtx;
  constructor() { FakeCtx.last = this; }
  addEventListener(_: string, f: () => void) { this.listeners.push(f); }
  async resume() { this.state = 'running'; this.listeners.forEach((f) => f()); }
  createGain() { return new FakeGain(this); }
  createBufferSource() { return new FakeSource(this); }
  createBuffer(ch: number, len: number, sr: number) { return new FakeBuffer(ch, len, sr); }
  createStereoPanner() { return Object.assign(new FakeNode(this), { pan: new FakeParam(0) }); }
  createConvolver() { return Object.assign(new FakeNode(this), { buffer: null, normalize: true }); }
  createDynamicsCompressor() {
    const p = () => new FakeParam(0);
    return Object.assign(new FakeNode(this), { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p() });
  }
}

const g = globalThis as { AudioContext?: unknown };
const saved = g.AudioContext;
beforeAll(() => { g.AudioContext = FakeCtx; });
afterAll(() => { g.AudioContext = saved; });

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { AudioEngine } = await import('../../src/audio/engine.ts');

describe('AudioEngine', () => {
  const engine = new AudioEngine();
  let ctx: FakeCtx;
  const progress: number[] = [];

  it('init generates everything, reports progress and yields', async () => {
    const t0 = performance.now();
    await engine.init((p) => progress.push(p));
    ctx = FakeCtx.last;
    expect(progress.length).toBeGreaterThan(3);
    expect(progress.at(-1)).toBe(1);
    for (let i = 1; i < progress.length; i++) expect(progress[i]).toBeGreaterThanOrEqual(progress[i - 1]);
    // Timing is report-only in CI (shared runners have unpredictable speed); asserted locally.
    const ms = performance.now() - t0;
    console.log(`[audio] engine init: ${ms.toFixed(0)} ms`);
    if (!process.env.CI) expect(ms).toBeLessThan(3000);
    expect(engine.running).toBe(false);
  });

  it('is silent until resumed by a gesture', async () => {
    engine.play('sfx-hop');
    engine.setMusic('mus-meadow');
    expect(ctx.sources.length).toBe(0);
    expect(await engine.resume()).toBe(true);
    expect(engine.running).toBe(true);
    // pending music starts as soon as the context runs
    expect(ctx.sources.length).toBeGreaterThan(0);
  });

  it('schedules music notes sample-accurately at origin + note time', async () => {
    const ct = getCompiled('mus-meadow');
    const first = ctx.sources.filter((s) => s.buffer && s.buffer.length > 1);
    const origin = first[0].startedAt! - ct.notes[0].time;
    for (let i = 0; i < first.length; i++) expect(first[i].startedAt!).toBeCloseTo(origin + ct.notes[i].time, 9);
  });

  it('wraps seamlessly into the next loop cycle', async () => {
    const ct = getCompiled('mus-stork');
    engine.setMusic('mus-stork', 10);
    const before = ctx.sources.length;
    // walk the clock across more than one full loop of the stork theme
    for (let t = ctx.currentTime; t < ctx.currentTime + ct.length + 2; t += 0.2) {
      ctx.currentTime = t;
      await wait(45);
      if (ctx.sources.filter((s, i) => i >= before && s.buffer?.length !== 1).length > ct.notes.length + 5) break;
    }
    const starts = ctx.sources.slice(before).map((s) => s.startedAt!).filter((t) => t > 0.05);
    const origin = starts[0] - ct.notes[0].time;
    // the first note of cycle 2 lands exactly one loop length after cycle 1's
    const second = starts.find((t) => t >= origin + ct.length - 1e-9)!;
    expect(second).toBeCloseTo(origin + ct.length + ct.notes[0].time, 9);
  }, 20000);

  it('caps simultaneous effect voices (AU-02)', () => {
    const ids = ['sfx-hop', 'sfx-leap', 'sfx-land', 'sfx-tongue', 'sfx-gulp', 'sfx-boing', 'sfx-splash-in', 'sfx-dive',
      'sfx-surface', 'sfx-swim', 'sfx-fish', 'sfx-bush', 'sfx-reeds', 'sfx-snail', 'sfx-hedgehog', 'sfx-dragonfly'] as const;
    const n0 = ctx.sources.length;
    for (const id of ids) engine.play(id);
    const started = ctx.sources.slice(n0);
    expect(started.length).toBe(ids.length);
    const stillPlaying = started.filter((s) => s.stoppedAt === null);
    expect(stillPlaying.length).toBeLessThanOrEqual(12);
  });

  it('rate-limits croaks per player and plays every player', () => {
    ctx.currentTime += 1;
    const n0 = ctx.sources.length;
    engine.croak(0);
    engine.croak(0);
    engine.croak(1, true, -0.5);
    expect(ctx.sources.length - n0).toBe(2);
  });

  it('pausing stops effects but still allows UI sounds (AU-07)', () => {
    ctx.currentTime += 1;
    engine.setPaused(true);
    const n0 = ctx.sources.length;
    engine.play('sfx-hop');
    expect(ctx.sources.length).toBe(n0);
    engine.play('ui-move');
    expect(ctx.sources.length).toBe(n0 + 1);
    engine.setPaused(false);
  });

  it('hidden mutes and blocks new effects', () => {
    ctx.currentTime += 1;
    engine.setHidden(true);
    const n0 = ctx.sources.length;
    engine.play('sfx-leap');
    expect(ctx.sources.length).toBe(n0);
    engine.setHidden(false);
    engine.play('sfx-leap');
    expect(ctx.sources.length).toBe(n0 + 1);
  });

  it('plays a stinger and ambience loops', () => {
    const n0 = ctx.sources.length;
    engine.stinger('mus-chorus');
    expect(ctx.sources.length - n0).toBe(getCompiled('mus-chorus').notes.length);
    engine.setAmbience(true);
    const loops = ctx.sources.filter((s) => s.loop);
    expect(loops.length).toBe(3);
    engine.setSettings({ music: 0.2, sfx: 1, muted: false });
    engine.setMusic(null);
  });
});

describe('iPad Silent Mode (AU-06)', () => {
  it('asks to play like a media app before the sound starts', async () => {
    const nav = globalThis.navigator as unknown as { audioSession?: { type: string } };
    const session = { type: 'auto' };
    Object.defineProperty(nav, 'audioSession', { value: session, configurable: true });
    try {
      void new AudioEngine().init();
      expect(session.type).toBe('playback');
    } finally { delete nav.audioSession; }
  });
});
