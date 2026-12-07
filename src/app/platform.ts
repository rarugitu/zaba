/**
 * Browser platform glue: whole-number scaling (AR-01, PF-03), letterbox, mouse pointer (UI-10),
 * Screen Wake Lock (PW-08), fullscreen (UI-09), install prompt (UI-11), visibility (IN-10).
 */
import { T } from '../sim/tuning.ts';

/** Largest whole scale that fits, in PHYSICAL pixels; below 1× the picture shrinks smoothly. */
export function computeScale(cssW: number, cssH: number, dpr: number): { scale: number; cssWidth: number; cssHeight: number } {
  const physW = cssW * dpr, physH = cssH * dpr;
  const fit = Math.min(physW / T.viewW, physH / T.viewH);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  return { scale, cssWidth: (T.viewW * scale) / dpr, cssHeight: (T.viewH * scale) / dpr };
}

export class Platform {
  scale = 1;
  private canvas: HTMLCanvasElement | null = null;
  private cursorTimer = 0;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private wantWake = false;
  deferredInstall: (Event & { prompt?: () => Promise<void> }) | null = null;
  installed = false;
  onVisibility: ((hidden: boolean) => void) | null = null;
  onResize: (() => void) | null = null;

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.style.imageRendering = 'pixelated';
    const fit = () => this.fit();
    window.addEventListener('resize', fit);
    // Moving the window to another screen changes devicePixelRatio (PF-03).
    const watchDpr = () => {
      const mq = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      mq.addEventListener('change', () => { fit(); watchDpr(); }, { once: true });
    };
    watchDpr();
    fit();
    // Hide the mouse pointer after 2 s without movement (UI-10).
    window.addEventListener('mousemove', () => {
      document.body.classList.remove('no-cursor');
      clearTimeout(this.cursorTimer);
      this.cursorTimer = window.setTimeout(() => document.body.classList.add('no-cursor'), 2000);
    });
    document.body.classList.add('no-cursor');
    document.addEventListener('visibilitychange', () => {
      this.onVisibility?.(document.hidden);
      if (!document.hidden && this.wantWake) void this.acquireWake();
    });
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.deferredInstall = e; });
    window.addEventListener('appinstalled', () => { this.installed = true; this.deferredInstall = null; });
    this.installed = matchMedia('(display-mode: standalone)').matches;
  }

  fit() {
    if (!this.canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const r = computeScale(window.innerWidth, window.innerHeight, dpr);
    this.scale = r.scale;
    this.canvas.style.width = `${r.cssWidth}px`;
    this.canvas.style.height = `${r.cssHeight}px`;
    // Forest border at the same pixel scale as the game (letterbox, AR-01).
    const tile = (16 * Math.max(1, Math.floor(r.scale))) / dpr;
    document.body.style.backgroundSize = `${tile}px ${tile}px`;
    this.onResize?.();
  }

  /** Map a mouse event to game coordinates (0..384, 0..216), or null if outside. */
  toGame(e: MouseEvent): { x: number; y: number } | null {
    if (!this.canvas) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * T.viewW;
    const y = ((e.clientY - r.top) / r.height) * T.viewH;
    if (x < 0 || y < 0 || x >= T.viewW || y >= T.viewH) return null;
    return { x, y };
  }

  /** Keep the screen on while frogs are playing (PW-08). */
  setKeepAwake(on: boolean) {
    if (on === this.wantWake) return;
    this.wantWake = on;
    if (on) void this.acquireWake();
    else { void this.wakeLock?.release().catch(() => {}); this.wakeLock = null; }
  }

  private async acquireWake() {
    if (this.wakeLock || document.hidden) return;
    try {
      const wl = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void>; addEventListener: (t: string, f: () => void) => void }> } }).wakeLock?.request('screen');
      if (!wl) return;
      this.wakeLock = wl;
      wl.addEventListener('release', () => { this.wakeLock = null; });
      if (!this.wantWake) { void wl.release(); this.wakeLock = null; }
    } catch { /* not allowed now; retried on the next visibility change */ }
  }

  get fullscreen(): boolean { return !!document.fullscreenElement; }

  /** Needs a user gesture; in Chrome/Edge a controller press counts (UI-09). */
  async setFullscreen(on: boolean): Promise<boolean> {
    try {
      if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (!on && document.fullscreenElement) await document.exitFullscreen();
      return true;
    } catch { return false; }
  }

  get canInstall(): boolean { return !!this.deferredInstall?.prompt; }

  async install(): Promise<void> {
    const e = this.deferredInstall;
    if (!e?.prompt) return;
    await e.prompt();
    this.deferredInstall = null;
  }
}
