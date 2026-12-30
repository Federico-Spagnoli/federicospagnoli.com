// Service worker di Polaris e Stella: notifiche, e l'ultima copia della pagina se manca la rete.
const CACHE = 'polaris-3';
const PAGES = ['/labs/polaris', '/labs/stella'];
const HOME = PAGES[0];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('polaris-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const at = url.pathname.replace(/\/$/, '');
  if (e.request.mode === 'navigate' && PAGES.includes(at)) return e.respondWith(page(e.request, at));
  if (url.pathname.startsWith('/_astro/') || ['/logo.svg', '/polaris.svg'].includes(url.pathname)) e.respondWith(asset(e.request));
});
async function page(req, at) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.headers.get('x-polaris') === 'app') await cache.put(at, res.clone());
    else if (res.ok) for (const p of PAGES) await cache.delete(p); // sei uscito: qui non deve restare nulla
    else return (await cache.match(at)) ?? res; // server in difficoltà
    return res;
  } catch (err) {
    const old = await cache.match(at);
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
  e.waitUntil(self.registration.showNotification(n.title || 'Polaris', { body: n.body || '', tag: n.tag, icon: n.icon || '/study-192.png', data: { url: n.url || HOME }, badge: '/polaris-badge.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const to = e.notification.data?.url || HOME;
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find((c) => new URL(c.url).pathname.startsWith(to));
    return open ? open.focus() : self.clients.openWindow(to);
  })());
});
