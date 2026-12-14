// KERNEL: notificações das O.S. (Web Push). Não guarda páginas nem intercepta o site.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (erro) { /* sem conteúdo */ }
  e.waitUntil(self.registration.showNotification(d.titulo || 'KERNEL', {
    body: d.texto || '',
    tag: d.marca || undefined,
    renotify: Boolean(d.marca),
    icon: '/IMG/app/icone-192.png',
    badge: '/IMG/app/icone-aviso-96.png',
    lang: 'pt-BR',
    data: { url: d.url || '/' },
  }));
});

// Abre a O.S. em uma janela nova: a que já está aberta pode ter algo em preenchimento.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  let destino = new URL(String((e.notification.data || {}).url || '/'), self.location.origin);
  if (destino.origin !== self.location.origin) destino = new URL('/', self.location.origin);
  e.waitUntil(self.clients.openWindow(destino.href));
});
