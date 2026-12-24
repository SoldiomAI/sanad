const CACHE_NAME = 'kcg-esnad-pulse-v5-pwa-v18';
const RULES_CACHE_KEY = '/__esnad_user_push_rules__';
const CORE_ASSETS = [
  '/esnad',
  '/esnad.webmanifest',
  '/icon.svg'
];

async function getSavedPushRules() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(RULES_CACHE_KEY);
    if (res) return await res.json();
  } catch (e) {}
  return { keywords: [], match_mode: 'keyword_or_flash' };
}

async function savePushRulesInSw(rules) {
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(RULES_CACHE_KEY, new Response(JSON.stringify(rules || {}), {
      headers: { 'Content-Type': 'application/json' }
    }));
  } catch (e) {}
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.allSettled(CORE_ASSETS.map((u) => cache.add(u)))).then(() => self.skipWaiting())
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
  const u = event.request.url;
  if (u.includes('/api/live_feed') || u.includes('live_state.json') || u.includes('news.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(() => caches.match(event.request)));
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
  event.waitUntil((async () => {
    let payload = {
      title: '🚨 FIRST ALERT · ESNAD Instant Intelligence',
      body: 'New critical early-signal alert detected matching your watch profile.',
      url: '/esnad'
    };
    if (event.data) {
      try { payload = Object.assign(payload, event.data.json()); }
      catch (e) { payload.body = event.data.text(); }
    }
    const rules = await getSavedPushRules();
    const kws = Array.isArray(rules.keywords) ? rules.keywords : [];
    const hay = ((payload.title || '') + ' ' + (payload.body || '')).toLowerCase();
    for (const kw of kws) {
      if (kw && hay.includes(String(kw).toLowerCase())) {
        payload.title = '🎯 تنبيه كلمة مفتاحية [' + kw + '] · ESNAD';
        break;
      }
    }
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag || ('esnad-push-' + Date.now()),
      renotify: true,
      vibrate: [200, 100, 200, 100, 300],
      data: { url: payload.url || '/esnad' }
    });
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SAVE_USER_PUSH_RULES') {
    event.waitUntil(savePushRulesInSw(msg.rules || {}));
  } else if (msg.type === 'SCHEDULE_BACKGROUND_TEST_PUSH') {
    const delayMs = Number(msg.delayMs) || 3500;
    const kwLabel = msg.keyword || 'الكويت';
    event.waitUntil(
      new Promise((resolve) => setTimeout(resolve, delayMs)).then(() =>
        self.registration.showNotification('🎯 تنبيه كلمة مفتاحية [' + kwLabel + '] · ESNAD', {
          body: msg.body || ('تم رصد خبر عاجل يحتوي على الكلمة المفتاحية (' + kwLabel + ') — وصلك الإشعار حتى والتطبيق في الخلفية/مغلق ✓'),
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: 'esnad-kw-test-' + Date.now(),
          renotify: true,
          vibrate: [250, 100, 250, 100, 400],
          data: { url: '/esnad' }
        })
      )
    );
  } else if (msg.type === 'SHOW_USER_NOTIFICATION') {
    event.waitUntil(
      self.registration.showNotification(msg.title || '🚨 FIRST ALERT · Custom Rule Match', {
        body: msg.body || 'New early signal matched your personal alert rule.',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: msg.tag || ('esnad-user-' + Date.now()),
        renotify: true,
        vibrate: [200, 100, 200],
        data: { url: msg.url || '/esnad', alertId: msg.alertId || '' }
      })
    );
  }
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
  const targetUrl = (event.notification.data && event.notification.data.url) || '/esnad';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((winList) => {
      for (const client of winList) {
        if ((client.url.includes('/esnad') || client.url.includes('/kcg-esnad-pulse/')) && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
