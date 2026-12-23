// Tiene in memoria la pagina, così si apre anche senza rete.
// Prima prova sempre la rete (gli aggiornamenti arrivano subito), poi la copia salvata.
const CACHE = 'magazzino-v4';
const FILE = ['./', 'index.html', 'style.css', 'logica.js', 'excel.js', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png'];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE)));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache' }) // chiede sempre se c'è una versione nuova
      .then((r) => {
        if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
