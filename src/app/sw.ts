/**
 * Offline support (PW-03, PW-04). The service worker precaches everything on the first visit.
 * A new version downloads in the background and waits; it takes over on the next launch.
 * We never prompt (kids never see an update prompt) and never reload mid-play.
 */
export function registerServiceWorker() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((e) => console.warn('service worker registration failed', e));
}
