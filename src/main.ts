/** Żaba entry point: creates the app and the Phaser game (384×216 or more, crisp pixels, whole-number scaling). */
import Phaser from 'phaser';
import { App } from './app/app.ts';
import { BootScene, PreloadScene } from './render/boot.ts';
import { MeadowScene } from './render/meadow.ts';
import { UIScene } from './render/ui.ts';
import { T } from './sim/tuning.ts';
import { registerServiceWorker } from './app/sw.ts';
import { startPadTest } from './app/padtest.ts';

declare const __APP_VERSION__: string;

const params = new URLSearchParams(location.search);
const app = new App({
  version: __APP_VERSION__,
  dev: import.meta.env.DEV,
  seed: params.has('seed') ? Number(params.get('seed')) : undefined,
});

const game = new Phaser.Game({
  type: Phaser.WEBGL,
  parent: 'game',
  width: T.viewW,
  height: T.viewH,
  pixelArt: true,
  backgroundColor: '#1d4a35',
  scale: { mode: Phaser.Scale.NONE, width: T.viewW, height: T.viewH },
  // We read gamepads and play audio ourselves (TC-04, §9.2).
  input: { gamepad: false, keyboard: false, mouse: true, touch: false },
  audio: { noAudio: true },
  fps: { target: 60, smoothStep: true },
  banner: false,
  disableContextMenu: true,
  callbacks: {
    preBoot: (g) => { g.registry.set('app', app); },
    postBoot: (g) => {
      app.platform.onResize = (w, h) => { app.resizeView(w, h); g.scale.resize(w, h); };
      app.platform.attach(g.canvas);
      app.platform.onVisibility = (hidden) => app.setHidden(hidden);
    },
  },
  scene: [BootScene, PreloadScene, MeadowScene, UIScene],
});

// Test hook for the end-to-end tests (read-only use): /?test
if (params.has('test')) (window as unknown as { __zaba: unknown }).__zaba = { app, game };

if (params.has('padtest')) startPadTest(app);

registerServiceWorker();
