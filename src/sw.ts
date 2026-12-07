/// <reference lib="webworker" />
/**
 * Żaba's service worker (PW-03, PW-04).
 * - install: store every file needed to play (the build injects the list into self.__WB_MANIFEST).
 * - The new version then WAITS (no skipWaiting): it takes over on the next launch, so play is never
 *   interrupted and nobody sees an update prompt.
 * - activate: delete caches of older versions.
 * - fetch: cache first (works fully offline); page navigations get the cached index.html.
 */
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

const MANIFEST = self.__WB_MANIFEST;
const VERSION = MANIFEST.map((e) => `${e.url}@${e.revision ?? ''}`).join('|');
let h = 2166136261;
for (let i = 0; i < VERSION.length; i++) { h ^= VERSION.charCodeAt(i); h = Math.imul(h, 16777619); }
const CACHE = `zaba-${(h >>> 0).toString(36)}`;
const scopeUrl = (u: string) => new URL(u, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Revisioned URLs bypass the HTTP cache so a new version never stores stale files.
    await Promise.all(MANIFEST.map(async (e) => {
      const res = await fetch(scopeUrl(e.url), { cache: 'reload' });
      if (!res.ok) throw new Error(`precache failed: ${e.url} ${res.status}`);
      await cache.put(scopeUrl(e.url), res);
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('zaba-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      const page = await cache.match(scopeUrl('index.html'), { ignoreVary: true });
      if (page) return page;
    }
    const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
    if (hit) return hit;
    return fetch(req);
  })());
});

export {};
