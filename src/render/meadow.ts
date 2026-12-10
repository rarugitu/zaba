/**
 * Draws the meadow from the simulation state (§6, §7): ground tiles, props, frogs, critters, stork and effects.
 * Depth (2.5D): objects are sorted by their ground position (MV-05); things in the air sit above their shadow (AR-07).
 */
import Phaser from 'phaser';
import type { App } from '../app/app.ts';
import { T, calmTicks } from '../sim/tuning.ts';
import type { MeadowMap, Prop } from '../sim/map.ts';
import type { Frog } from '../sim/types.ts';
import { hashSeed } from '../sim/rng.ts';
import { frameAt, pointAt, spec } from './sheets.ts';

const D_GROUND = -100000;
const D_GROUND_DECOR = -90000;
const D_SHADOW = -80000;
const D_CANOPY = 100000;
const D_FX_TOP = 150000;

interface FxSprite { s: Phaser.GameObjects.Sprite; id: string; variant: string | null; t: number; life: number; vx: number; vy: number; anim: string }

export class MeadowScene extends Phaser.Scene {
  private frogSprites = new Map<number, { body: Phaser.GameObjects.Sprite; shadow: Phaser.GameObjects.Sprite; ring: Phaser.GameObjects.Sprite; arrow: Phaser.GameObjects.Sprite; blinkAt: number; blinkT: number }>();
  /** The map the static sprites were built for; the world replaces its map when the window changes (WD-07). */
  private builtMap: MeadowMap | null = null;
  private ground: Phaser.GameObjects.Sprite[] = [];
  private propSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private waterTiles: { s: Phaser.GameObjects.Sprite; id: string; variant: string | null }[] = [];
  private bugSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private butterflySprites = new Map<number, { s: Phaser.GameObjects.Sprite; sh: Phaser.GameObjects.Sprite }>();
  private dragonflySprites = new Map<number, { s: Phaser.GameObjects.Sprite; sh: Phaser.GameObjects.Sprite }>();
  private snail!: Phaser.GameObjects.Sprite;
  private hedgehog!: Phaser.GameObjects.Sprite;
  private fish!: Phaser.GameObjects.Sprite;
  private stork!: Phaser.GameObjects.Sprite;
  private storkFly!: Phaser.GameObjects.Sprite;
  private storkShadow!: Phaser.GameObjects.Sprite;
  private storkSweep!: Phaser.GameObjects.Sprite;
  private jar!: Phaser.GameObjects.Sprite;
  private jarBugs: Phaser.GameObjects.Sprite[] = [];
  private tongue!: Phaser.GameObjects.Graphics;
  private tongueTips = new Map<number, Phaser.GameObjects.Sprite>();
  private fx: FxSprite[] = [];
  private ladybugs: { s: Phaser.GameObjects.Sprite; x: number; y: number; phase: number }[] = [];
  private tickCounter = 0;

  /** Animation time for a looping animation, slowed per ANIM in src/sim/tuning.ts. */
  private calm(id: string, ticks: number): number {
    return calmTicks(id, ticks, this.app.settings.reduceMotion);
  }

  constructor() { super('meadow'); }

  get app(): App { return this.registry.get('app') as App; }

  create() {
    this.cameras.main.setBackgroundColor('#1d4a35');
    this.buildMap();
    this.tongue = this.add.graphics().setDepth(0);
    this.snail = this.add.sprite(0, 0, 'snail').setVisible(false);
    this.hedgehog = this.add.sprite(0, 0, 'hedgehog').setVisible(false);
    this.fish = this.add.sprite(0, 0, 'fish').setVisible(false);
    this.stork = this.add.sprite(0, 0, 'stork').setVisible(false).setOrigin(24 / 48, 46 / 48);
    this.storkFly = this.add.sprite(0, 0, 'stork-fly').setVisible(false).setOrigin(32 / 64, 39 / 40);
    this.storkShadow = this.add.sprite(0, 0, 'shadow-stork').setVisible(false).setDepth(D_SHADOW);
    this.storkSweep = this.add.sprite(0, 0, 'shadow-stork-flying').setVisible(false).setDepth(D_FX_TOP - 1);
    this.jar = this.add.sprite(0, 0, 'fx-jar').setVisible(false).setOrigin(8 / 16, 19 / 20);
    this.events.on(Phaser.Scenes.Events.WAKE, () => this.app.platform.fit());
  }

