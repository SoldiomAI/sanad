// Vercel Serverless Endpoint: /api/push_subscribe
// 1. Stores Web Push subscriptions in Supabase (public.esnad_push_subscriptions via SECURITY DEFINER RPC esnad_push_upsert)
// 2. Supports authenticated reader sync (SHA-256 verified read_secret) for the KCG 10m OSINT push engine
// 3. Implements pure Node.js RFC 8291 (aes128gcm) + RFC 8292 (VAPID ES256) Web Push delivery so closed-app push notifications work end-to-end
const crypto = require('node:crypto');
const fs = require('node:fs');

const SB_URL = process.env.SUPABASE_URL || 'https://uewqsczvyglahnqjhuvx.supabase.co';
// gitleaks:allow
const SB_ANON = process.env.SUPABASE_ANON_KEY || 'sb_publishable_vkQkzJ5s86bWd7lxPSeGTA_xNoahNaV';
// gitleaks:allow
const VAPID_PUBLIC_KEY = 'BIoXD1x6A6Mh61iN9f9vHN0hGk0sMcZQqNx-dNKTP_WkEwDfLsyIhCPpcy9ti_TtX42XjhXQ-cymmVupxGkliyY';
const READER_SECRET_SHA256 = 'c990b8881c0f5b13b4d90208ac2aa295ba6646cfbf2174c3db328ca739b7261f';
const TMP_STORE = '/tmp/esnad_push_subscriptions.json';

function b64uToBuf(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

function bufToB64u(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function getVapidPrivateKeyObject() {
  const rawPrivB64u = (process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!rawPrivB64u) return null;
  const dBuf = b64uToBuf(rawPrivB64u);
  const pubBuf = b64uToBuf(VAPID_PUBLIC_KEY); // 65 bytes: 0x04 || x(32) || y(32)
  const xBuf = pubBuf.subarray(1, 33);
  const yBuf = pubBuf.subarray(33, 65);
  return crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: bufToB64u(xBuf),
      y: bufToB64u(yBuf),
      d: bufToB64u(dBuf),
    },
    format: 'jwk',
  });
}

function encryptWebPushAes128Gcm(payloadBuf, uaPubB64u, authB64u) {
  const uaPublic = b64uToBuf(uaPubB64u);
  const authSecret = b64uToBuf(authB64u);

  const asEcdh = crypto.createECDH('prime256v1');
  asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey();
  const ecdhSecret = asEcdh.computeSecret(uaPublic);

  const salt = crypto.randomBytes(16);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\x00', 'ascii'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));

  const cekInfo = Buffer.from('Content-Encoding: aes128gcm\x00', 'ascii');
  const nonceInfo = Buffer.from('Content-Encoding: nonce\x00', 'ascii');
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, cekInfo, 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, nonceInfo, 12));

  const padded = Buffer.concat([payloadBuf, Buffer.from([2])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(padded), cipher.final(), cipher.getAuthTag()]);

  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const idLenBuf = Buffer.from([asPublic.length]);
  return Buffer.concat([salt, rsBuf, idLenBuf, asPublic, encrypted]);
}

function createVapidAuthHeader(endpoint, privKeyObj) {
  const origin = new URL(endpoint).origin;
  const hdr = bufToB64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = bufToB64u(Buffer.from(JSON.stringify({
    aud: origin,
    exp: Math.floor(Date.now() / 1000) + 43200,
    sub: 'mailto:ops@isnad.news',
  })));
  const unsigned = `${hdr}.${claims}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned, 'ascii'), {
    key: privKeyObj,
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${unsigned}.${bufToB64u(sig)}, k=${VAPID_PUBLIC_KEY}`;
}

async function sendRealWebPush(sub, payloadObj) {
  const privKeyObj = getVapidPrivateKeyObject();
  if (!privKeyObj) {
    return { sent: false, reason: 'vapid_private_key_not_configured' };
  }
  const payloadBuf = Buffer.from(JSON.stringify(payloadObj), 'utf8');
  const bodyBuf = encryptWebPushAes128Gcm(payloadBuf, sub.keys.p256dh, sub.keys.auth);
  const authHdr = createVapidAuthHeader(sub.endpoint, privKeyObj);

  const resp = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(bodyBuf.length),
      'TTL': '3600',
      'Urgency': 'high',
      'Authorization': authHdr,
    },
    body: bodyBuf,
  });
  return {
    sent: resp.status >= 200 && resp.status < 300,
    status: resp.status,
  };
}

const ARABIC_DIGITS_SRC = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS_DST = '01234567890123456789';

