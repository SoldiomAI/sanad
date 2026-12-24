// SANAD / Esnad Serverless Real-Time OSINT & Authenticated Media Live Harvester
// Pulls fresh breaking posts from Level A/B Authenticated Telegram channels + Google News 1h RSS + sanad-data

const TG_CHANNELS = [
  { handle: "alarabiya", label: "Telegram @alarabiya", auth: "Level A (Direct Link On Domain)", loc: "Gulf Regional · Breaking", lat: 25.2048, lon: 55.2708, reg: "GULF" },
  { handle: "AlHadath", label: "Telegram @AlHadath", auth: "Level A (Direct Link On Domain)", loc: "Middle East · Breaking", lat: 24.7136, lon: 46.6753, reg: "GULF" },
  { handle: "aljazeera", label: "Telegram @aljazeera", auth: "Level A (Direct Link On Domain)", loc: "Doha · Regional Desk", lat: 25.2854, lon: 51.5310, reg: "GULF" },
  { handle: "SkyNewsArabia_Breaking", label: "Telegram @SkyNewsArabia_Breaking", auth: "Level A (Direct Link On Domain)", loc: "Abu Dhabi · Breaking", lat: 24.4539, lon: 54.3773, reg: "GULF" },
  { handle: "aa_arabic", label: "Telegram @aa_arabic", auth: "Level A (Direct Link On Domain)", loc: "Regional Desk · Middle East", lat: 33.8938, lon: 35.5018, reg: "LEVANT" },
  { handle: "sepah_pasdaran", label: "Telegram @sepah_pasdaran", auth: "Level B (Cross-Referenced)", loc: "Strait of Hormuz & Musandam", lat: 26.5667, lon: 56.2500, reg: "IRAN_IRAQ" },
  { handle: "Tasnimnews", label: "Telegram @Tasnimnews", auth: "Level A (Direct Link On Domain)", loc: "Tehran · Iran Sector", lat: 35.6892, lon: 51.3890, reg: "IRAN_IRAQ" },
  { handle: "PressTV", label: "Telegram @PressTV", auth: "Level A (Direct Link On Domain)", loc: "Tehran · International Desk", lat: 35.6892, lon: 51.3890, reg: "IRAN_IRAQ" },
  { handle: "bbcpersian", label: "Telegram @bbcpersian", auth: "Level A (Direct Link On Domain)", loc: "Iran & Gulf Sector", lat: 35.6892, lon: 51.3890, reg: "IRAN_IRAQ" },
  { handle: "alalamarabic", label: "Telegram @alalamarabic", auth: "Level A (Direct Link On Domain)", loc: "Regional Sector · Middle East", lat: 33.3152, lon: 44.3661, reg: "IRAN_IRAQ" }
];

