const CACHE_NAME = 'cartech-autos-v2.0';
const OFFLINE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './Manual_Usuario_Cartech_Automoviles.html',
  './supabaseConfig.js',
  './js/utils.js',
  './js/auth.js',
  './js/contactos.js',
  './js/peritajes.js',
  './js/crm.js',
  './js/finanzas.js',
  './js/traspasos.js',
  './js/inventario.js',
  './js/reportes.js',
  './js/main.js',
  './public/icon-192.png',
  './public/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Estrategia Network-First: prioridad siempre a la red (nunca intercepta Supabase API)
self.addEventListener('fetch', (event) => {
  const url = event.request.url;
  if (
    event.request.method !== 'GET' ||
    url.includes('supabase.co') ||
    url.includes('/api/')
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});
