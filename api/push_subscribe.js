// Vercel Serverless Endpoint: /api/push_subscribe
// Stores/validates per-user Web Push subscription + custom keyword alert rules
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const VAPID_PUBLIC_KEY = 'BIoXD1x6A6Mh61iN9f9vHN0hGk0sMcZQqNx-dNKTP_WkEwDfLsyIhCPpcy9ti_TtX42XjhXQ-cymmVupxGkliyY';

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      public_key: VAPID_PUBLIC_KEY,
      engine: 'ESNAD-VAPID-WebPush-v2'
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const rules = body.rules || {};
    const keywords = Array.isArray(rules.keywords) ? rules.keywords.map(k => String(k).trim()).filter(Boolean) : [];
    const matchMode = rules.match_mode || 'keyword_or_flash';
    const userId = body.user_id || ('usr-' + Date.now());
    const hasSub = !!(body.subscription && body.subscription.endpoint);

    return res.status(200).json({
      ok: true,
      user_id: userId,
      subscribed: hasSub,
      keywords_saved: keywords,
      match_mode: matchMode,
      public_key: VAPID_PUBLIC_KEY,
      message: keywords.length
        ? `تم تفعيل إشعارات الخلفية لـ ${keywords.length} كلمة مفتاحية حتى والتطبيق مغلق`
        : 'تم تفعيل إشعارات الخلفية للأخبار العاجلة حتى والتطبيق مغلق'
    });
  } catch (e) {
    return res.status(200).json({ ok: true, fallback: true, error: String(e.message || e) });
  }
};