  // ------------------------------------------------------------------ static ground

  /** (Re)build everything that only depends on the map. */
  private buildMap() {
    const map = this.app.world.map;
    if (map === this.builtMap) return;
    this.builtMap = map;
    for (const s of this.ground) s.destroy();
    for (const s of this.propSprites.values()) s.destroy();
    for (const l of this.ladybugs) l.s.destroy();
    this.ground = [];
    this.waterTiles = [];
    this.propSprites.clear();
    this.ladybugs = [];
    this.buildGround();
    this.buildProps();
    // Ladybugs on a few flowers (CR-07): purely decorative.
    const flowers = map.props.filter((p) => p.kind === 'flower');
    for (let i = 0; i < Math.min(3, flowers.length); i++) {
      const f = flowers[(i * 5 + 2) % flowers.length];
      this.ladybugs.push({ s: this.add.sprite(f.x, f.y - 3, 'ladybug').setDepth(f.y + 0.5), x: f.x, y: f.y - 3, phase: i * 2.1 });
    }
  }

  /**
   * The map covers the picture in whole tiles, so up to 15 px don't fit. They are cut off at the top (tree canopy;
   * 8 px at 384×216, WD-01) and evenly at the sides (forest edge), never at the bottom, where frogs can hide.
   */
  private placeCamera() {
    const { width, height } = this.app.world.map;
    this.cameras.main.setScroll(Math.floor((width - this.scale.width) / 2), height - this.scale.height);
  }

  private buildGround() {
    const map = this.app.world.map;
    const layout = map.layout;
    const cell = (c: number, r: number) => (c < 0 || r < 0 || c >= map.cols || r >= map.rows ? '' : layout[r][c]);
    const isWater = (c: number, r: number) => { const ch = cell(c, r); return ch !== '' && '~o|S'.includes(ch); };
    const isCanopy = (c: number, r: number) => r < 0 || cell(c, r) === '^';
    // 1. Ground on the normal grid: forest floor under the forest edge, grass (with some clover) elsewhere.
    for (let ty = 0; ty < map.rows; ty++) for (let tx = 0; tx < map.cols; tx++) {
      const x = tx * T.tile, y = ty * T.tile;
      const h = hashSeed('ground', tx, ty);
      if ('TB^'.includes(cell(tx, ty))) this.groundSprite(x, y, 'tile-forest-floor', frameAt('tile-forest-floor', 'still', 0, 'D', String(h % 4)), D_GROUND);
      else if (h % 8 === 0) this.groundSprite(x, y, 'tile-clover', frameAt('tile-clover', 'still', 0, 'D', String((h >>> 4) % 4)), D_GROUND);
      else this.groundSprite(x, y, 'tile-grass', frameAt('tile-grass', 'still', 0, 'D', String((h >>> 3) % 6)), D_GROUND);
    }
    // 2. Pond and canopy band on the dual grid, shifted by half a tile (corner-based Wang set).
    for (let j = 0; j <= map.rows; j++) for (let i = 0; i <= map.cols; i++) {
      const x = i * T.tile - 8, y = j * T.tile - 8;
      const m = (isWater(i - 1, j - 1) ? 1 : 0) | (isWater(i, j - 1) ? 2 : 0) | (isWater(i - 1, j) ? 4 : 0) | (isWater(i, j) ? 8 : 0);
      if (m === 15) this.waterTile(x, y, 'tile-water', null);
      else if (m > 0) this.waterTile(x, y, 'tile-shore', String(m));
      const c = (isCanopy(i - 1, j - 1) ? 1 : 0) | (isCanopy(i, j - 1) ? 2 : 0) | (isCanopy(i - 1, j) ? 4 : 0) | (isCanopy(i, j) ? 8 : 0);
      if (c > 0) this.groundSprite(x, y, 'tile-canopy', frameAt('tile-canopy', 'still', 0, 'D', String(c)), D_CANOPY + 1);
    }
  }

