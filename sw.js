const CACHE_NAME = 'kcg-esnad-pulse-v5-pwa-v19';
const RULES_CACHE_KEY = '/__esnad_user_push_rules__';
const CORE_ASSETS = [
  '/esnad',
  '/esnad.webmanifest',
  '/icon.svg'
];

const ARABIC_DIGITS_SRC = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS_DST = '01234567890123456789';

function normalizePushTextSw(text) {
  if (!text) return '';
  let s = String(text).normalize('NFKC');
  s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  s = s.replace(/[\u064b-\u065f\u0670\u0640]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const idx = ARABIC_DIGITS_SRC.indexOf(s[i]);
    out += idx !== -1 ? ARABIC_DIGITS_DST[idx] : s[i];
  }
  return out
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExpSw(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchKeywordBoundarySw(text, rawKw) {
  const normText = normalizePushTextSw(text);
  const normKw = normalizePushTextSw(rawKw);
  if (!normText || normKw.length < 2) return false;
  const tokens = normKw.split(' ').filter(Boolean);
  if (!tokens.length) return false;
  const isAr = /[\u0600-\u06ff]/.test(normKw);
  let bodyPat = '';
  if (isAr) {
    const first = tokens[0];
    const bare = (first.startsWith('ال') && first.length >= 4) ? first.slice(2) : first;
    const stemAlts = first === bare ? escapeRegExpSw(first) : `(?:${escapeRegExpSw(first)}|${escapeRegExpSw(bare)})`;
    const procPat = '(?:وبال|فبال|وكال|فكال|ولل|فلل|وال|بال|كال|فال|لل|ال|و|ف|ب|ل|ك)?';
    if (tokens.length === 1) {
      bodyPat = `${procPat}${stemAlts}`;
    } else {
      const rest = tokens.slice(1).map(escapeRegExpSw).join('\\s+');
      bodyPat = `${procPat}${stemAlts}\\s+${rest}`;
    }
  } else {
    bodyPat = tokens.map(escapeRegExpSw).join('\\s+');
  }
  try {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${bodyPat}(?![\\p{L}\\p{N}_])`, 'u');
    return re.test(normText);
  } catch (_e) {
    return (' ' + normText + ' ').includes(' ' + normKw + ' ');
  }
}

self.normalizePushTextSw = normalizePushTextSw;
self.matchKeywordBoundarySw = matchKeywordBoundarySw;

async function getSavedPushRules() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(RULES_CACHE_KEY);
    if (res) return await res.json();
  } catch (e) {}
  return { keywords: [], match_mode: 'keywords_only', flash_opt_in: false };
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
      title: '🎯 تنبيه فوري · ESNAD Instant Intelligence',
      body: '',
      url: '/esnad'
    };
    if (event.data) {
      try { payload = Object.assign(payload, event.data.json()); }
      catch (e) { payload.body = event.data.text(); }
    }
    const rules = await getSavedPushRules();
    const kws = Array.isArray(rules.keywords) ? rules.keywords.filter(Boolean) : [];
    const flashOptIn = Boolean(rules.flash_opt_in);
    const isTestTag = String(payload.tag || '').startsWith('esnad-real-push-') || String(payload.tag || '').startsWith('esnad-test-');

    let matchedKw = payload.matched_keyword || '';
    const primaryText = (payload.title || '') + ' ' + (payload.body || '') + ' ' + (payload.evidence_quote || '');

    if (!isTestTag && kws.length > 0) {
      let verifiedOnDevice = false;
      for (const kw of kws) {
        if ((matchedKw && normalizePushTextSw(matchedKw) === normalizePushTextSw(kw)) || matchKeywordBoundarySw(primaryText, kw)) {
          matchedKw = kw;
          verifiedOnDevice = true;
          break;
        }
      }
      if (!verifiedOnDevice && !flashOptIn) {
        return;
      }
    }

    if (matchedKw) {
      payload.title = '🎯 تنبيه كلمة مفتاحية [' + matchedKw + '] · ESNAD';
    }
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: payload.tag || ('esnad-push-' + Date.now()),
      renotify: true,
      vibrate: [200, 100, 200, 100, 300],
      data: { url: payload.url || '/esnad', receiptId: payload.receipt_id || '', matchedKeyword: matchedKw }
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
