/* The Last Light Survival Guide — Service Worker v4 */
const CACHE = 'last-light-v70';

/* Pre-cache: all HTML, CSS, JS, icons, manifest.
   pdf-chunks.json (~30MB) is intentionally excluded from pre-cache to avoid
   iOS storage quota failures — it's cached on first access instead. */
const PRECACHE = [
  '/',
  '/home.html',
  '/index.html',
  '/about.html',
  '/quick-reference.html',
  '/gear.html',
  '/tools.html',
  '/ai-setup.html',
  '/literature.html',
  '/expansion.html',
  '/maps.html',
  '/download.html',
  '/changelog.html',
  '/cards.html',
  '/bunker-bot-prompt.html',
  '/pdfs/index.html',
  '/offline.html',
  '/index-print.html',
  '/sections/food.html',
  '/sections/medical.html',
  '/sections/energy.html',
  '/sections/shelter.html',
  '/sections/communications.html',
  '/sections/navigation.html',
  '/sections/security.html',
  '/sections/knowledge.html',
  '/sections/science.html',
  '/sections/agriculture.html',
  '/sections/animal.html',
  '/sections/veterinary.html',
  '/sections/maternal.html',
  '/sections/nbc.html',
  '/sections/disasters.html',
  '/sections/climate.html',
  '/sections/metallurgy.html',
  '/sections/governance.html',
  '/sections/psychology.html',
  '/sections/chemistry.html',
  '/sections/textiles.html',
  '/sections/vehicles.html',
  '/sections/salvage.html',
  '/sections/build-power.html',
  '/sections/build-structures.html',
  '/sections/medicine-making.html',
  '/sections/build-water.html',
  '/sections/projects.html',
  '/assets/css/style.css',
  '/skills.html',
  '/assets/js/app.js',
  '/assets/js/search.js',
  '/assets/js/bunker-bot.js',
  '/assets/js/librarian.js',
  '/assets/js/tools.js',
  '/assets/js/shared-progress.js',
  '/assets/js/skills-data.js',
  '/assets/js/skills.js',
  '/assets/vendor/maps/leaflet.js',
  '/assets/vendor/maps/leaflet.css',
  '/assets/vendor/maps/pmtiles.js',
  '/assets/vendor/maps/protomaps-leaflet.js',
  '/maps/regions.json',
  '/search/search-index.json',
  '/manifest.json',
  '/assets/icons/icon.svg',
];

/* ── Install: pre-cache everything, activate immediately ──
   Fetch each file with cache:'reload' so a new worker version pulls FRESH copies
   from the network, bypassing the long (1-year) browser HTTP cache. This is what
   makes aggressive caching safe: bump CACHE here and every asset refreshes. */
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      /* One by one, not addAll: addAll rejects if ANY file is missing, and
         home.html (the public landing page) isn't in USB/NAS/zip copies — so
         the worker never installed and those copies had no offline cache. */
      .then(cache => Promise.allSettled(PRECACHE.map(u => cache.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

/* ── Activate: delete stale caches, take control immediately ── */
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* ── Fetch: smart routing ── */
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  /* Map data (.pmtiles) uses HTTP range requests — let the browser handle them
     directly so partial-content responses aren't mangled by cache logic. */
  if (url.pathname.endsWith('.pmtiles')) return;

  /* serve.py proxies Ollama (/api/) and kiwix-serve (/kiwix/) on the same
     origin — live data that must never be cached (a cached /api/tags would
     freeze the model list; Kiwix pages would fill the device's quota). */
  if (url.origin === self.location.origin &&
      (url.pathname.startsWith('/api/') || url.pathname.startsWith('/kiwix/'))) return;

  /* PDF files — not pre-cached, but serve from cache if the user manually saved one offline */
  if (url.pathname.match(/\/pdfs\/.+\.pdf$/)) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  /* pdf-chunks.json is 5.7MB — network-first, cache on demand only */
  if (url.pathname.endsWith('pdf-chunks.json') || url.pathname.includes('/search/pdf-embeddings.')) {
    event.respondWith(networkFirstWithCache(event.request));
    return;
  }

  /* Static assets (CSS, JS, icons, fonts) — cache-first for speed */
  if (url.pathname.match(/\.(css|js|svg|png|jpe?g|ico|woff2?|json)$/)) {
    event.respondWith(cacheFirst(event.request));
    return;
  }

  /* HTML pages — cache-first. We intentionally do NOT revalidate in the
     background: with long HTTP caching that fetch could pull a stale page from
     the browser cache and re-pollute the SW cache. Updates arrive via a new SW
     version (bump CACHE), which force-refreshes every file on install. */
  event.respondWith(cacheFirst(event.request));
});

/* ── Cache strategies ── */

function cacheFirst(request) {
  return caches.match(request).then(cached => {
    if (cached) return cached;
    return fetchAndCache(request);
  });
}

function networkFirstWithCache(request) {
  return fetch(request)
    .then(response => {
      if (response && response.status === 200) {
        caches.open(CACHE).then(c => c.put(request, response.clone()));
      }
      return response;
    })
    .catch(() => caches.match(request));
}

function fetchAndCache(request) {
  return fetch(request).then(response => {
    if (!response || response.status !== 200 || response.type !== 'basic') return response;
    caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => offlineFallback(request));
}

function offlineFallback(request) {
  if (request.destination === 'document') {
    return caches.match('/offline.html');
  }
  return new Response('', { status: 503 });
}
