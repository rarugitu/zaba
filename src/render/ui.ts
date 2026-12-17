/**
 * HUD and menus (§10). Pictures first, text only for parents. Every screen works with a controller
 * (stick/D-pad to move, South to confirm, East to go back), the keyboard and the mouse (IN-05, IN-06, UI-11).
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { DEFAULT_SETTINGS, store } from '../app/storage.ts';
import { pages, type TextKey } from '../app/i18n.ts';
import { T, calmTicks } from '../sim/tuning.ts';
import { FONT_KEY, textWidth, wrap } from './text.ts';
import { frameAt, spec } from './sheets.ts';
import type { Family } from '../input/profiles.ts';
import { KEYBOARD_SCHEMES, keyLabel } from '../input/input.ts';
import { TouchControls } from './touch.ts';
import { STANDARD_PROFILE, type Btn, type Profile } from '../input/profiles.ts';

interface Item {
  icon: string;
  label: () => string;
  value?: () => string;
  confirm?: () => void;
  left?: () => void;
  right?: () => void;
}

/** `split`: clicks left of this x turn the value down, the others turn it up. */
interface Hit { x: number; y: number; w: number; h: number; index: number; split?: number }

/** Picture size in game pixels; changes with the window (WD-07). Everything is placed from the middle or an edge. */
let W: number = T.viewW, H: number = T.viewH;
/** A y position designed for the 216 px high picture, kept at the same distance from the middle. */
const midY = (y: number) => Math.round(H / 2 - T.viewH / 2) + y;
const INK = 0x1f2433;
const WHITE = 0xfbf7ef;
/** Line height on the Parent corner pages. */
const LINE_H = 12;

export class UIScene extends Phaser.Scene {
  private hud!: Phaser.GameObjects.Container;
  private menu!: Phaser.GameObjects.Container;
  private slots: Phaser.GameObjects.Sprite[] = [];
  private pressAny!: Phaser.GameObjects.Sprite;
  private pressKeys!: Phaser.GameObjects.Sprite;
  /** On-screen controls, only on a tablet (IN-16). */
  private touch: TouchControls | null = null;
  /** A finger on a menu: where it went down, and whether it has scrolled since. */
  private finger: { id: number; y: number; scroll: number; moved: boolean } | null = null;
  private logo!: Phaser.GameObjects.Sprite;
  private full!: Phaser.GameObjects.Sprite;
  private soundIcon!: Phaser.GameObjects.Sprite;
  private soundText!: Phaser.GameObjects.Container;
  private focus = 0;
  private items: Item[] = [];
  private hits: Hit[] = [];
  private dirty = true;
  private lastScreen = '';
  private t = 0;
  private scroll = 0;
  private pageKey: 'connect' | 'install' | 'trouble' | 'credits' | 'about' = 'connect';
  private toast = '';
  private toastT = 0;
  private setupState: { key: string | null; step: number; map: Profile; msg: string; timer: number } | null = null;

  constructor() { super('ui'); }

  get app(): App { return this.registry.get('app') as App; }
  private tr(k: TextKey) { return this.app.i18n.t(k); }