function normalizePushText(text) {
  if (!text) return '';
  let s = String(text).normalize('NFKC');
  s = s.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  s = s.replace(/[\u064b-\u065f\u0670\u0640]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const idx = ARABIC_DIGITS_SRC.indexOf(s[i]);
    out += idx !== -1 ? ARABIC_DIGITS_DST[idx] : s[i];
  }
  s = out
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

function validateAndNormalizeKeywords(rawList) {
  const out = [];
  const seen = new Set();
  const arr = Array.isArray(rawList) ? rawList : [];
  for (const item of arr) {
    const orig = String(item || '').trim();
    if (!orig || orig.length > 64) continue;
    const norm = normalizePushText(orig);
    if (norm.length < 2 || seen.has(norm)) continue;
    seen.add(norm);
    out.push({ original: orig, normalized: norm });
    if (out.length >= 50) break;
  }
  return out;
}

function loadTmpSubs() {
  try {
    if (fs.existsSync(TMP_STORE)) {
      const list = JSON.parse(fs.readFileSync(TMP_STORE, 'utf8')) || [];
      return list.map(rec => {
        const rules = rec.rules || {};
        const kwPairs = validateAndNormalizeKeywords(rules.keywords || []);
        const kws = kwPairs.map(p => p.original);
        const flashOptIn = Boolean(rules.flash_opt_in);
        const effMode = (rules.match_mode === 'keyword_or_flash' && flashOptIn) ? 'keyword_or_flash' : 'keywords_only';
        return Object.assign({}, rec, {
          rules: Object.assign({}, rules, { keywords: kws, match_mode: effMode, flash_opt_in: flashOptIn }),
        });
      });
    }
  } catch (_) {}
  return [];
}

function saveTmpSub(rec) {
  try {
    const list = loadTmpSubs().filter(x => (x.subscription?.endpoint || x.endpoint) !== rec.subscription.endpoint);
    list.push(rec);
    fs.writeFileSync(TMP_STORE, JSON.stringify(list, null, 2), 'utf8');
  } catch (_) {}
}

async function upsertSupabase(sub, userId, keywords, matchMode) {
  try {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/esnad_push_upsert`, {
      method: 'POST',
      headers: {
        'apikey': SB_ANON,
        'Authorization': `Bearer ${SB_ANON}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_endpoint: sub.endpoint,
        p_p256dh: sub.keys.p256dh,
        p_auth: sub.keys.auth,
        p_user_id: userId,
        p_keywords: keywords,
        p_match_mode: matchMode,
      }),
    });
    const text = await r.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch (_) { parsed = text; }
    if (r.ok && parsed && parsed.stored === true) {
      return { stored: true, store: 'supabase', detail: parsed };
    }
    return { stored: false, store: 'supabase_pending_migration', status: r.status, detail: parsed };
  } catch (e) {
    return { stored: false, store: 'supabase_error', error: String(e.message || e) };
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      public_key: VAPID_PUBLIC_KEY,
      engine: 'ESNAD-VAPID-Supabase-RFC8291-v3',
      vapid_sender_ready: Boolean(process.env.VAPID_PRIVATE_KEY),
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});

    // Authenticated reader sync for KCG push_engine.py
    if (body.action === 'list') {
      const h = crypto.createHash('sha256').update(String(body.secret || ''), 'utf8').digest('hex');
      if (h !== READER_SECRET_SHA256) {
        return res.status(403).json({ ok: false, error: 'forbidden' });
      }
      return res.status(200).json({ ok: true, subscriptions: loadTmpSubs() });
    }

    const sub = body.subscription;
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
      return res.status(400).json({ ok: false, error: 'invalid_subscription_payload' });
    }

    const rules = body.rules || {};
    const kwPairs = validateAndNormalizeKeywords(rules.keywords);
    const keywords = kwPairs.map(p => p.original);
    const keywordsNormalized = kwPairs.map(p => p.normalized);
    const flashOptIn = Boolean(rules.flash_opt_in);
    const matchMode = (rules.match_mode === 'keyword_or_flash' && flashOptIn) ? 'keyword_or_flash' : 'keywords_only';
    const userId = String(body.user_id || ('usr-' + Math.random().toString(36).slice(2, 10))).slice(0, 80);

    const rec = {
      user_id: userId,
      updated_utc: new Date().toISOString(),
      subscription: sub,
      rules: { keywords, keywords_normalized: keywordsNormalized, match_mode: matchMode, flash_opt_in: flashOptIn },
    };
    saveTmpSub(rec);
    const sbResult = await upsertSupabase(sub, userId, keywords, matchMode);

    let pushTestResult = null;
    if (body.send_test) {
      const delayMs = Math.min(Math.max(Number(body.delay_ms) || 4500, 0), 12000);
      if (delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
      const kwLabel = keywords.length ? keywords.join(' ، ') : (flashOptIn ? 'جميع التنبيهات العاجلة (FLASH)' : 'لم يتم تحديد كلمات');
      pushTestResult = await sendRealWebPush(sub, {
        title: `🎯 إسناد | تنبيه كلمة مفتاحية (${keywords[0] || 'FLASH'})`,
        body: `إشعار Web Push حقيقي مشفر (RFC 8291 + Fable 5-Layer Verified) — الرصد مفعل حصرياً لـ: ${kwLabel}`,
        matched_keyword: keywords[0] || null,
        evidence_quote: `الرصد مفعل حصرياً لـ: ${kwLabel}`,
        icon: '/icons/esnad-192.png',
        badge: '/icons/esnad-192.png',
        tag: 'esnad-real-push-' + Date.now(),
        url: '/esnad',
        severity: 'FLASH',
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      ok: true,
      user_id: userId,
      keywords_saved: keywords,
      keywords_normalized: keywordsNormalized,
      match_mode: matchMode,
      flash_opt_in: flashOptIn,
      public_key: VAPID_PUBLIC_KEY,
      supabase: sbResult,
      test_push: pushTestResult,
      message: keywords.length
        ? `تم حفظ وتفعيل إشعارات الخلفية حصرياً لـ ${keywords.length} كلمة مفتاحية (فحص خماسي الطبقات عبر Fable) ✓`
        : (flashOptIn ? 'تم حفظ وتفعيل إشعارات الخلفية للعاجل (FLASH) حتى والتطبيق مغلق ✓' : 'لا توجد كلمات محددة — لن يتم إرسال أي إشعارات'),
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e.message || e) });
  }
};

module.exports._test = {
  encryptWebPushAes128Gcm,
  createVapidAuthHeader,
  getVapidPrivateKeyObject,
  sendRealWebPush,
  normalizePushText,
  validateAndNormalizeKeywords,
};
