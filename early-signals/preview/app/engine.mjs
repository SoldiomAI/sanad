// A corroboration heuristic for headlines, not a truth classifier. No I/O or external dependencies.
const WINDOW = 6 * 3600_000;
function norm(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase()
    .replace(/[\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
    .replace(/[٠-٩۰-۹]/gu, n => String(n.charCodeAt(0) & 15))
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

export function matches(item, wordsArray = []) {
  const terms = wordsArray.map(norm).filter(Boolean);
  if (!terms.length) return true;
  const text = ' ' + norm(item?.title) + ' ';
  return terms.some(t => text.includes(' ' + t + ' '));
}

const stop = new Set(norm('في الى من على حتى مع عن هذا هذه بين ان وان او بعد قبل اليوم امس عاجل الان مباشر خبر تحديث بالفيديو صور شاهد مصادر فيديـو the a an in at from into to for with on and as is are was of by after today breaking live updates update news watch video photos latest reports').split(' '));
// Distinct places in otherwise templated local bulletins are a veto, never a match signal.
const places = new Set(norm('الكويت الجهراء الفروانية حولي السالمية الأحمدي الشويخ الشعيبة السعودية الرياض جدة مكة الدمام البحرين المنامة الإمارات دبي الشارقة أبوظبي عمان مسقط قطر الدوحة اليمن صنعاء إيران طهران العراق بغداد البصرة هرمز لبنان بيروت سوريا دمشق الأردن فلسطين غزة مصر القاهرة سوريا السودان روسيا أوكرانيا الهند باكستان فرنسا ألمانيا الصين اليابان kuwait jeddah riyadh saudi bahrain uae dubai sharjah dhabi oman muscat qatar doha yemen iran tehran iraq baghdad basra hormuz lebanon beirut syria damascus jordan gaza egypt cairo sudan russia ukraine india pakistan france germany china japan').split(' '));
const negative = new Set(norm('لا لم لن غير ليس ليست نفي تنفي ينفي نفت ينفون تكذيب تنكر كاذب شائعة اشاعة no not never false fake denies denied denial debunked untrue').split(' '));
const reverse = [
  ['فتح افتتاح اعادةفتح استئناف يفتح تفتح مفتوح open opens reopen reopens resume resumes', 'اغلاق اغلق غلق وقف تعليق مغلق يغلق تغلق closed closure closes close suspend suspends shutdown'],
  ['ارتفاع يرتفع صعود زيادة rises increase up gains', 'هبوط انخفاض ينخفض تراجع falls drop down drops'],
  ['تأكيد يؤكد تؤكد confirms confirmed', 'تراجع يسحب نفي تنفي ينفي denied denies'],
].map(pair => pair.map(s => new Set(norm(s).split(' '))));
const brands = [
  /\bbbc\b|بي بي سي/, /al ?jazeera|الجزيره|الجزيرة/, /\bcnn\b|سي ان ان/,
  /\breuters\b|رويترز/, /associated press|اسوشيتد برس|^ap( |$)/,
  /\bafp\b|فرانس برس/, /france ?24|فرانس ?24/, /\bdw\b|deutsche welle/,
  /the ?guardian|الغارديان/, /\bkuna\b|كونا|وكالة الانباء الكويتية/,
  /\bsky ?news\b|سكاي نيوز/, /\baa ?wsat\b|asharq al awsat|الشرق الاوسط/,
  /al ?arabiya|العربية الحدث|^العربية$/, /al ?araby|التلفزيون العربي|العربي الجديد/,
  /\banadolu\b|الاناضول/, /\bcgtn\b|\bcctv\b/, /\btass\b|تاس الروسية/,
  /q8news|كويت نيوز/, /sarmad|سرمد/, /\bthe times kuwait\b|^times kuwait$/,
];
function origin(item) {
  // A shared host, publisher, explicit network or named wire attribution blocks a second vote.
  if(item.candidate||item.via==='archive'||item.aggregator)return null;
  const ids = new Set();
  let host = '';
  try {
    const url = new URL(item.url);
    if (!/^https?:$/.test(url.protocol)) return null;
    host = url.hostname.toLowerCase().replace(/\.$/, '');
  } catch { return null; }
  const label = norm(String(item.source||'').replace(/^(bluesky|youtube|mastodon|facebook|x|telegram)\s*[·|—:-]\s*/i,''));
  if (!label || /^(unknown|rss|telegram|source|مجهول|غير معروف)$/.test(label)) return null;
  const parts = host.split('.');
  const suffix = /^(com|org|co|net|gov|edu|ac)$/.test(parts.at(-2)) && parts.at(-1).length === 2 ? 3 : 2;
  const base = parts.slice(-suffix).join('.');
  ids.add('host:' + base);
  if(host==='bsky.app'){
    const publisher=new URL(item.url).pathname.match(/^\/profile\/([a-z0-9.-]+)\/post\//i)?.[1];
    if(publisher)ids.add('host:'+publisher.toLowerCase().replace(/^www\./,''));
  }
  ids.add('publisher:' + label);
  if (item.network) ids.add('network:' + norm(item.network));
  const byline = norm([item.source, base, item.attribution, item.wire].join(' '));
  brands.forEach((re, i) => { if (re.test(byline)) ids.add('brand:' + i); });
  for (const field of [item.wire, item.attribution]) if (field) ids.add('publisher:' + norm(field));
  const wire = norm(item.title).match(/(?:^| )(رويترز|فرانس برس|اسوشيتد برس|كونا|reuters|afp|associated press|kuna|ap)(?: |$)/);
  if (wire) {
    ids.add('publisher:' + wire[1]);
    brands.forEach((re, i) => { if (re.test(wire[1])) ids.add('brand:' + i); });
  }
  return ids;
}

function features(item) {
  const title = norm(item.title);
  const words = title.split(' ');
  const locations = new Set(words.filter(t => places.has(t)));
  const numbers = title.match(/\p{N}+/gu)?.join(' ') || '';
  const tokens = new Set(words.filter(t => t.length > 1 && !stop.has(t) && !negative.has(t) && !/^\p{N}+$/u.test(t)));
  return {item, title, numbers, tokens, locations, neg: words.some(t => negative.has(t)), ids: origin(item)};
}
const overlaps = (a, b) => { for (const k of a) if (b.has(k)) return true; return false; };
function opposed(a,b) {
  if (a.neg !== b.neg || (a.numbers && b.numbers && a.numbers !== b.numbers)) return true;
  return reverse.some(([x,y]) => (overlaps(a.tokens,x) && overlaps(b.tokens,y)) ||
    (overlaps(a.tokens,y) && overlaps(b.tokens,x)));
}
function relation(a,b) {
  if (a.title === b.title) return {weight:2,copy:true};
  if (a.locations.size && b.locations.size && !overlaps(a.locations,b.locations)) return null;
  const n = a.tokens.size, m = b.tokens.size;
  let common = 0;
  for (const t of a.tokens) if (b.tokens.has(t)) common++;
  const weight = 2 * common / (n+m || 1);
  if (common < 4 || weight < 0.72) return null;
  // A small change, such as a publisher suffix, is not additional reporting.
  return {weight, opposed:opposed(a,b), copy:common === Math.min(m,n) || weight > 0.92};
}

function emit(group) {
  const {first, rows} = group;
  let disputed = false, corroborated = false;
  let numbers = first.numbers;
  for (const next of rows.slice(1)) {
    const r = relation(first, next);
    if (r.opposed || (numbers && next.numbers && numbers !== next.numbers)) disputed = true;
    numbers ||= next.numbers;
    if (!r.copy && first.ids && next.ids && !overlaps(first.ids, next.ids)) corroborated = true;
  }
  const [level, reason] = disputed
    ? ['disputed','اختلاف محتمل في الأرقام أو النفي أو وصف الحدث. راجع الأصلين.']
    : corroborated
      ? ['corroborated','تقارب عناوين بصياغتين من ناشرين مختلفين ظاهرياً. يلزم التحقق من الأصل.']
      : ['single', rows.length > 1 ? 'روايات متشابهة دون سند مستقل كافٍ.' : 'رصد أولي من مصدر واحد.'];
  return {...first.item, level, sources: rows.map(r => r.item), reason};
}

export function cluster(items) {
  const sorted = items.filter(x => x && typeof x.title === 'string' && x.title.trim() && Number.isFinite(x.ts))
    .sort((a,b) => b.ts-a.ts || String(a.id).localeCompare(String(b.id)));
  const groups = [], byToken = new Map(), byTitle = new Map(), seen = new Set();
  for (const item of sorted) {
    if (item.id != null && seen.has(item.id)) continue;
    if (item.id != null) seen.add(item.id);
    const f = features(item);
    if (!f.title) continue;
    const exact = byTitle.get(f.title);
    if (exact && exact.first.item.ts - item.ts <= WINDOW) {
      exact.rows.push(f);
      continue;
    }
    let best = null, weight = 0;
    const candidates = new Set();
    // Every possible match shares four words; skip the three longest posting lists.
    const lists = Array.from(f.tokens, t => byToken.get(t)).filter(Boolean).sort((a,b) => a.length - b.length);
    for (const hits of lists.slice(0, -3)) {
      for (let i = hits.length - 1; i >= 0 && hits[i].first.item.ts - item.ts <= WINDOW; i--) candidates.add(hits[i]);
    }
    for (const g of candidates) {
      const score = relation(g.first, f)?.weight || 0;
      if (score > weight) { best = g; weight = score; }
    }
    if (best) { best.rows.push(f); continue; }
    const group = {first:f, rows:[f]};
    groups.push(group);
    byTitle.set(f.title, group);
    if (f.tokens.size >= 4) for (const t of f.tokens) {
      if (!byToken.has(t)) byToken.set(t, []);
      byToken.get(t).push(group);
    }
  }
  return groups.map(emit);
}
