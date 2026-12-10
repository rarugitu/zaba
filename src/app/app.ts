/**
 * The application: owns the simulation, input, audio, settings and platform, and binds controllers to frogs.
 * Phaser scenes read from it; nothing here depends on Phaser.
 */
import { World } from '../sim/world.ts';
import { T } from '../sim/tuning.ts';
import type { PlayerInput, WorldEvent } from '../sim/types.ts';
import { InputManager, type Controller } from '../input/input.ts';
import { AudioEngine } from '../audio/engine.ts';
import { store, requestPersistence, type Settings } from './storage.ts';
import { I18n } from './i18n.ts';
import { Platform } from './platform.ts';
import type { SfxId } from '../assets/spec.ts';

export type Screen = 'play' | 'pause' | 'settings' | 'controls' | 'parent' | 'parent-page' | 'setup';

export interface FxRequest { id: string; x: number; y: number; variant?: string; z?: number }

export class App {
  settings: Settings;
  readonly i18n = new I18n();
  readonly platform = new Platform();
  readonly input: InputManager;
  readonly audio = new AudioEngine();
  world: World;
  /** controller key → frog id */
  bindings = new Map<string, number>();
  /** frog id → last controller id string (to prefer the same controller on reconnect, MP-06) */
  lastController = new Map<number, string>();
  screen: Screen = 'play';
  /** Who controls the open menu (UI-04): a controller key, or 'keyboard-menu'. */
  menuOwner: string | null = null;
  hidden = false;
  /** Ticks remaining for the "meadow is full" picture (MP-08). */
  fullT = 0;
  /** Effects requested by the simulation; the renderer drains this. */
  fx: FxRequest[] = [];
  /** Recent chorus, for the celebration effects. */
  chorusAt = -1;
  private acc = 0;
  private lastMusicSwitch = 0;
  private musicB = false;
  private audioStarted = false;
  private firstGestureDone = false;
  readonly version: string;
  readonly dev: boolean;

  constructor(opts: { version: string; dev: boolean; seed?: number; getGamepads?: () => (Gamepad | null)[] }) {
    this.version = opts.version;
    this.dev = opts.dev;
    this.settings = store.loadSettings();
    this.i18n.set(this.settings.lang);
    this.input = new InputManager({ savedProfiles: () => store.profiles(), getGamepads: opts.getGamepads });
    this.world = new World({
      seed: opts.seed ?? (Date.now() & 0xffffffff),
      settings: { bumping: this.settings.bumping, stork: this.settings.stork },
      previousSessions: store.sessions(),
    });
    this.input.onGesture = () => this.gesture();
    this.input.onDisconnect = (c) => this.controllerLost(c);
    void requestPersistence();
  }

  /** The picture changed size: make the meadow just big enough to cover it (WD-07). */
  resizeView(viewW: number, viewH: number) {
    this.world.resize(Math.ceil(viewW / T.tile), Math.ceil(viewH / T.tile));
  }

  // ------------------------------------------------------------------ audio & gestures

  /** A user gesture happened (key, click, or a controller press read in the game loop): start sound (AU-06). */
  gesture() {
    void this.audio.resume().then((ok) => { if (ok) this.startAudio(); });
    if (!this.firstGestureDone) {
      this.firstGestureDone = true;
      if (this.settings.startFullscreen && !this.platform.fullscreen) void this.platform.setFullscreen(true);
    }
  }

  private startAudio() {
    if (this.audioStarted) return;
    this.audioStarted = true;
    this.audio.setSettings({ music: this.settings.music, sfx: this.settings.sfx, muted: this.settings.muted });
    this.audio.setMusic(this.world.stork.present || this.world.stork.s.state === 'warning' ? 'mus-stork' : 'mus-meadow', 1500);
    this.audio.setAmbience(true);
  }

  get soundBlocked(): boolean { return !this.audio.running; }

  // ------------------------------------------------------------------ settings

  updateSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch };
    store.saveSettings(this.settings);
    this.i18n.set(this.settings.lang);
    this.world.settings = { bumping: this.settings.bumping, stork: this.settings.stork };
    if ('stork' in patch) this.world.stork.settingsChanged();
    this.audio.setSettings({ music: this.settings.music, sfx: this.settings.sfx, muted: this.settings.muted });
  }

  // ------------------------------------------------------------------ controllers ↔ frogs

  frogFor(key: string) {
    const id = this.bindings.get(key);
    return id === undefined ? undefined : this.world.frog(id);
  }

  controllerFor(frogId: number): Controller | undefined {
    for (const [key, id] of this.bindings) if (id === frogId) return this.input.controllers.get(key);
    return undefined;
  }

  private controllerLost(c: Controller) {
    const frogId = this.bindings.get(c.key);
    if (frogId === undefined) return;
    this.bindings.delete(c.key);
    this.lastController.set(frogId, c.id);
    this.world.disconnect(frogId);
    if (this.menuOwner === c.key) this.menuOwner = null;
  }

  /** Unbound controllers that pressed a button join, or wake a sleeping frog (MP-02, MP-06, MP-08). */
  private handleJoins() {
    for (const c of this.input.joinPresses()) {
      if (this.bindings.has(c.key)) continue;
      c.pressed.clear();
      const bound = new Set(this.bindings.values());
      const sleepers = this.world.frogs.filter((f) => !f.connected && f.state !== 'gone' && f.state !== 'leave' && !bound.has(f.id));
      const sleeper = sleepers.find((f) => this.lastController.get(f.id) === c.id) ?? sleepers[0];
      if (sleeper) {
        this.bindings.set(c.key, sleeper.id);
        this.world.reconnect(sleeper.id);
        continue;
      }
      const frog = this.world.join();
      if (!frog) { this.fullT = 120; this.play('ui-full'); continue; }
      this.bindings.set(c.key, frog.id);
    }
  }

  // ------------------------------------------------------------------ main loop

  /** Called every rendered frame with the elapsed time in ms. Returns the number of simulation steps run. */
  frame(nowMs: number, deltaMs: number): number {
    this.input.poll(nowMs);
    if (this.fullT > 0) this.fullT--;
    // Music variety (SG-06): alternate the two meadow loops every few minutes.
    if (this.audioStarted && this.screen === 'play' && !this.world.stork.present && this.world.stork.s.state !== 'warning' && nowMs - this.lastMusicSwitch > 300_000) {
      this.lastMusicSwitch = nowMs;
      this.musicB = !this.musicB;
      this.audio.setMusic(this.musicB ? 'mus-meadow-b' : 'mus-meadow', 3000);
    }

    if (this.screen !== 'play' || this.hidden) {
      this.platform.setKeepAwake(false);
      return 0;
    }
    // Pause: a frog's controller presses Start/Options, or Esc on the keyboard (UI-04, IN-05).
    for (const key of this.bindings.keys()) {
      if (this.input.takeStart(key)) { this.openPause(key); return 0; }
    }
    if (this.input.keyPressed('Escape') && this.world.frogs.length) { this.openPause('keyboard-menu'); this.input.clearPresses(); return 0; }
    this.handleJoins();

    this.platform.setKeepAwake(this.world.frogs.some((f) => f.state !== 'sleep' && f.state !== 'gone'));
    this.acc += Math.min(deltaMs, 250);
    const stepMs = 1000 / 60;
    let steps = 0;
    while (this.acc >= stepMs) {
      this.acc -= stepMs;
      const inputs = new Map<number, PlayerInput>();
      for (const [key, id] of this.bindings) inputs.set(id, this.input.takePlayerInput(key));
      this.world.step(inputs);
      this.handleEvents(this.world.events);
      steps++;
    }
    return steps;
  }

  private handleEvents(events: WorldEvent[]) {
    for (const e of events) {
      switch (e.type) {
        case 'sfx': this.play(e.id, e.x); break;
        case 'croak': this.audio.croak(e.player as 0 | 1 | 2 | 3, e.short, this.pan(e.x)); break;
        case 'join': this.audio.joinChime(e.player as 0 | 1 | 2 | 3); break;
        case 'left':
          for (const [key, id] of this.bindings) if (id === e.frogId) this.bindings.delete(key);
          this.lastController.delete(e.frogId);
          break;
        case 'fx': this.fx.push({ id: e.id, x: e.x, y: e.y, variant: e.variant, z: e.z }); break;
        case 'chorus':
          this.chorusAt = this.world.tick;
          this.audio.stinger('mus-chorus');
          this.audio.play('sfx-chorus');
          break;
        case 'stork':
          if (e.phase === 'warning') this.audio.setMusic('mus-stork', 1500);
          if (e.phase === 'gone') this.audio.setMusic(this.musicB ? 'mus-meadow-b' : 'mus-meadow', 2500);
          break;
        case 'rumble': {
          if (!this.settings.rumble) break;
          const c = this.controllerFor(e.frogId);
          if (c) this.input.rumble(c.key, e.strength, e.ms);
          break;
        }
        case 'session-start': store.addSession(); break;
        case 'feast':
          if (e.phase === 'start') this.audio.setMusic('mus-fly-feast', 800);
          if (e.phase === 'level') this.audio.play('sfx-flower-open');
          if (e.phase === 'end') { this.audio.stinger('mus-chorus'); this.audio.play('sfx-chorus'); }
          if (e.phase === 'done') this.audio.setMusic(this.musicB ? 'mus-meadow-b' : 'mus-meadow', 2000);
          break;
      }
    }
  }

  pan(x?: number): number {
    return x === undefined ? 0 : Math.max(-0.8, Math.min(0.8, (x / this.world.map.width) * 2 - 1));
  }

  play(id: SfxId, x?: number) { this.audio.play(id, { pan: this.pan(x) }); }

  // ------------------------------------------------------------------ menus

  openPause(owner: string) {
    this.screen = 'pause';
    this.menuOwner = owner;
    this.audio.setPaused(true);
    this.play('ui-pause');
    this.input.clearPresses();
  }

  resume() {
    this.screen = 'play';
    this.menuOwner = null;
    this.audio.setPaused(false);
    this.play('ui-resume');
    this.input.clearPresses();
  }

  /** "Send my frog home" (MP-07) for the menu owner's frog. */
  sendHome() {
    const frog = this.menuOwner ? this.frogFor(this.menuOwner) : undefined;
    if (frog) this.world.leave(frog.id);
    this.resume();
  }

  setHidden(hidden: boolean) {
    this.hidden = hidden;
    this.audio.setHidden(hidden);
    // Coming back shows the pause overlay when frogs are playing (IN-10).
    if (hidden && this.screen === 'play' && this.world.frogs.length) this.openPause(this.menuOwner ?? [...this.bindings.keys()][0] ?? 'keyboard-menu');
  }
}