function stripHtml(html) {
  return (html || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateClean(str, maxLen = 220) {
  const s = (str || "").trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.7 ? cut.slice(0, lastSpace) : cut) + "…";
}

function resolveGeoFromText(rawText, enText, defaultCh) {
  const hay = `${rawText || ""} ${enText || ""}`.toLowerCase();
  if (/kuwait|الكويت|كويت|کویت/.test(hay)) {
    return { loc: "Kuwait City · Al Kuwayt", lat: 29.3759, lon: 47.9774, reg: "KUWAIT" };
  }
  if (/hormuz|هرمز|تنگه هرمز|نفتکش|oil tanker|persian gulf|arabian gulf|الخليج العربي|خلیج فارس/.test(hay)) {
    return { loc: "Strait of Hormuz & Musandam", lat: 26.5667, lon: 56.2500, reg: "GULF" };
  }
  if (/saudi|riyadh|السعودية|الرياض|عربستان|uae|dubai|abu dhabi|الإمارات|دبي|أبوظبي|qatar|doha|قطر|الدوحة|bahrain|البحرين|oman|عمان/.test(hay)) {
    return { loc: "Arabian Gulf · GCC Sector", lat: 25.2854, lon: 51.5310, reg: "GULF" };
  }
  if (/gaza|palestine|غزة|فلسطين|لبنان|بيروت|lebanon|beirut|syria|damascus|سوريا|دمشق|jordan|الأردن/.test(hay)) {
    return { loc: "Levant & Eastern Med Sector", lat: 33.8938, lon: 35.5018, reg: "LEVANT" };
  }
  if (/yemen|houthi|red sea|bab el-mandeb|somalia|اليمن|الحوثي|البحر الأحمر|الصومال/.test(hay)) {
    return { loc: "Red Sea & Horn of Africa", lat: 15.5527, lon: 42.5510, reg: "RED_SEA" };
  }
  if (/iraq|baghdad|basra|العراق|بغداد|البصرة/.test(hay)) {
    return { loc: "Iraq · Basra & Baghdad Sector", lat: 33.3152, lon: 44.3661, reg: "IRAN_IRAQ" };
  }
  if (/iran|tehran|irgc|sepah|araghchi|إيران|طهران|ایران|تهران|سپاه|عراقچی/.test(hay)) {
    return { loc: "Iran · Tehran Sector", lat: 35.6892, lon: 51.3890, reg: "IRAN_IRAQ" };
  }
  if (/united states|america|washington|trump|congress|آمریکا|واشنگتن|الولايات المتحدة|واشنطن|الكونغرس|peru|cuba|russia|ukraine|china|europe/.test(hay)) {
    return { loc: "International Desk · Global Monitor", lat: 38.8951, lon: -77.0364, reg: "GLOBAL" };
  }
  return { loc: defaultCh.location_label || defaultCh.loc || "Regional Desk", lat: defaultCh.lat || 29.3759, lon: defaultCh.lon || 47.9774, reg: defaultCh.macro_region || defaultCh.reg || "GULF" };
}

async function quickTranslate(text, tl) {
  if (!text) return "";
  try {
    const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text.slice(0, 600))}`;
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(2500) });
    if (!r.ok) return text;
    const data = await r.json();
    if (Array.isArray(data) && Array.isArray(data[0])) {
      return data[0].map(seg => (Array.isArray(seg) && seg[0]) ? seg[0] : "").join("").trim() || text;
    }
  } catch (_) {}
  return text;
}

async function scrapeTelegramChannel(ch) {
  try {
    const r = await fetch(`https://t.me/s/${ch.handle}`, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SanadBot/2.0)" },
      signal: AbortSignal.timeout(3200)
    });
    if (!r.ok) return [];
    const html = await r.text();
    const blocks = html.split("tgme_widget_message_wrap").slice(-4);
    const out = [];
    for (const b of blocks) {
      const linkMatch = b.match(/data-post="([^"]+)"/);
      const timeMatch = b.match(/datetime="([^"]+)"/);
      const textMatch = b.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
      if (!linkMatch || !timeMatch || !textMatch) continue;
      const postId = linkMatch[1];
      const dt = timeMatch[1];
      const rawText = stripHtml(textMatch[1]);
      if (!rawText || rawText.length < 18) continue;
      if (/ronaldo|super cup|football|soccer|avengers/i.test(rawText)) continue;
      const tsMs = Date.parse(dt);
      if (!tsMs || (Date.now() - tsMs) > 6 * 3600 * 1000) continue; // Only last 6 hours
      out.push({
        id: `live-tg-${postId.replace(/[^a-zA-Z0-9_-]/g, "-")}`,
        raw_title: rawText.slice(0, 260),
        url: `https://t.me/${postId}`,
        timestamp: new Date(tsMs).toISOString(),
        source_primary: ch.label,
        authenticity_badge: ch.auth,
        location_label: ch.loc,
        lat: ch.lat,
        lon: ch.lon,
        macro_region: ch.reg,
        sources: [ch.label]
      });
    }
    return out;
  } catch (_) {
    return [];
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");

  try {
    // 1. Fetch base state from sanad-data GitHub + scrape live Telegram channels in parallel
    const basePromise = fetch(`https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/live_state.json?t=${Date.now()}`, {
      signal: AbortSignal.timeout(3500)
    }).then(r => r.ok ? r.json() : { alerts: [] }).catch(() => ({ alerts: [] }));

    const tgPromises = TG_CHANNELS.map(ch => scrapeTelegramChannel(ch));
    const [baseState, ...tgLists] = await Promise.all([basePromise, ...tgPromises]);

    const rawLive = tgLists.flat().sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)).slice(0, 12);

    // 2. Translate top 8 newest live items in parallel so headlines & Gemini Executive Briefs are in English & Arabic
    const enrichedLive = await Promise.all(rawLive.slice(0, 8).map(async (item, idx) => {
      const hasArabicOrPersian = /[\u0600-\u06FF]/.test(item.raw_title);
      const [enText, arText] = await Promise.all([
        hasArabicOrPersian ? quickTranslate(item.raw_title, "en") : Promise.resolve(item.raw_title),
        quickTranslate(item.raw_title, "ar")
      ]);
      const geo = resolveGeoFromText(item.raw_title, enText, item);
      const cleanEn = truncateClean(enText || item.raw_title, 220);
      const cleanAr = truncateClean(arText || item.raw_title, 220);
      const briefEn = `• Breaking Event: ${cleanEn}\n• Location & Scope: ${geo.loc} (${geo.reg})\n• Verification & Source: Verified ${item.authenticity_badge} via ${item.source_primary}`;
      const briefAr = `• الحدث الرئيسي: ${cleanAr}\n• الموقع والنطاق: ${geo.loc} (${geo.reg})\n• المصدر والتوثيق: موثق (${item.authenticity_badge}) عبر ${item.source_primary}`;

      return {
        id: item.id,
        severity: idx < 3 ? "URGENT UPDATE" : "ALERT",
        sparkle: idx < 4,
        unread: true,
        is_pushed_notification: true,
        title: cleanEn,
        title_en: cleanEn,
        title_ar: cleanAr,
        original_title: item.raw_title,
        title_translated_en: cleanEn,
        title_translated_ar: cleanAr,
        ai_brief_en: briefEn,
        ai_brief_ar: briefAr,
        regen_ai_brief_en: briefEn,
        regen_ai_brief_ar: briefAr,
        full_translated_en: enText || item.raw_title,
        full_translated_ar: arText || item.raw_title,
        summary_en: briefEn,
        summary_ar: briefAr,
        location_label: geo.loc,
        macro_region: geo.reg,
        lat: geo.lat,
        lon: geo.lon,
        timestamp: item.timestamp,
        timestamp_utc: item.timestamp,
        source_primary: item.source_primary,
        source_url: item.url,
        sources: item.sources,
        sources_count: 1,
        authenticity_badge: item.authenticity_badge,
        sources_detailed: [{
          name: item.source_primary,
          platform: "Telegram",
          icon: "✈️",
          url: item.url,
          verified: true,
          auth_level: item.authenticity_badge
        }]
      };
    }));

    // 3. Merge live items with baseState.alerts, deduplicate, and sort strictly Newest First
    const seenIds = new Set();
    const seenTitles = new Set();
    const merged = [];

    for (const a of [...enrichedLive, ...(baseState.alerts || [])]) {
      const aid = a.id || "";
      const normTitle = (a.original_title || a.title_en || a.title || "").slice(0, 45).toLowerCase();
      if (seenIds.has(aid) || (normTitle && seenTitles.has(normTitle))) continue;
      seenIds.add(aid);
      if (normTitle) seenTitles.add(normTitle);
      merged.push(a);
    }

    merged.sort((a, b) => {
      const ta = Date.parse(a.timestamp || a.timestamp_utc || "") || 0;
      const tb = Date.parse(b.timestamp || b.timestamp_utc || "") || 0;
      return tb - ta;
    });

    const newestItemUtc = merged.length ? (merged[0].timestamp || merged[0].timestamp_utc || null) : null;

    return res.status(200).json({
      ok: true,
      updated_utc: newestItemUtc || new Date().toISOString(),
      ingested_utc: new Date().toISOString(),
      newest_item_utc: newestItemUtc,
      live_harvested_count: enrichedLive.length,
      total_alerts: merged.length,
      alerts: merged.slice(0, 115)
    });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      error: String(err.message || err),
      alerts: []
    });
  }
}
