// Service worker: aplikacja działa szybko i otwiera się bez sieci.
// Zmień VERSION przy każdej aktualizacji, żeby telefony pobrały nowe pliki.
const VERSION = 'na-moto-v50';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/ui.js', 'js/authui.js', 'js/avatars.js', 'js/push.js', 'js/settings.js', 'js/feed.js', 'js/install.js', 'js/intercom.js', 'js/nav.js', 'js/mascot.js', 'js/theme.js', 'js/bikes.js', 'js/helmets.js', 'js/icons.js', 'js/linkparse.js', 'js/importer.js', 'js/garage.js', 'js/sos.js', 'js/memories.js', 'js/ranks.js', 'js/stickers.js', 'js/ridepois.js', 'js/crew.js', 'js/awake.js', 'js/survey.js', 'js/viewport.js', 'js/borders.js', 'img/flags.json', 'js/trace.js', 'js/weather.js', 'js/flyover.js', 'js/live.js', 'js/extras.js', 'js/supa.js', 'js/config.js', 'js/planner.js', 'js/rides.js',
  'js/map.js', 'js/geo.js', 'js/routing.js', 'js/pois.js', 'js/geocode.js', 'js/export.js',
  'icons/logo.svg', 'icons/icon-192.png', 'icons/favicon.png', 'img/hero.svg',
];
const TILE_CACHE = 'na-moto-tiles';
const TILE_MAX = 600;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== VERSION && k !== TILE_CACHE).map((k) => caches.delete(k)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Kafelki mapy: najpierw pamięć podręczna (z limitem)
  if (/tile\.openstreetmap\.org|basemaps\.cartocdn\.com|tile\.opentopomap\.org/.test(url.host)) {
    e.respondWith(caches.open(TILE_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') {
        c.put(req, res.clone());
        c.keys().then((k) => { if (k.length > TILE_MAX) k.slice(0, k.length - TILE_MAX).forEach((r) => c.delete(r)); });
      }
      return res;
    }).catch(() => fetch(req)));
    return;
  }

  // Pliki aplikacji: sieć, a gdy jej brak – pamięć podręczna
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('index.html'))));
    return;
  }

  // Biblioteki z CDN: pamięć podręczna, potem sieć
  if (/cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url.host)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res;
    })));
  }
  // Reszta (Supabase, trasy, wyszukiwarka, Overpass) – zawsze na żywo
});

// ---------- Powiadomienia push ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Na Moto', {
    body: d.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/favicon.png',
    tag: d.tag,
    renotify: !!d.tag,
    // SOS zostaje na ekranie, dopóki ktoś nie zareaguje
    requireInteraction: /^sos-/.test(d.tag || '') && /🆘/.test(d.title || ''),
    vibrate: /🆘/.test(d.title || '') ? [500, 200, 500, 200, 500] : undefined,
    // duży obrazek z maskotką przy nowych przejazdach i zaproszeniach (Android/komputer)
    image: /Nowy przejazd|Zaproszenie/.test(d.title || '') ? 'img/push-ride.png' : undefined,
    data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const c = list.find((w) => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: 'open', url }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
