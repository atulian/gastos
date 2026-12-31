// Al cambiar la app: subir este número y el ?v= de index.html
const N = 2, V = 'gastos-' + N, FILES = ['./', 'index.html', `app.css?v=${N}`, `app.js?v=${N}`, `demo.js?v=${N}`, 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('gastos-') && k !== V).map(k => caches.delete(k)))).then(() => clients.claim())));
/* Red primero, para que las versiones nuevas lleguen solas; sin señal usa la copia */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(V).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
/* El aviso llega vacío; el texto se le pide a la planilla */
self.addEventListener('push', e => e.waitUntil((async () => {
  let t = { titulo: 'Gastos', texto: 'Hay novedades en la planilla.' };
  try {
    const cfg = await (await (await caches.open('conexion-gastos')).match('cfg')).json();
    const r = await (await fetch(cfg.u, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k: cfg.k, yo: cfg.yo, op: 'aviso' }) })).json();
    if (r.titulo) t = r;
  } catch (x) {}
  await registration.showNotification(t.titulo, { body: t.texto, icon: 'icon-192.png', tag: 'gastos' });
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(w => w[0] ? w[0].focus() : clients.openWindow('./'))); });