  create() {
    W = this.scale.width; H = this.scale.height;
    this.hud = this.add.container(0, 0).setDepth(10);
    this.menu = this.add.container(0, 0).setDepth(20);
    for (let i = 0; i < 4; i++) {
      const s = this.add.sprite(0, 0, 'ui-slot', frameAt('ui-slot', 'still', 0, 'D', 'empty'));
      this.slots.push(s);
      this.hud.add(s);
    }
    this.pressAny = this.add.sprite(0, 0, 'ui-press-any', 0);
    this.pressKeys = this.add.sprite(0, 0, 'ui-press-keys', 0);
    this.logo = this.add.sprite(0, 0, 'logo', 0);
    this.full = this.add.sprite(0, 0, 'ui-full', 0).setVisible(false);
    this.soundIcon = this.add.sprite(12, 12, 'ui-icon', frameAt('ui-icon', 'still', 0, 'D', 'sound-off'));
    this.soundText = this.add.container(24, 6);
    this.soundText.add(this.add.bitmapText(1, 1, FONT_KEY, '').setTint(INK));
    this.soundText.add(this.add.bitmapText(0, 0, FONT_KEY, '').setTint(WHITE));
    this.hud.add([this.pressAny, this.pressKeys, this.logo, this.full, this.soundIcon, this.soundText]);

    if (this.app.platform.touchControls) this.touch = new TouchControls(this, this.app);
    this.layoutHud();
    this.scale.on(Phaser.Scale.Events.RESIZE, () => {
      W = this.scale.width; H = this.scale.height;
      this.layoutHud();
      this.touch?.resize();
      this.dirty = true;
    });

    // Mouse (IN-06): hover focuses, click confirms; clicking anywhere also counts as a gesture for sound (AU-06).
    const canvas = this.game.canvas;
    // A finger clicks when it lifts: browsers only allow fullscreen then, and until then it may still scroll a page.
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') this.onPointer(e, true); else this.fingerDown(e); });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') this.onPointer(e, false); else this.fingerMove(e); });
    canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') this.fingerUp(e); });
    canvas.addEventListener('pointercancel', () => { this.finger = null; });
    canvas.addEventListener('wheel', (e) => { if (this.app.screen === 'parent-page') { this.scroll = Math.max(0, this.scroll + Math.sign(e.deltaY)); this.dirty = true; } }, { passive: true });
  }

  /** Put the HUD pictures where they belong on the current picture size (whole pixels, AR-02). */
  private layoutHud() {
    const cx = Math.round(W / 2);
    this.slots.forEach((s, i) => s.setPosition(cx + (i - 1.5) * 24, H - 9));
    this.logo.setPosition(cx, midY(40));
    // On a tablet the on-screen controls stand in for the keys.
    this.pressAny.setPosition(this.touch ? cx : cx - 30, midY(114));
    this.pressKeys.setPosition(cx + 30, midY(114));
    this.full.setPosition(cx, H - 30);
  }

  // ------------------------------------------------------------------ input

  private fingerDown(e: PointerEvent) {
    const p = this.app.platform.toGame(e);
    if (!p || this.app.screen === 'play' || this.finger) return;
    this.finger = { id: e.pointerId, y: p.y, scroll: this.scroll, moved: false };
    this.onPointer(e, false);
  }

  private fingerMove(e: PointerEvent) {
    const f = this.finger, p = this.app.platform.toGame(e);
    if (!f || !p || f.id !== e.pointerId) return;
    if (Math.abs(p.y - f.y) > 6) f.moved = true;
    if (!f.moved || this.app.screen !== 'parent-page') return;
    const scroll = Math.max(0, f.scroll + Math.round((f.y - p.y) / LINE_H));
    if (scroll !== this.scroll) { this.scroll = scroll; this.dirty = true; }
  }

  private fingerUp(e: PointerEvent) {
    this.app.gesture();
    const f = this.finger;
    if (!f || f.id !== e.pointerId) return; // e.g. the finger that just pressed pause
    this.finger = null;
    if (!f.moved) this.onPointer(e, true);
  }

  private onPointer(e: PointerEvent, click: boolean) {
    const app = this.app;
    if (click) app.gesture();
    const p = app.platform.toGame(e);
    if (!p) return;
    if (app.screen === 'play') return;
    const hit = this.hits.find((h) => p.x >= h.x && p.x < h.x + h.w && p.y >= h.y && p.y < h.y + h.h);
    if (!hit) return;
    if (hit.index === -1) { if (click) this.back(); return; }
    if (hit.index !== this.focus) { this.focus = hit.index; this.dirty = true; }
    if (click) {
      const it = this.items[hit.index];
      if (it?.confirm) { it.confirm(); app.play('ui-confirm'); }
      else if (it?.right) {
        if (it.left && hit.split !== undefined && p.x < hit.split && p.x > hit.split - 40) it.left(); else it.right();
        app.play('ui-move');
      }
      this.dirty = true;
    }
  }

  private back() {
    const app = this.app;
    app.play('ui-back');
    switch (app.screen) {
      case 'pause': app.resume(); break;
      case 'settings': case 'controls': case 'parent': this.go('pause'); break;
      case 'parent-page': case 'setup': this.cancelSetup(); this.go('parent'); break;
      default: break;
    }
  }

  private go(screen: App['screen']) {
    this.app.screen = screen;
    this.focus = 0;
    this.scroll = 0;
    this.dirty = true;
  }

  private handleMenuInput() {
    const app = this.app;
    if (app.screen === 'play') return;
    if (app.screen === 'setup' && this.setupState?.key) return; // the wizard reads raw input
    const m = app.input.takeMenuInput(app.screen === 'pause' || app.screen === 'settings' || app.screen === 'controls' ? app.menuOwner : null);
    app.input.clearPresses();
    if (m.start) { app.resume(); return; }
    if (m.back) { this.back(); return; }
    if (app.screen === 'parent-page') {
      if (m.down) { this.scroll++; this.dirty = true; }
      if (m.up) { this.scroll = Math.max(0, this.scroll - 1); this.dirty = true; }
      if (m.confirm) this.back();
      return;
    }
    const n = this.items.length;
    if (!n) return;
    const horizontal = app.screen === 'pause';
    const prev = horizontal ? m.left : m.up, next = horizontal ? m.right : m.down;
    if (prev) { this.focus = (this.focus + n - 1) % n; app.play('ui-move'); this.dirty = true; }
    if (next) { this.focus = (this.focus + 1) % n; app.play('ui-move'); this.dirty = true; }
    const it = this.items[this.focus];
    if (!horizontal && m.left && it?.left) { it.left(); app.play('ui-move'); this.dirty = true; }
    if (!horizontal && m.right && it?.right) { it.right(); app.play('ui-move'); this.dirty = true; }
    if (m.confirm && it) {
      if (it.confirm) it.confirm(); else it.right?.();
      app.play('ui-confirm');
      this.dirty = true;
    }
  }

  // ------------------------------------------------------------------ menus

  private buildItems(): Item[] {
    const app = this.app;
    const s = () => app.settings;
    const onOff = (v: boolean) => this.tr(v ? 'value.on' : 'value.off');
    const vol = (v: number) => '■'.replace('■', '') + `${Math.round(v * 10)}/10`;
    switch (app.screen) {
      case 'pause': return [
        { icon: 'resume', label: () => this.tr('pause.resume'), confirm: () => app.resume() },
        { icon: 'settings', label: () => this.tr('pause.settings'), confirm: () => this.go('settings') },
        { icon: 'controls', label: () => this.tr('pause.controls'), confirm: () => this.go('controls') },
        { icon: 'send-home', label: () => this.tr('pause.home'), confirm: () => app.sendHome() },
        { icon: 'parent', label: () => this.tr('pause.parent'), confirm: () => this.go('parent') },
      ];
      case 'settings': {
        const step = (k: 'music' | 'sfx', d: number) => () => app.updateSettings({ [k]: Math.round(Math.max(0, Math.min(1, s()[k] + d)) * 10) / 10 } as Partial<typeof DEFAULT_SETTINGS>);
        const cycle = <V,>(list: V[], cur: () => V, set: (v: V) => void, d: number) => () => set(list[(list.indexOf(cur()) + d + list.length) % list.length]);
        const langs = ['auto', 'en', 'pl'] as const;
        const storks = ['often', 'sometimes', 'never'] as const;
        return [
          { icon: 'music', label: () => this.tr('settings.music'), value: () => vol(s().music), left: step('music', -0.1), right: step('music', 0.1) },
          { icon: 'effects', label: () => this.tr('settings.sfx'), value: () => vol(s().sfx), left: step('sfx', -0.1), right: step('sfx', 0.1) },
          { icon: 'language', label: () => this.tr('settings.language'), value: () => this.tr(`value.${s().lang}` as TextKey),
            left: cycle([...langs], () => s().lang, (v) => app.updateSettings({ lang: v }), -1), right: cycle([...langs], () => s().lang, (v) => app.updateSettings({ lang: v }), 1) },
          { icon: 'bumping', label: () => this.tr('settings.bumping'), value: () => onOff(s().bumping), right: () => app.updateSettings({ bumping: !s().bumping }), left: () => app.updateSettings({ bumping: !s().bumping }) },
          { icon: 'stork', label: () => this.tr('settings.stork'), value: () => this.tr(`value.${s().stork}` as TextKey),
            left: cycle([...storks], () => s().stork, (v) => app.updateSettings({ stork: v }), -1), right: cycle([...storks], () => s().stork, (v) => app.updateSettings({ stork: v }), 1) },
          { icon: 'rumble', label: () => this.tr('settings.rumble'), value: () => onOff(s().rumble), right: () => app.updateSettings({ rumble: !s().rumble }), left: () => app.updateSettings({ rumble: !s().rumble }) },
          { icon: 'fullscreen', label: () => this.tr('settings.fullscreen'), value: () => onOff(app.platform.fullscreen), confirm: () => { void app.platform.setFullscreen(!app.platform.fullscreen).then(() => { this.dirty = true; }); } },
          { icon: 'fullscreen', label: () => this.tr('settings.startFullscreen'), value: () => onOff(s().startFullscreen), right: () => app.updateSettings({ startFullscreen: !s().startFullscreen }), left: () => app.updateSettings({ startFullscreen: !s().startFullscreen }) },
          { icon: 'motion', label: () => this.tr('settings.motion'), value: () => onOff(s().reduceMotion), right: () => app.updateSettings({ reduceMotion: !s().reduceMotion }), left: () => app.updateSettings({ reduceMotion: !s().reduceMotion }) },
          { icon: 'reset', label: () => this.tr('settings.reset'), confirm: () => { app.updateSettings({ ...DEFAULT_SETTINGS }); this.showToast(this.tr('settings.resetDone')); } },
        ];
      }
      case 'parent': {
        const open = (k: typeof this.pageKey) => () => { this.pageKey = k; this.go('parent-page'); };
        const list: Item[] = [
          { icon: 'controls', label: () => this.tr('parent.connect'), confirm: open('connect') },
          { icon: 'fullscreen', label: () => this.tr('parent.install'), confirm: open('install') },
          { icon: 'settings', label: () => this.tr('parent.trouble'), confirm: open('trouble') },
          { icon: 'controls', label: () => this.tr('parent.setup'), confirm: () => this.startSetup() },
          { icon: 'parent', label: () => this.tr('parent.credits'), confirm: open('credits') },
          { icon: 'language', label: () => this.tr('parent.about'), confirm: open('about') },
        ];
        if (app.platform.canInstall) list.splice(2, 0, { icon: 'resume', label: () => this.tr('parent.installNow'), confirm: () => { void app.platform.install(); } });
        return list;
      }
      default: return [];
    }
  }

  private showToast(s: string) { this.toast = s; this.toastT = 150; this.dirty = true; }

  private panel(x: number, y: number, w: number, h: number) {
    const p = this.add.nineslice(x, y, 'ui-panel', 0, w, h, 8, 8, 8, 8).setOrigin(0);
    this.menu.add(p);
    return p;
  }

  private label(x: number, y: number, s: string, color = INK, shadow = false) {
    if (shadow) this.menu.add(this.add.bitmapText(x + 1, y + 1, FONT_KEY, s).setTint(INK));
    const b = this.add.bitmapText(x, y, FONT_KEY, s).setTint(color);
    this.menu.add(b);
    return b;
  }

  private icon(x: number, y: number, name: string) {
    const s = this.add.sprite(x, y, 'ui-icon', frameAt('ui-icon', 'still', 0, 'D', name));
    this.menu.add(s);
    return s;
  }

  private focusFrame(x: number, y: number, w: number, h: number) {
    const f = this.add.nineslice(x, y, 'ui-focus', frameAt('ui-focus', 'pulse', this.t, 'D'), w, h, 8, 8, 8, 8).setOrigin(0);
    this.menu.add(f);
  }

  private backButton() {
    this.icon(14, 14, 'back');
    this.hits.push({ x: 4, y: 4, w: 20, h: 20, index: -1 });
  }

  private render() {
    const app = this.app;
    this.menu.removeAll(true);
    this.hits = [];
    if (app.screen === 'play') return;
    // Dim the meadow (AT-06 shadow tone).
    this.menu.add(this.add.rectangle(0, 0, W, H, INK, 0.35).setOrigin(0));
    switch (app.screen) {
      case 'pause': this.renderPause(); break;
      case 'settings': case 'parent': this.renderList(); break;
      case 'controls': this.renderControls(); break;
      case 'parent-page': this.renderPage(); break;
      case 'setup': this.renderSetup(); break;
    }
    if (this.toastT > 0) this.label(Math.round(W / 2 - textWidth(this, this.toast) / 2), H - 22, this.toast, WHITE, true);
  }

  private renderPause() {
    const n = this.items.length, bw = 36, gap = 8;
    const total = n * bw + (n - 1) * gap;
    const x0 = Math.round(W / 2 - total / 2), y0 = midY(80);
    this.items.forEach((it, i) => {
      const x = x0 + i * (bw + gap);
      this.panel(x, y0, bw, bw);
      this.icon(x + bw / 2, y0 + bw / 2, it.icon);
      if (i === this.focus) this.focusFrame(x - 2, y0 - 2, bw + 4, bw + 4);
      this.hits.push({ x, y: y0, w: bw, h: bw, index: i });
    });
    const lbl = this.items[this.focus]?.label() ?? '';
    this.label(Math.round(W / 2 - textWidth(this, lbl) / 2), y0 + bw + 10, lbl, WHITE, true);
  }

  private renderList() {
    const app = this.app;
    const title = this.tr(app.screen === 'settings' ? 'settings.title' : 'parent.title');
    const rowH = 16, w = 260;
    const h = 24 + this.items.length * rowH + 8;
    const x0 = Math.round(W / 2 - w / 2), y0 = Math.max(4, Math.round(H / 2 - h / 2));
    this.panel(x0, y0, w, h);
    this.label(x0 + 12, y0 + 7, title, INK);
    this.items.forEach((it, i) => {
      const y = y0 + 22 + i * rowH;
      if (i === this.focus) this.focusFrame(x0 + 4, y - 3, w - 8, rowH + 2);
      this.icon(x0 + 16, y + 6, it.icon);
      this.label(x0 + 28, y + 2, it.label(), INK);
      let split: number | undefined;
      if (it.value) {
        const v = it.value();
        const arrows = it.left ? `‹ ${v} ›`.replace('‹', '<').replace('›', '>') : v;
        this.label(x0 + w - 12 - textWidth(this, arrows), y + 2, arrows, 0x2d6b3b);
        split = x0 + w - 12 - textWidth(this, arrows) / 2;
      }
      this.hits.push({ x: x0 + 4, y: y - 2, w: w - 8, h: rowH, index: i, split });
    });
    this.backButton();
  }

  /** A keycap with its name, centred on (cx, cy). */
  private key(cx: number, cy: number, code: string) {
    const name = keyLabel(code);
    const tiny = name === ',' || name === '.'; // too small to read at the normal size
    const tw = (textWidth(this, name) - 1) * (tiny ? 2 : 1);
    const w = Math.max(14, tw + 8), x = Math.round(cx - w / 2), y = Math.round(cy - 7);
    this.menu.add(this.add.nineslice(x, y, 'ui-key', 0, w, 15, 4, 4, 4, 5).setOrigin(0));
    const b = this.label(x + Math.floor((w - tw) / 2), tiny ? y - 7 : y + 1, name, INK);
    if (tiny) b.setScale(2);
  }

  /**
   * Controls picture (UI-06): what every button and key does, side by side for a controller and for the two
   * frogs on the keyboard (IN-05). Each action is a frog picture.
   */
  private renderControls() {
    const app = this.app;
    const owner = app.menuOwner ? app.input.controllers.get(app.menuOwner) : undefined;
    // The controller in use; with a keyboard or the touch screen in charge, any connected one.
    const pad = owner?.pad ? owner : [...app.input.controllers.values()].find((c) => c.pad);
    const fam: Family = pad?.family ?? 'generic';
    const prompt: 'ps' | 'xbox' | 'nintendo' | 'diamond' = fam === 'generic' ? 'diamond' : fam;
    const w = 340, h = 200, x0 = Math.round(W / 2 - w / 2), y0 = midY(8);
    this.panel(x0, y0, w, h);
    this.label(x0 + 12, y0 + 8, this.tr('controls.title'), INK);
    const ownerFrog = app.menuOwner ? app.frogFor(app.menuOwner) : undefined;
    const frogTex = `frog-p${(ownerFrog?.player ?? 0) + 1}`;
    const frogAnims = spec(frogTex).anims;
    const padX = x0 + 144, keysX = [x0 + 220, x0 + 292];

    this.menu.add(this.add.sprite(padX, y0 + 30, 'ui-controller', frameAt('ui-controller', 'still', 0, 'D', fam)));
    const button = (name: string, x: number, y: number) => this.menu.add(this.add.sprite(x, y, 'ui-prompt', frameAt('ui-prompt', name, 0, 'D', prompt)));

    const rows: { btn: Btn | 'move'; anim: string; frame: number; text: string }[] = [
      { btn: 'move', anim: 'hop', frame: 1, text: this.tr('action.move') },
      { btn: 'south', anim: 'leap-air', frame: 0, text: this.tr('action.leap') },
      { btn: 'west', anim: 'tongue', frame: 2, text: this.tr('action.tongue') },
      { btn: 'north', anim: 'croak', frame: 2, text: this.tr('action.croak') },
      { btn: 'east', anim: 'crouch', frame: 1, text: this.tr('action.hide') },
      { btn: 'start', anim: 'idle', frame: 0, text: this.tr('action.pause') },
    ];
    rows.forEach(({ btn, anim, frame, text }, i) => {
      const y = y0 + 64 + i * 23;
      if (i > 0) this.menu.add(this.add.rectangle(x0 + 12, y - 12, w - 24, 1, 0xc98f5a, 0.5).setOrigin(0));
      const ms = frogAnims.find((a) => a.name === anim)!.ms;
      this.menu.add(this.add.sprite(x0 + 26, y - 2, frogTex, frameAt(frogTex, anim, Math.round((frame * ms * 60) / 1000), 'S')));
      this.label(x0 + 44, y - 5, text, INK);
      if (btn === 'move') { button('stick', padX - 7, y); button('dpad', padX + 7, y); } else button(btn, padX, y);
      KEYBOARD_SCHEMES.forEach((s, k) => {
        const x = keysX[k];
        if (btn === 'move') {
          // Like on the keyboard: up above left, down, right.
          this.key(x, y - 15, s.move.up);
          [s.move.left, s.move.down, s.move.right].forEach((code, j) => this.key(x + (j - 1) * 15, y, code));
          return;
        }
        const code = btn === 'start' ? 'Escape' : s.buttons.find(([, b]) => b === btn)?.[0];
        if (code) this.key(x, y, code);
        else this.label(x - 2, y - 5, '–', 0x8a7f6a); // hiding is controller only
      });
    });
    this.backButton();
  }

  private renderPage() {
    const app = this.app;
    const text = pages(app.i18n.lang, app.version)[this.pageKey];
    const titleKey = { connect: 'parent.connect', install: 'parent.install', trouble: 'parent.trouble', credits: 'parent.credits', about: 'parent.about' }[this.pageKey] as TextKey;
    const w = 340, h = 196, x0 = Math.round(W / 2 - w / 2), y0 = midY(10);
    this.panel(x0, y0, w, h);
    this.label(x0 + 12, y0 + 7, this.tr(titleKey), INK);
    const lines = wrap(this, text, w - 28);
    const visible = 13;
    this.scroll = Math.min(this.scroll, Math.max(0, lines.length - visible));
    lines.slice(this.scroll, this.scroll + visible).forEach((l, i) => this.label(x0 + 14, y0 + 24 + i * LINE_H, l, INK));
    if (this.scroll + visible < lines.length) this.label(x0 + w - 14 - textWidth(this, '↓'), y0 + h - 14, '↓', 0x2d6b3b);
    if (this.pageKey === 'install' && app.platform.canInstall) {
      this.items = [{ icon: 'resume', label: () => this.tr('parent.installNow'), confirm: () => { void app.platform.install(); } }];
    }
    this.backButton();
  }

  // ------------------------------------------------------------------ controller setup wizard (IN-04)

  private static readonly SETUP_STEPS: { btn: Btn; key: TextKey }[] = [
    { btn: 'south', key: 'action.leap' }, { btn: 'west', key: 'action.tongue' }, { btn: 'north', key: 'action.croak' },
    { btn: 'east', key: 'action.hide' }, { btn: 'start', key: 'action.pause' },
  ];

  private startSetup() {
    const app = this.app;
    this.go('setup');
    this.setupState = { key: null, step: 0, map: { buttons: {}, axes: { ...STANDARD_PROFILE.axes } }, msg: this.tr('setup.choose'), timer: 60 * 30 };
    app.input.rawListener = (padKey, kind, index, value) => this.onRaw(padKey, kind, index, value);
  }

  private cancelSetup() {
    this.app.input.rawListener = null;
    this.setupState = null;
  }

  private onRaw(padKey: string, kind: 'button' | 'axis', index: number, value: number) {
    const st = this.setupState;
    if (!st) return;
    st.timer = 60 * 30;
    if (!st.key) {
      if (kind === 'button') { st.key = padKey; st.step = 0; }
      this.dirty = true;
      return;
    }
    if (padKey !== st.key) return;
    const steps = UIScene.SETUP_STEPS;
    if (st.step < steps.length) {
      if (kind !== 'button') return;
      st.map.buttons[steps[st.step].btn] = index;
      st.step++;
    } else if (st.step === steps.length) {
      if (kind !== 'axis' || value < 0) return;
      st.map.axes.lx = index; st.step++;
    } else if (st.step === steps.length + 1) {
      if (kind !== 'axis' || value < 0 || index === st.map.axes.lx) return;
      st.map.axes.ly = index;
      st.map.axes.rx = st.map.axes.lx === 0 ? 2 : 0; st.map.axes.ry = st.map.axes.ly === 1 ? 3 : 1;
      // Fill the rest from the standard layout where it doesn't clash.
      const used = new Set(Object.values(st.map.buttons));
      for (const [b, i] of Object.entries(STANDARD_PROFILE.buttons) as [Btn, number][]) if (st.map.buttons[b] === undefined && !used.has(i)) st.map.buttons[b] = i;
      const c = this.app.input.controllers.get(st.key);
      if (c) store.saveProfile(c.model, st.map);
      st.step++;
      st.msg = this.tr('setup.saved');
      this.app.input.rawListener = null;
      this.time.delayedCall(2500, () => { if (this.app.screen === 'setup') { this.cancelSetup(); this.go('parent'); } });
    }
    this.dirty = true;
  }

  private renderSetup() {
    const st = this.setupState;
    const w = 300, h = 120, x0 = Math.round(W / 2 - w / 2), y0 = midY(48);
    this.panel(x0, y0, w, h);
    this.label(x0 + 12, y0 + 7, this.tr('parent.setup'), INK);
    if (!st) return;
    const steps = UIScene.SETUP_STEPS;
    let line = st.msg;
    if (st.key && st.step < steps.length) line = `${this.tr('setup.press')} ${this.tr(steps[st.step].key)}`;
    else if (st.key && st.step === steps.length) line = this.tr('setup.move');
    else if (st.key && st.step === steps.length + 1) line = this.tr('setup.moveDown');
    wrap(this, line, w - 28).forEach((l, i) => this.label(x0 + 14, y0 + 28 + i * 12, l, INK));
    if (st.key && st.step < steps.length) {
      const btn = steps[st.step].btn;
      this.menu.add(this.add.sprite(x0 + w / 2, y0 + 70, 'ui-prompt', frameAt('ui-prompt', btn, 0, 'D', 'diamond')));
    }
    wrap(this, this.tr('setup.cancel'), w - 28).forEach((l, i) => this.label(x0 + 14, y0 + h - 26 + i * 12, l, 0x3b4257));
    this.backButton();
  }

  // ------------------------------------------------------------------ HUD

  private updateHud() {
    const app = this.app;
    const w = app.world;
    const frogs = w.frogs.filter((f) => f.state !== 'gone');
    // Lily-pad slots: empty, the player's color, or asleep (UI-02, UI-03).
    for (let i = 0; i < 4; i++) {
      const f = frogs.find((x) => x.player === i);
      const v = !f ? 'empty' : f.state === 'sleep' || !f.connected ? 'asleep' : `p${i + 1}`;
      this.slots[i].setFrame(frameAt('ui-slot', 'still', 0, 'D', v));
    }
    const attract = frogs.length === 0;
    // Attract mode: logo + "press any button" on a controller or the keyboard (GP-01), gone once the first frog joins (UI-02).
    this.logo.setVisible(attract);
    for (const s of [this.pressAny, this.pressKeys]) {
      const id = s.texture.key;
      s.setVisible(attract && !(this.touch && s === this.pressKeys)).setFrame(frameAt(id, 'pulse', calmTicks(id, this.t, this.app.settings.reduceMotion), 'D'));
    }
    this.full.setVisible(app.fullT > 0);
    // "Sound off" until a gesture unlocks audio (AU-06).
    const blocked = app.soundBlocked;
    this.soundIcon.setVisible(blocked);
    const txt = blocked && app.screen === 'play' && attract ? this.tr('sound.off') : '';
    (this.soundText.list[0] as Phaser.GameObjects.BitmapText).setText(txt);
    (this.soundText.list[1] as Phaser.GameObjects.BitmapText).setText(txt);
    this.hud.setVisible(app.screen === 'play' || app.screen === 'pause');
    this.touch?.update(this.t);
  }

  update(_time: number, delta: number) {
    const app = this.app;
    this.t += delta / (1000 / 60);
    if (this.toastT > 0 && --this.toastT === 0) this.dirty = true;
    if (app.screen !== this.lastScreen) {
      this.lastScreen = app.screen;
      if (app.screen !== 'setup' && this.setupState) this.cancelSetup();
      this.focus = 0;
      this.dirty = true;
    }
    if (this.setupState && --this.setupState.timer <= 0) { this.cancelSetup(); this.go('parent'); }
    if (this.setupState && app.input.keyPressed('Escape')) { this.cancelSetup(); this.go('parent'); }
    this.items = this.buildItems();
    this.handleMenuInput();
    this.items = this.buildItems();
    if (this.focus >= this.items.length) this.focus = Math.max(0, this.items.length - 1);
    // Animated focus frame: redraw a few times per second.
    if (app.screen !== 'play' && Math.floor(this.t) % 15 === 0) this.dirty = true;
    if (this.dirty) { this.dirty = false; this.render(); }
    this.updateHud();
    app.input.endFrame();
  }
}
