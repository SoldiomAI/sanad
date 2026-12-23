// Same-Origin Serverless Translation & Executive Brief Endpoint for SANAD / Esnad
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const params = req.method === 'POST' ? (req.body || {}) : (req.query || {});
    const tl = String(params.tl || params.lang || 'en').trim().toLowerCase();
    const title = String(params.title || '').trim();
    const body = String(params.body || params.q || '').trim();
    const combined = (title ? title + '\n\n' : '') + body;

    if (!combined) {
      return res.status(200).json({ ok: true, tl, title: '', body: '', brief: '' });
    }

    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(combined.slice(0, 3000))}`;
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const data = await r.json();

    let fullTranslated = combined;
    if (Array.isArray(data) && Array.isArray(data[0])) {
      fullTranslated = data[0].map(seg => (seg && seg[0]) ? seg[0] : '').join('');
    }

    const parts = fullTranslated.split('\n\n');
    const transTitle = title ? (parts[0] || fullTranslated) : '';
    const transBody = title ? (parts.slice(1).join('\n\n') || fullTranslated) : fullTranslated;

    // Build concise 3-bullet executive brief if not already bulleted
    const sentences = (transTitle + '. ' + transBody)
      .replace(/\s+/g, ' ')
      .split(/(?<=[.!?۔।])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 12);

    const b1 = sentences[0] || transTitle || transBody.slice(0, 160);
    const b2 = sentences[1] || (transBody.length > 160 ? transBody.slice(0, 220) : transTitle);
    const brief = `• 📌 ${b1}\n• 🎯 ${b2}`;

    return res.status(200).json({
      ok: true,
      tl,
      title: transTitle || fullTranslated,
      body: transBody || fullTranslated,
      brief,
      full: fullTranslated
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  }
}