  private groundSprite(x: number, y: number, id: string, frame: number, depth: number) {
    const s = this.add.sprite(x, y, id, frame).setOrigin(0).setDepth(depth);
    this.ground.push(s);
    return s;
  }

  private waterTile(x: number, y: number, id: string, variant: string | null) {
    const s = this.groundSprite(x, y, id, frameAt(id, 'ripple', 0, 'D', variant), D_GROUND + 1);
    this.waterTiles.push({ s, id, variant });
  }

  // ------------------------------------------------------------------ props

  private propTexture(p: Prop): string {
    switch (p.kind) {
      case 'trunk': return 'tree-trunk';
      case 'canopy': return 'tree-canopy';
      case 'bush': return 'prop-bush';
      case 'tall-grass': return 'prop-tall-grass';
      case 'flower': return 'prop-flower';
      case 'dandelion': return 'prop-dandelion';
      case 'mushroom': return 'prop-mushroom';
      case 'lily-pad': return 'prop-lily-pad';
      case 'reeds': return 'prop-reeds';
      case 'rock-s': return 'prop-rock-s';
      case 'rock-l': return 'prop-rock-l';
      case 'log': return 'prop-log';
      case 'stump': return 'prop-stump';
    }
  }

  private buildProps() {
    for (const p of this.app.world.map.props) {
      const id = this.propTexture(p);
      const sp = spec(id);
      const s = this.add.sprite(p.x, p.y, id, 0).setOrigin(sp.anchor[0] / sp.w, sp.anchor[1] / sp.h);
      if (p.kind === 'canopy') s.setDepth(D_CANOPY);
      else if (p.kind === 'lily-pad') s.setDepth(D_GROUND_DECOR);
      else s.setDepth(p.y);
      // Deterministic variety: mirror some props.
      if (['bush', 'tall-grass', 'reeds', 'rock-s', 'stump', 'canopy'].includes(p.kind) && hashSeed('flip', p.id) % 2) s.setFlipX(true);
      this.propSprites.set(p.id, s);
    }
  }

  private drawProps() {
    const w = this.app.world;
    const motion = !this.app.settings.reduceMotion;
    for (const p of w.map.props) {
      const s = this.propSprites.get(p.id)!;
      const st = w.propState.get(p.id)!;
      const id = this.propTexture(p);
      let anim = st.anim;
      let t = st.animT;
      // Offset idle sway so neighbouring tufts don't move in lockstep; slow it down (ANIM).
      if (anim === 'sway') t = this.calm(id, t + (hashSeed('sway', p.id) % 300));
      if (!motion && anim === 'sway') t = 0;
      if (!spec(id).anims.some((a) => a.name === anim)) anim = spec(id).anims[0].name;
      s.setFrame(frameAt(id, anim, t, 'D', p.variant));
      // Trees and bushes turn see-through while a frog is behind them, so nobody loses their frog at the edges.
      if (p.kind === 'canopy' || p.kind === 'bush') {
        const covered = w.frogs.some((f) => f.state !== 'gone' && this.covers(s, f.x, f.y - f.z, p.kind === 'bush' ? f.y < p.y : true));
        const target = covered ? (p.kind === 'canopy' ? 0.35 : 0.55) : 1;
        s.setAlpha(s.alpha + (target - s.alpha) * 0.2);
      }
    }
    // Water ripples (slowed down, ANIM).
    const t = this.calm('tile-water', this.tickCounter);
    for (const wt of this.waterTiles) wt.s.setFrame(frameAt(wt.id, 'ripple', motion ? t : 0, 'D', wt.variant));
  }

  /** Does this sprite's picture overlap a frog standing at (x, y)? */
  private covers(s: Phaser.GameObjects.Sprite, x: number, y: number, inFront: boolean): boolean {
    if (!inFront) return false;
    const left = s.x - s.displayOriginX, top = s.y - s.displayOriginY;
    return x + 6 > left && x - 6 < left + s.width && y > top + 2 && y - 14 < top + s.height - 2;
  }

  // ------------------------------------------------------------------ frogs

