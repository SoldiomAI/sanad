const CACHE_NAME = 'kcg-esnad-pulse-v5-pwa-v12';
const CORE_ASSETS = [
  '/extensions/kcg-esnad-pulse/dashboard.html',
  '/extensions/kcg-esnad-pulse/app.html',
  '/extensions/kcg-esnad-pulse/manifest.webmanifest',
  '/extensions/kcg-esnad-pulse/icon.svg',
  '/extensions/kcg-esnad-pulse/live_state.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.url.includes('/sidecar/')) {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/extensions/kcg-esnad-pulse/live_state.json'))
    );
    return;
  }
  event.respondWith(
    fetch(event.request).then((res) => {
      const clone = res.clone();
      caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
      return res;
    }).catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '🚨 إنذار سيادي عاجل (FLASH) · KCG Pulse-Ω',
    body: 'تم رصد حدث استخباراتي جديد عبر شبكة المليون مصدر.',
    url: '/extensions/kcg-esnad-pulse/dashboard.html'
  };
  if (event.data) {
    try { payload = Object.assign(payload, event.data.json()); }
    catch (e) { payload.body = event.data.text(); }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/extensions/kcg-esnad-pulse/icon.svg',
      badge: '/extensions/kcg-esnad-pulse/icon.svg',
      tag: 'kcg-pulse-alert',
      renotify: true,
      data: { url: payload.url }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const sub = await event.newSubscription;
      if (sub) {
        await fetch('/api/extensions/kcg-esnad-pulse/sidecar/push_subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON() })
        });
      }
    } catch (e) {}
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/extensions/kcg-esnad-pulse/dashboard.html';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((winList) => {
      for (const client of winList) {
        if (client.url.includes('/kcg-esnad-pulse/') && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
