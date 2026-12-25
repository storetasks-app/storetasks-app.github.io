// Service worker: the app opens offline; photos and voice notes are kept on the phone.
const VERSION = 'v26'; // keep equal to APP_VERSION in js/config.js
const SHELL_CACHE = 'st-shell-' + VERSION;
const MEDIA_CACHE = 'st-media';
const MEDIA_MAX = 200;

const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/board.css', 'css/task.css', 'css/add.css', 'css/people.css', 'css/install.css', 'css/inbox.css',
  'js/app.js', 'js/store.js', 'js/ui.js', 'js/config.js', 'js/demo-data.js', 'js/parse.js', 'js/media.js', 'js/install.js',
  'js/views/inbox.js', 'js/views/mytasks.js', 'js/views/board.js', 'js/views/list.js', 'js/views/task.js',
  'js/views/add.js', 'js/views/share.js', 'js/views/people.js', 'js/views/welcome.js',
  'vendor/supabase-2.121.0.js', 'vendor/sortable-1.15.7.min.js', 'vendor/html-to-image-2.3.5.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // One by one so a missing file (404) doesn't spoil the rest.
    // cache: 'reload' skips the phone's 10-minute download cache, so a new version never saves old files.
    await Promise.all(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = [SHELL_CACHE, MEDIA_CACHE];
    for (const name of await caches.keys()) if (!keep.includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

// Signed media links change every hour, so the cache key leaves off the query string.
const isSignedMedia = (url) => /\.supabase\.co$/.test(url.hostname) && url.pathname.startsWith('/storage/v1/object/sign/media/');
const mediaKey = (url) => url.origin + url.pathname;

async function trimMedia(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MEDIA_MAX; i++) await cache.delete(keys[i]);
}

async function mediaFirst(request) {
  const cache = await caches.open(MEDIA_CACHE);
  const key = mediaKey(new URL(request.url));
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) { await cache.put(key, res.clone()); await trimMedia(cache); }
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; });
  if (hit) { fresh.catch(() => {}); return hit; }
  return fresh;
}

async function navigation(request) {
  try { return await fetch(request); }
  catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (isSignedMedia(url)) { event.respondWith(mediaFirst(request)); return; }
  if (url.origin !== self.location.origin) return; // other Supabase calls and everything else: never cached
  if (request.mode === 'navigate') { event.respondWith(navigation(request)); return; }
  event.respondWith(staleWhileRevalidate(request));
});
