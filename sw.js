// Raise this number whenever you change any file, so phones pick up the update.
const VERSION = 5;

const SHELL = `dayplan-shell-${VERSION}`;
const TILES = 'dayplan-tiles';
const MAX_TILES = 1500;
const TILE_MAX_AGE = 14 * 24 * 3600 * 1000;
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'leaflet.js', 'leaflet.css',
  'archivo.woff2', 'archivo-ext.woff2', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys())
      if (k.startsWith('dayplan-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tile.openstreetmap.org') return e.respondWith(tile(req, e));
  if (url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req.mode === 'navigate' ? './' : req, { ignoreSearch: true });
    return hit || fetch(req);
  })());
});

// Map tiles you have looked at stay available offline.
async function tile(req, e) {
  const cache = await caches.open(TILES);
  const hit = await cache.match(req.url);
  if (hit && Date.now() - Number(hit.headers.get('x-saved')) < TILE_MAX_AGE) return hit;
  try {
    const res = await fetch(req);
    if (res.ok) {
      const body = await res.clone().blob();
      const copy = new Response(body, { headers: { 'content-type': 'image/png', 'x-saved': String(Date.now()) } });
      e.waitUntil(cache.put(req.url, copy).then(() => trim(cache)).catch(() => {}));
    }
    return res.ok || !hit ? res : hit;
  } catch (err) {
    return hit || Response.error();
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k);
}
