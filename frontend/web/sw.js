// 00027 E025 — casco do service worker do app próprio (FR-117, FR-125, FR-127).
//
// Política: rede primeiro, cache como fallback. A primeira carga bem-sucedida
// popula o cache; depois disso o shell abre offline (SC-026). Respostas de
// /api e /uploads nunca são armazenadas — dados sempre vêm da rede (FR-125).

'use strict';

const CACHE_PREFIX = 'app-shell-';
const CACHE = CACHE_PREFIX + 'v1';

self.addEventListener('install', (event) => {
  // O shell entra no cache na primeira carga, não no install: um install que
  // busca assets deixaria o cache pela metade quando a rede cai no meio.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE)
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

function isLocalApi(url) {
  return url.pathname.startsWith('/api') || url.pathname.startsWith('/uploads');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // FR-125: /api fica fora do cache por completo.
  if (isLocalApi(url)) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    return offlineFallback(request);
  }
  if (response && response.ok) {
    try {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    } catch (error) {
      // resposta não cacheable (206, Vary: *): segue sem guardar.
    }
  }
  return response;
}

async function offlineFallback(request) {
  const cached = await caches.match(request, { ignoreSearch: request.mode === 'navigate' });
  if (cached) return cached;
  if (request.mode === 'navigate') {
    // Shell de partida: a página já abriu ao menos uma vez com sucesso.
    const shell = await caches.match('./');
    if (shell) return shell;
  }
  return Response.error();
}

// FR-117: entrega da mensagem vinda do backend (Web Push VAPID próprio).
self.addEventListener('push', (event) => {
  let payload = { title: 'Gestão de Contratos', body: '', url: './' };
  try {
    if (event.data) payload = Object.assign(payload, event.data.json());
  } catch (error) {
    if (event.data) payload.body = event.data.text();
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag || 'push',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: payload.url || './' },
    })
  );
});

// FR-127: tocar na notificação abre o app focado no destino da mensagem e
// substitui janelas antigas da mesma origem.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = data.url || './';
  event.waitUntil(openApp(target));
});

async function openApp(target) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const sameOrigin = windows.filter((client) => {
    try {
      return new URL(client.url).origin === self.location.origin;
    } catch (error) {
      return false;
    }
  });
  for (const client of sameOrigin) {
    try {
      const navigated = await client.navigate(target);
      if (navigated && 'focus' in navigated) {
        await navigated.focus();
        return;
      }
    } catch (error) {
      if ('focus' in client) {
        await client.focus();
        return;
      }
    }
  }
  await self.clients.openWindow(target);
}
