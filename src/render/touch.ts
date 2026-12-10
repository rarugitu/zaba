/**
 * Draws the on-screen controls for the iPad and turns fingers into presses (D38, IN-16).
 * A direction wheel for the left thumb, four buttons with frog pictures for the right one, and pause.
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { TOUCH_KEY } from '../input/input.ts';
import { touchLayout, touchTarget, wheelDirs, type Dir, type TouchBtn, type TouchLayout } from '../input/touch.ts';
import { calmTicks } from '../sim/tuning.ts';
import { frameAt, spec } from './sheets.ts';

/** The same frogs as in the controls table (UI-06), each with a prop that tells the actions apart. */
const PICTURE: Record<TouchBtn, [anim: string, frame: number]> = { south: ['leap-air', 0], west: ['tongue', 2], north: ['croak', 2], east: ['crouch', 1] };

type Prop = Phaser.GameObjects.Sprite | Phaser.GameObjects.Rectangle;

export class TouchControls {
  private scene: Phaser.Scene;
  private app: App;
  private box: Phaser.GameObjects.Container;
  private wheel: Phaser.GameObjects.Sprite;
  private buttons = new Map<TouchBtn, { base: Phaser.GameObjects.Sprite; frog: Phaser.GameObjects.Sprite; props: Prop[] }>();
  private pause: Phaser.GameObjects.Sprite;
  private layout!: TouchLayout;
  /** Fingers steering on the wheel, with their current directions. */
  private steering = new Map<number, Dir[]>();

