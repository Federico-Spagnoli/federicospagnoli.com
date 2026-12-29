// Service worker di Polaris: notifiche, e l'ultima copia della pagina se manca la rete.
const CACHE = 'polaris-1';
const PAGE = '/labs/polaris';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('polaris-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate' && url.pathname.replace(/\/$/, '') === PAGE) return e.respondWith(page(e.request));
  if (url.pathname.startsWith('/_astro/') || url.pathname === '/logo.svg') e.respondWith(asset(e.request));
});
async function page(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.headers.get('x-polaris') === 'app') await cache.put(PAGE, res.clone());
    else if (res.ok) await cache.delete(PAGE); // sei uscito: qui non deve restare nulla
    else return (await cache.match(PAGE)) ?? res; // server in difficoltà
    return res;
  } catch (err) {
    const old = await cache.match(PAGE);
    if (old) return old;
    throw err;
  }
}
async function asset(req) { // hanno un'impronta nel nome: se c'è già, è quello giusto
  const cache = await caches.open(CACHE);
  const old = await cache.match(req);
  if (old) return old;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

self.addEventListener('push', (e) => {
  let n = {};
  try { n = e.data.json(); } catch { /* vuota */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Polaris', { body: n.body || '', tag: n.tag, icon: '/polaris-192.png', badge: '/polaris-badge.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => new URL(c.url).pathname.startsWith(PAGE));
    return open ? open.focus() : self.clients.openWindow(PAGE);
  })());
});