  private frogSprite(f: Frog) {
    let s = this.frogSprites.get(f.id);
    if (!s) {
      s = {
        body: this.add.sprite(0, 0, `frog-p${f.player + 1}`).setOrigin(12 / 24, 18 / 24),
        shadow: this.add.sprite(0, 0, 'shadow-frog').setDepth(D_SHADOW),
        ring: this.add.sprite(0, 0, 'fx-me-ring').setDepth(D_SHADOW + 1),
        arrow: this.add.sprite(0, 0, 'fx-me-arrow').setDepth(D_FX_TOP),
        blinkAt: 120 + (hashSeed('blink', f.id) % 180), blinkT: -1,
      };
      this.frogSprites.set(f.id, s);
    }
    return s;
  }

  private frogAnim(f: Frog, s: { blinkAt: number; blinkT: number }): [string, number] {
    // Croak plays as an overlay on resting frogs (AC-06).
    if (f.croakT >= 0 && (f.state === 'idle' || f.state === 'crouch')) return ['croak', f.croakT];
    if (f.state === 'idle' && f.medium === 'water') return ['swim', f.animT];
    if (f.state === 'idle') {
      // Random blinks (B.1).
      if (s.blinkT >= 0) { s.blinkT++; if (s.blinkT > 8) { s.blinkT = -1; s.blinkAt = this.tickCounter + 120 + Math.floor(Math.random() * 180); } else return ['blink', s.blinkT]; }
      else if (this.tickCounter >= s.blinkAt && f.facing !== 'U') { s.blinkT = 0; return ['blink', 0]; }
    }
    if (f.state === 'sleep' && f.medium === 'water') return ['swim', Math.floor(f.animT / 3)];
    return [f.anim, f.animT];
  }

  private drawFrogs() {
    const w = this.app.world;
    const seen = new Set<number>();
    this.tongue.clear();
    for (const f of w.frogs) {
      if (f.state === 'gone') continue;
      seen.add(f.id);
      const s = this.frogSprite(f);
      const tex = `frog-p${f.player + 1}`;
      if (s.body.texture.key !== tex) s.body.setTexture(tex);
      const [anim, t] = this.frogAnim(f, s);
      const facing = f.facing;
      s.body.setFrame(frameAt(tex, anim, t, facing));
      s.body.setFlipX(facing === 'S' && f.flip && spec(tex).anims.find((a) => a.name === anim)?.facings.includes('S') === true);
      let x = f.x, y = f.y - f.z;
      // Carried: the frog's head point hangs from the stork's beak (B.1/B.2).
      if (f.state === 'carried') {
        const st = w.stork.s;
        const sAnim = this.storkAnim();
        const beak = pointAt('stork', sAnim, st.t, 'S', 'beak', st.flip);
        const head = pointAt(tex, 'carried', f.animT, 'D', 'head', false);
        if (beak && head) {
          x = st.x - 24 + beak[0] - head[0] + 12;
          y = st.y - st.z - 46 + beak[1] - head[1] + 18;
        }
      }
      s.body.setPosition(Math.round(x), Math.round(y));
      s.body.setDepth(f.state === 'carried' ? w.stork.s.y + 1 : f.y + 0.5);
      // The water line hides swimmers' lower half in the sprite itself; shadows only on land and pads.
      const inWater = f.medium === 'water' && f.z < 1;
      const shadowVariant = f.z <= 4 ? 'l' : f.z <= 12 ? 'm' : 's';
      s.shadow.setVisible(!inWater && f.state !== 'carried');
      s.shadow.setFrame(frameAt('shadow-frog', 'still', 0, 'D', shadowVariant)).setPosition(Math.round(f.x), Math.round(f.y));
      // "That's me" ring and arrow (MP-04).
      const me = f.meT > 0;
      const pv = `p${f.player + 1}`;
      s.ring.setVisible(me && !inWater).setPosition(Math.round(f.x), Math.round(f.y)).setFrame(frameAt('fx-me-ring', 'pulse', this.calm('fx-me-ring', this.tickCounter), 'D', pv));
      s.arrow.setVisible(me).setPosition(Math.round(f.x), Math.round(f.y - f.z - 22 + (this.tickCounter % 60 < 30 ? 0 : -1))).setFrame(frameAt('fx-me-arrow', 'bob', this.calm('fx-me-arrow', this.tickCounter), 'D', pv));
      this.drawTongue(f, tex, anim, t, x, y);
    }
    for (const [id, s] of this.frogSprites) if (!seen.has(id)) {
      s.body.destroy(); s.shadow.destroy(); s.ring.destroy(); s.arrow.destroy();
      this.frogSprites.delete(id);
      this.tongueTips.get(id)?.destroy(); this.tongueTips.delete(id);
    }
  }