  constructor(scene: Phaser.Scene, app: App) {
    this.scene = scene;
    this.app = app;
    app.input.touch.enabled = true;
    this.wheel = scene.add.sprite(0, 0, 'ui-touch-wheel', 0);
    this.pause = scene.add.sprite(0, 0, 'ui-touch-pause', 0);
    this.box = scene.add.container(0, 0, [this.wheel, this.pause]).setDepth(9);
    for (const btn of Object.keys(PICTURE) as TouchBtn[]) {
      const b = { base: scene.add.sprite(0, 0, 'ui-touch-button', 0), frog: scene.add.sprite(0, 0, 'frog-p1', 0), props: this.props(btn) };
      this.buttons.set(btn, b);
      this.box.add([b.base, b.frog, ...b.props]);
    }
    this.resize();

    const canvas = scene.game.canvas;
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, (e) => { this.steering.delete(e.pointerId); app.input.touch.release(e.pointerId); });
  }

  resize() {
    const l = this.layout = touchLayout(this.scene.scale.width, this.scene.scale.height);
    this.wheel.setPosition(l.wheel.x, l.wheel.y);
    this.pause.setPosition(l.pause.x, l.pause.y);
    for (const { btn, x, y } of l.buttons) { const b = this.buttons.get(btn)!; b.base.setPosition(x, y); b.frog.setPosition(btn === 'west' || btn === 'north' ? x - 3 : x, y - 2);
      for (const p of b.props) p.setPosition(x + (p.getData('dx') as number), y + (p.getData('dy') as number));
    }
  }

  /** Tongue out, a music note, or tall grass to hide in. */
  private props(btn: TouchBtn): Prop[] {
    const at = (p: Prop, dx: number, dy: number) => p.setData({ dx, dy }) as Prop;
    switch (btn) {
      case 'west': return [at(this.scene.add.rectangle(0, 0, 7, 2, 0xf29bb7), 7, 1), at(this.scene.add.sprite(0, 0, 'tongue-tip', 0), 11, 1)];
      case 'north': return [at(this.scene.add.sprite(0, 0, 'fx-note', frameAt('fx-note', spec('fx-note').anims[0].name, 0, 'D', spec('fx-note').variants?.[0] ?? null)), 9, -4)];
      case 'east': return [at(this.scene.add.sprite(0, 0, 'prop-tall-grass', 0), 0, 4)];
      default: return [];
    }
  }

  private get attract() { return !this.app.world.frogs.some((f) => f.state !== 'gone'); }

  private down(e: PointerEvent) {
    if (this.app.screen !== 'play') return;
    const p = this.app.platform.toGame(e);
    if (!p) return;
    const touch = this.app.input.touch;
    const target = touchTarget(this.layout, p.x, p.y);
    if (target === 'pause') {
      // Like Esc: there is a game to pause only once somebody plays.
      if (!this.attract) this.app.openPause(this.app.frogFor(TOUCH_KEY) ? TOUCH_KEY : 'keyboard-menu');
    } else if (target === 'wheel') this.steer(e.pointerId, p);
    else if (target) touch.press(e.pointerId, [target]);
    // On the title screen a touch anywhere starts the game.
    else if (this.attract && e.pointerType !== 'mouse') touch.press(e.pointerId, ['south']);
  }

  private move(e: PointerEvent) {
    if (!this.steering.has(e.pointerId)) return;
    const p = this.app.platform.toGame(e);
    if (p) this.steer(e.pointerId, p);
  }

  private steer(finger: number, p: { x: number; y: number }) {
    const { x, y } = this.layout.wheel;
    const dirs = wheelDirs(p.x - x, p.y - y, this.steering.get(finger) ?? []);
    this.steering.set(finger, dirs);
    this.app.input.touch.press(finger, dirs);
  }

  /** Once per frame. `t`: UI time in ticks. */
  update(t: number) {
    const app = this.app;
    const playing = app.screen === 'play';
    this.box.setVisible(playing);
    if (!playing || app.hidden) { this.steering.clear(); app.input.touch.clear(); return; }

    const held = app.input.touch.held;
    // One thumb or two fingers can press two quarters; opposite ones cancel out, like on the frog.
    const one = (a: Dir, b: Dir) => (held.has(a) === held.has(b) ? [] : [held.has(a) ? a : b]);
    const dir = [...one('up', 'down'), ...one('left', 'right')].join('-');
    this.wheel.setFrame(frameAt('ui-touch-wheel', 'still', 0, 'D', dir || 'none'));
    this.pause.setVisible(!this.attract);
    const frog = app.frogFor(TOUCH_KEY);
    const tex = `frog-p${(frog?.player ?? 0) + 1}`;
    // Nobody plays yet: the buttons light up together with the controller on the title screen (UI-02).
    const pulse = this.attract && frameAt('ui-press-any', 'pulse', calmTicks('ui-press-any', t, app.settings.reduceMotion), 'D') === 1;
    for (const [btn, b] of this.buttons) {
      const down = held.has(btn) || pulse;
      const [anim, frame] = PICTURE[btn];
      const ms = spec(tex).anims.find((a) => a.name === anim)!.ms;
      b.base.setFrame(frameAt('ui-touch-button', 'still', 0, 'D', down ? 'pressed' : 'up'));
      if (b.frog.texture.key !== tex) b.frog.setTexture(tex);
      b.frog.setFrame(frameAt(tex, anim, Math.round((frame * ms * 60) / 1000), 'S'));
    }
    this.fade(!!frog);
  }

  /** See-through while a frog is underneath (like trees), and fainter when only controllers are playing. */
  private fade(inUse: boolean) {
    const cam = (this.scene.scene.get('meadow') as Phaser.Scene).cameras.main;
    const frogs = this.app.world.frogs.filter((f) => f.state !== 'gone').map((f) => ({ x: f.x - cam.scrollX, y: f.y - f.z - 6 - cam.scrollY }));
    const under = (o: { x: number; y: number }, r: number) => frogs.some((f) => Math.hypot(f.x - o.x, f.y - o.y) < r + 6);
    const ease = (list: { alpha: number; setAlpha: (a: number) => unknown }[], covered: boolean) => {
      const target = covered ? 0.35 : inUse || this.attract ? 0.9 : 0.5;
      for (const s of list) s.setAlpha(s.alpha + (target - s.alpha) * 0.2);
    };
    ease([this.wheel], under(this.layout.wheel, this.layout.wheel.r));
    for (const { btn, x, y, r } of this.layout.buttons) { const b = this.buttons.get(btn)!; ease([b.base, b.frog, ...b.props], under({ x, y }, r)); }
  }
}
