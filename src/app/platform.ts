/**
 * Browser platform glue: whole-number scaling (AR-01, PF-03), picture size (WD-07), mouse pointer (UI-10),
 * Screen Wake Lock (PW-08), fullscreen (UI-09), install prompt (UI-11), visibility (IN-10).
 */
import { T } from '../sim/tuning.ts';
import { isTablet, tabletEnv } from '../input/touch.ts';

export interface View {
  /** Physical pixels per game pixel. */
  scale: number;
  /** Picture size in game pixels: at least 384×216, and enough to cover the window (AR-01, WD-07). */
  viewW: number;
  viewH: number;
  /** Canvas size in CSS pixels. It can reach past the window by less than one game pixel. */
  cssWidth: number;
  cssHeight: number;
}

/**
 * Largest whole scale at which 384×216 fits, in PHYSICAL pixels (below 1× the picture shrinks smoothly).
 * The space left over is filled by showing more meadow, not by a border.
 */
export function computeScale(cssW: number, cssH: number, dpr: number): View {
  // Browsers round the CSS size, so at odd zoom levels the product can miss the real size by a fraction.
  const physW = Math.max(1, Math.round(cssW * dpr)), physH = Math.max(1, Math.round(cssH * dpr));
  const fit = Math.min(physW / T.viewW, physH / T.viewH);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const cover = (phys: number, min: number, maxTiles: number) => Math.max(min, Math.min(maxTiles * T.tile, Math.ceil(phys / scale - 1e-6)));
  const viewW = cover(physW, T.viewW, T.maxMapCols), viewH = cover(physH, T.viewH, T.maxMapRows);
  return { scale, viewW, viewH, cssWidth: (viewW * scale) / dpr, cssHeight: (viewH * scale) / dpr };
}

export class Platform {
  scale = 1;
  /** Show the on-screen controls (IN-16): only on a tablet (iPad, Android), or anywhere with /?touch for trying them out. */
  readonly touchControls = typeof navigator !== 'undefined' && (isTablet(tabletEnv()) || new URLSearchParams(location.search).has('touch'));
  /** Current picture size in game pixels. */
  viewW: number = T.viewW;
  viewH: number = T.viewH;
  private canvas: HTMLCanvasElement | null = null;
  private cursorTimer = 0;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private wantWake = false;
  deferredInstall: (Event & { prompt?: () => Promise<void> }) | null = null;
  installed = false;
  onVisibility: ((hidden: boolean) => void) | null = null;
  /** The picture size changed: resize the meadow and the canvas. */
  onResize: ((viewW: number, viewH: number) => void) | null = null;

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
    // A long press on a tablet opens system popups (copy, translate, look up) in spite of user-select: none.
    // Cancelling the touch stops them, and double-tap zoom; the game itself reads pointer events (IN-16).
    for (const t of ['touchstart', 'selectstart', 'contextmenu']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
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
    if (r.viewW !== this.viewW || r.viewH !== this.viewH) {
      this.viewW = r.viewW;
      this.viewH = r.viewH;
      this.onResize?.(r.viewW, r.viewH);
    }
    this.canvas.style.width = `${r.cssWidth}px`;
    this.canvas.style.height = `${r.cssHeight}px`;
    // Centred only when the largest map can't cover the window; otherwise it starts in the corner, on whole pixels.
    const centre = (win: number, size: number) => `${Math.max(0, Math.floor(((win - size) / 2) * dpr)) / dpr}px`;
    this.canvas.style.marginLeft = centre(window.innerWidth, r.cssWidth);
    this.canvas.style.marginTop = centre(window.innerHeight, r.cssHeight);
    // Forest border at the same pixel scale as the game: seen while loading and around the largest map (AR-01).
    const tile = (16 * Math.max(1, Math.floor(r.scale))) / dpr;
    document.body.style.backgroundSize = `${tile}px ${tile}px`;
  }

  /** Map a mouse event to picture coordinates (0..viewW, 0..viewH), or null if outside. */
  toGame(e: MouseEvent): { x: number; y: number } | null {
    if (!this.canvas) return null;
    const r = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * this.viewW;
    const y = ((e.clientY - r.top) / r.height) * this.viewH;
    if (x < 0 || y < 0 || x >= this.viewW || y >= this.viewH) return null;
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