  /** The tongue: a 2 px pink line from the mouth plus a tip sprite (B.1). */
  private drawTongue(f: Frog, tex: string, anim: string, t: number, x: number, y: number) {
    let tip = this.tongueTips.get(f.id);
    if (!f.tongue || f.state !== 'tongue') { tip?.setVisible(false); return; }
    const mouth = pointAt(tex, anim, t, f.facing, 'mouth', f.flip && f.facing === 'S') ?? [12, 12];
    const mx = x - 12 + mouth[0], my = y - 18 + mouth[1];
    const half = T.tongueTicks / 2;
    const p = f.tongue.t <= half ? f.tongue.t / half : (T.tongueTicks - f.tongue.t) / half;
    const tx = f.tongue.tx, ty = f.tongue.ty - 10; // bugs fly about 10 px up
    const ex = Math.round(mx + (tx - mx) * p), ey = Math.round(my + (ty - my) * p);
    this.tongue.setDepth(f.y + 0.6);
    this.tongue.lineStyle(2, 0xf29bb7, 1).lineBetween(mx, my, ex, ey);
    if (!tip) { tip = this.add.sprite(0, 0, 'tongue-tip'); this.tongueTips.set(f.id, tip); }
    tip.setVisible(true).setPosition(ex, ey).setDepth(f.y + 0.7);
    // A caught bug rides back on the tip.
    if (f.tongue.caught) tip.setFrame(0);
  }

  // ------------------------------------------------------------------ critters

  private drawCritters() {
    const w = this.app.world;
    const tick = this.tickCounter;
    // Bugs.
    const seen = new Set<number>();
    for (const b of w.bugs) {
      seen.add(b.id);
      let s = this.bugSprites.get(b.id);
      const id = b.kind === 'fly' ? 'bug-fly' : 'bug-gnat';
      if (!s) { s = this.add.sprite(0, 0, id); this.bugSprites.set(b.id, s); }
      s.setFrame(frameAt(id, 'fly', this.calm(id, tick + b.id * 7), 'D')).setPosition(Math.round(b.x), Math.round(b.y - b.z)).setDepth(b.y + 20);
    }
    for (const [id, s] of this.bugSprites) if (!seen.has(id)) { s.destroy(); this.bugSprites.delete(id); }
    for (const l of this.ladybugs) {
      const a = tick * 0.004 + l.phase;
      l.s.setPosition(Math.round(l.x + Math.sin(a) * 3), Math.round(l.y + Math.cos(a * 0.7) * 2)).setFrame(frameAt('ladybug', 'crawl', this.calm('ladybug', tick), 'D'));
    }

    // Butterflies.
    for (const b of w.butterflies) {
      let o = this.butterflySprites.get(b.id);
      if (!o) { o = { s: this.add.sprite(0, 0, 'butterfly').setOrigin(4 / 8, 7 / 8), sh: this.add.sprite(0, 0, 'shadow-small').setDepth(D_SHADOW) }; this.butterflySprites.set(b.id, o); }
      const anim = b.state === 'rest' || b.state === 'on-frog' ? 'rest' : 'flap';
      o.s.setFrame(frameAt('butterfly', anim, this.calm('butterfly', tick + b.id * 17), 'D', b.variant)).setPosition(Math.round(b.x), Math.round(b.y - b.z)).setDepth(b.state === 'on-frog' ? b.y + 1 : b.y + 15);
      o.sh.setPosition(Math.round(b.x), Math.round(b.y)).setVisible(b.state !== 'on-frog');
    }
    // Dragonflies.
    for (const d of w.dragonflies) {
      let o = this.dragonflySprites.get(d.id);
      if (!o) { o = { s: this.add.sprite(0, 0, 'dragonfly').setOrigin(6 / 12, 7 / 8), sh: this.add.sprite(0, 0, 'shadow-small').setDepth(D_SHADOW) }; this.dragonflySprites.set(d.id, o); }
      o.s.setFrame(frameAt('dragonfly', d.hoverT > 0 ? 'hover' : 'fly', this.calm('dragonfly', tick), 'S')).setFlipX(d.flip).setPosition(Math.round(d.x), Math.round(d.y - d.z)).setDepth(d.y + 15);
      o.sh.setPosition(Math.round(d.x), Math.round(d.y));
    }
    // Snail.
    const sn = w.snail;
    this.snail.setVisible(true).setOrigin(6 / 12, 9 / 10).setPosition(Math.round(sn.x), Math.round(sn.y)).setDepth(sn.y)
      .setFrame(frameAt('snail', sn.state, sn.t, 'S')).setFlipX(sn.dir < 0);
    // Hedgehog.
    const h = w.hedgehog;
    this.hedgehog.setVisible(h.active).setOrigin(8 / 16, 11 / 12);
    if (h.active) this.hedgehog.setPosition(Math.round(h.x), Math.round(h.y)).setDepth(h.y).setFrame(frameAt('hedgehog', h.state, h.t, 'S')).setFlipX(h.dir < 0);
    // Fish.
    const fish = w.fish;
    this.fish.setVisible(!!fish).setOrigin(6 / 12, 7 / 8);
    if (fish) {
      const z = Math.sin((Math.PI * fish.t) / 24) * 12;
      this.fish.setPosition(Math.round(fish.x + (fish.flip ? -1 : 1) * (fish.t - 12) * 0.6), Math.round(fish.y - z)).setDepth(fish.y + 1)
        .setFrame(frameAt('fish', 'jump', fish.t, 'S')).setFlipX(fish.flip);
    }
  }

