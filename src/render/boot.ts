/**
 * Boot: load the few assets the loading screen needs.
 * Preload: a frog hops along a progress bar (UI-01) while every sheet loads and the sounds are generated (SG-04).
 */
import Phaser from 'phaser';
import { GAME_ASSETS, frameAt, setSheetJson, type SheetJson } from './sheets.ts';
import { registerFont } from './text.ts';
import type { App } from '../app/app.ts';

const BASE = 'assets/gen/';

function loadSheet(scene: Phaser.Scene, id: string, w: number, h: number) {
  scene.load.spritesheet(id, `${BASE}${id}.png`, { frameWidth: w, frameHeight: h });
  scene.load.json(`${id}.json`, `${BASE}${id}.json`);
}

export class BootScene extends Phaser.Scene {
  constructor() { super('boot'); }

  preload() {
    loadSheet(this, 'frog-p1', 24, 24);
    loadSheet(this, 'letterbox', 16, 16);
    this.load.image('font', `${BASE}font.png`);
    this.load.json('font.json', `${BASE}font.json`);
  }

  create() {
    registerFont(this);
    this.scene.start('preload');
  }
}

export class PreloadScene extends Phaser.Scene {
  private frog!: Phaser.GameObjects.Sprite;
  private bar!: Phaser.GameObjects.Graphics;
  private loadP = 0;
  private audioP = 0;
  private t = 0;

  constructor() { super('preload'); }

  get app(): App { return this.registry.get('app') as App; }

  preload() {
    this.cameras.main.setBackgroundColor('#1f2433');
    this.bar = this.add.graphics();
    this.frog = this.add.sprite(0, 0, 'frog-p1', frameAt('frog-p1', 'hop', 0, 'S')).setOrigin(0.5, 18 / 24);
    for (const a of GAME_ASSETS) if (a.id !== 'frog-p1' && a.id !== 'letterbox') loadSheet(this, a.id, a.w, a.h);
    this.load.json('ui-controller-layout', `${BASE}ui-controller-layout.json`);
    this.load.on('progress', (p: number) => { this.loadP = p; });
    // Generate the sounds in parallel with loading (SG-04).
    void this.app.audio.init((p) => { this.audioP = p; }).catch((e) => { console.warn('audio init failed', e); this.audioP = 1; });
  }

  create() {
    for (const a of GAME_ASSETS) {
      const json = this.cache.json.get(`${a.id}.json`) as SheetJson | undefined;
      if (json) setSheetJson(a.id, json);
    }
    const json = this.cache.json.get('frog-p1.json') as SheetJson | undefined;
    if (json) setSheetJson('frog-p1', json);
  }

  update(_time: number, delta: number) {
    this.t += delta;
    const p = Math.min(1, (this.loadP + this.audioP) / 2);
    // 192 px wide, in the middle of the picture.
    const x0 = Math.round(this.scale.width / 2) - 96, x1 = x0 + 192, y0 = Math.round(this.scale.height / 2) + 12;
    this.bar.clear();
    this.bar.fillStyle(0x3b4257).fillRect(x0, y0, x1 - x0, 4);
    this.bar.fillStyle(0x74b84a).fillRect(x0, y0, (x1 - x0) * p, 4);
    const ticks = Math.floor(this.t / (1000 / 60));
    this.frog.setPosition(Math.round(x0 + (x1 - x0) * p), y0 - 2);
    this.frog.setFrame(frameAt('frog-p1', 'hop', ticks % 12, 'S'));
    if (this.loadP >= 1 && this.audioP >= 1 && this.scene.isActive()) {
      this.scene.start('meadow');
      this.scene.launch('ui');
    }
  }
}
