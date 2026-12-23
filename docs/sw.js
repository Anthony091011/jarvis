// Guarda la app al instalarse para que abra sin internet. Con red, usa siempre la última versión.
const CACHE = 'jarvis-v2';
const FILES = ['./', 'app.js', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
const SLOW_MS = 4000;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('jarvis') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }));
  const network = fetch(e.request).then(async (res) => {
    if (res.ok) {
      const copy = res.clone();
      await caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  // Con mala cobertura no se espera indefinidamente: se abre la copia guardada.
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(() => saved).then((r) => r ?? network);
  e.respondWith(Promise.race([network, slow]).catch(async () => (await saved) ?? Response.error()));
});