  // ------------------------------------------------------------------ stork

  private storkAnim(): string {
    switch (this.app.world.stork.s.state) {
      case 'land': return 'land';
      case 'look': return 'look';
      case 'pick': return 'pick';
      case 'carry': case 'drop': return 'carry-walk';
      case 'one-leg': return 'one-leg';
      case 'startled': return 'startled';
      case 'takeoff': return 'takeoff';
      default: return 'walk';
    }
  }

  private drawStork() {
    const st = this.app.world.stork.s;
    const map = this.app.world.map;
    const flying = st.state === 'fly-in' || st.state === 'fly-out';
    const onGround = !flying && st.state !== 'away' && st.state !== 'warning';
    // Warning: the big shadow sweeps across the meadow (SK-02).
    if (st.state === 'warning') {
      const p = st.t / T.storkWarningTicks;
      // The shadow is drawn wings left-right, so it sweeps from the top of the screen to the bottom.
      this.storkSweep.setVisible(true).setPosition(Math.round(map.width * 0.6 - p * 60), Math.round(-20 + p * (map.height + 46)));
    } else this.storkSweep.setVisible(false);
    this.storkFly.setVisible(flying);
    this.stork.setVisible(onGround);
    this.storkShadow.setVisible(flying || onGround);
    if (flying) {
      this.storkFly.setPosition(Math.round(st.x), Math.round(st.y - st.z)).setFlipX(st.flip).setDepth(st.y + 30)
        .setFrame(frameAt('stork-fly', 'fly', this.tickCounter, 'S'));
    }
    if (onGround) {
      const anim = this.storkAnim();
      const t = st.state === 'drop' ? 0 : st.t;
      this.stork.setPosition(Math.round(st.x), Math.round(st.y - st.z)).setFlipX(st.flip).setDepth(st.y)
        .setFrame(frameAt('stork', anim, t, 'S'));
    }
    if (flying || onGround) {
      const v = st.z <= 4 ? 'l' : st.z <= 20 ? 'm' : 's';
      this.storkShadow.setPosition(Math.round(st.x), Math.round(st.y)).setFrame(frameAt('shadow-stork', 'still', 0, 'D', v));
    }
  }

  // ------------------------------------------------------------------ Fly Feast (MG-02)

