// Întâi rețeaua, ca o versiune nouă să apară imediat; copia salvată e pentru
// momentele fără semnal.
const CACHE = 'jocuri-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope) || request.headers.has('range')) return;
  e.respondWith(fetch(request).then((res) => {
    if (res.status === 200) {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then((c) => c.put(request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(request)) || Response.error()));
});