  private drawFeast() {
    const feast = this.app.world.feast;
    this.jar.setVisible(feast.active);
    if (!feast.active) { for (const s of this.jarBugs) s.setVisible(false); return; }
    const [jx, jy] = feast.jar;
    // Count-in: the jar bounces three times (no numbers).
    const bounce = feast.phase === 'count-in' ? Math.round(Math.abs(Math.sin((feast.t / 60) * Math.PI)) * 6) : 0;
    this.jar.setPosition(jx, jy - bounce).setDepth(jy).setFrame(frameAt('fx-jar', 'fill', 0, 'D') + feast.level);
    this.jar.setAlpha(feast.phase === 'end' ? 0.75 + 0.25 * Math.sin(feast.t * 0.3) : 1);
    while (this.jarBugs.length < feast.flying.length) this.jarBugs.push(this.add.sprite(0, 0, 'bug-fly').setDepth(D_FX_TOP));
    this.jarBugs.forEach((s, i) => {
      const b = feast.flying[i];
      if (!b) { s.setVisible(false); return; }
      const p = b.t / 30;
      s.setVisible(true).setPosition(Math.round(b.x + (jx - b.x) * p), Math.round(b.y - 10 + (jy - 12 - (b.y - 10)) * p - Math.sin(p * Math.PI) * 12));
    });
  }

  // ------------------------------------------------------------------ effects

  private spawnFx() {
    const app = this.app;
    const reduce = app.settings.reduceMotion;
    for (const r of app.fx.splice(0)) {
      if (reduce && ['fx-sparkle', 'fx-pollen', 'fx-seed', 'fx-bubble'].includes(r.id) && Math.random() < 0.65) continue;
      let id = r.id;
      if (!this.textures.exists(id)) continue;
      const sp = spec(id);
      const variant = sp.variants ? (r.variant && sp.variants.includes(r.variant) ? r.variant : sp.variants[0]) : null;
      const anim = sp.anims[0].name;
      const s = this.add.sprite(Math.round(r.x), Math.round(r.y - (r.z ?? 0)), id, frameAt(id, anim, 0, 'D', variant)).setOrigin(sp.anchor[0] / sp.w, sp.anchor[1] / sp.h);
      let life = Math.max(1, (sp.anims[0].frames * sp.anims[0].ms * 60) / 1000);
      let vx = 0, vy = 0;
      switch (id) {
        case 'fx-note': life = 60; vy = -0.35; vx = (Math.random() - 0.5) * 0.3; break;
        case 'fx-heart': life = 60; vy = -0.3; break;
        case 'fx-zzz': life = 90; vy = -0.2; vx = 0.1; break;
        case 'fx-seed': life = 150; vy = -0.15; vx = 0.25 + Math.random() * 0.3; break;
        case 'fx-pollen': life = 70; vy = -0.2; vx = (Math.random() - 0.5) * 0.4; break;
        case 'fx-bubble': vy = -0.15; break;
        default: break;
      }
      const top = ['fx-note', 'fx-heart', 'fx-zzz', 'fx-seed', 'fx-sparkle', 'fx-pollen'].includes(id);
      const ground = ['fx-ripple', 'fx-dust'].includes(id);
      s.setDepth(top ? D_FX_TOP : ground ? D_SHADOW + 2 : r.y + 1);
      if (variant === 'trail') { id = 'fx-sparkle'; s.setAlpha(0.7); }
      this.fx.push({ s, id, variant, t: 0, life, vx, vy, anim });
    }
    for (const f of this.fx) {
      f.t++;
      f.s.x += f.vx; f.s.y += f.vy;
      f.s.setFrame(frameAt(f.id, f.anim, f.t, 'D', f.variant));
      if (f.life > 40 && f.t > f.life - 20) f.s.setAlpha(Math.max(0, (f.life - f.t) / 20));
    }
    this.fx = this.fx.filter((f) => { if (f.t >= f.life) { f.s.destroy(); return false; } return true; });
  }

  // ------------------------------------------------------------------ loop

  update(time: number, delta: number) {
    const app = this.app;
    const steps = app.frame(time, delta);
    this.tickCounter += steps;
    this.buildMap();
    this.placeCamera();
    this.drawProps();
    this.drawFrogs();
    this.drawCritters();
    this.drawStork();
    this.drawFeast();
    for (let i = 0; i < steps; i++) this.spawnFx();
    // Input edges are cleared at the end of the UI scene's update (it runs after this scene).
  }
}
