/* Similar headline retrieval only. Does not merge evidence or verify reports. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./model.js'));
  else if (typeof define === 'function' && define.amd) define(['./model'], factory);
  else root.EsnadRelated = factory(root.Esnad);
})(globalThis, function (model) {
  'use strict';
  const { fold, link } = model;
  const WINDOW = 12 * 60 * 60 * 1000;
  const stop = new Set(fold(
    'a an the in of after on at into for as and or with by from is are was been to that this according today ' +
    'breaking latest update reports reported report new news says said sources agency video photos ' +
    'في على من الى ان عن بعد مع عند بين هذا هذه التي الذي ثم قبل خلال بحسب وفق عاجل جديد اليوم الان مصادر مصدر وكالة بالفيديو صور'
  ).split(' '));
  const deny = /(?:^| )(?:no|not|never|without|false|hoax|denies|deny|denied|denial|debunked|و?(?:لا|لم|لن|ليس|ليست|غير|دون|نفي|ينفي|تنفي|نفت|تنكر|اشاعة|شائعة|كاذب))(?: |$)/;
  const opposites = [
    [/\b(?:open|opened|opens|reopens?|reopened|resumes?|resumed)\b|اعادة فتح|استئناف/, /\b(?:closed|closes|closure|suspended|shutdown)\b|اغلاق|تعليق/],
    [/\b(?:rise|rises|rose|increase|increased)\b|ارتفاع|زيادة/, /\b(?:falls?|drops?|fell|decline|decrease)\b|انخفاض|تراجع/],
  ];
  // Templated notices often differ only by the place next to a facility name.
  // Keep the original spellings here, before Arabic article stripping.
  function locations(value) {
    const found = new Map();
    function add(kind, name) {
      if (!found.has(kind)) found.set(kind, new Set());
      found.get(kind).add(name);
    }
    for (const [,kind,name] of value.matchAll(/(?:^| )[وبل]?(ميناء|مطار|مدينة|محافظة|منطقة|مضيق|جزيرة) ([ء-ي]+)/g)) add(kind,name);
    for (const [,name,kind] of value.matchAll(/\b([a-z]+) (?:international )?(port|airport|city|district|governorate|island)\b/g))
      if (!stop.has(name)) add(kind,name);
    return found;
  }
  function describe(text) {
    const value = fold(text).replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));
    const words = value.split(' ').filter(word => word.length > 1 && !stop.has(word))
      .map(word => word.replace(/^(?:وال|بال|لل|ال)(?=[ء-ي]{4})/, ''));
    const terms = new Set(words.filter(w => !/^\d+$/.test(w)));
    if (terms.size < 4) return { arabic: /[ء-ي]/.test(value) };
    return {
      value, terms, numbers: (value.match(/\d+/g) || []).join(' '), places: locations(value),
      pairs: new Set(words.slice(1).map((word, i) => words[i] + ' ' + word)),
      arabic: /[ء-ي]/.test(value),
    };
  }
  function overlap(a,b) {
    let n = 0;
    for (const term of a) if (b.has(term)) n++;
    return n;
  }
  function match(a,b) {
    if (!a.terms || !b.terms || a.arabic !== b.arabic) return 0;
    const shared = overlap(a.terms,b.terms);
    if (shared < 4 || deny.test(a.value) !== deny.test(b.value)) return 0;
    if (a.numbers && b.numbers && a.numbers !== b.numbers) return 0;
    for (const [kind,names] of a.places)
      if (b.places.has(kind) && !overlap(names,b.places.get(kind))) return 0;
    for (const [up,down] of opposites) {
      if ((up.test(a.value) && down.test(b.value)) || (down.test(a.value) && up.test(b.value))) return 0;
    }
    const terms = 2 * shared / (a.terms.size + b.terms.size);
    const sharedPairs = overlap(a.pairs,b.pairs);
    if (terms < 0.68 || sharedPairs < 2) return 0;
    const phrases = 2 * sharedPairs / (a.pairs.size + b.pairs.size);
    const score = 0.75 * terms + 0.25 * phrases;
    return score >= 0.63 ? score : 0;
  }
  const list = value => Array.isArray(value) ? value : [];
  const urls = item => list(item.evidence).map(e => link(e?.url)).filter(Boolean);
  const eligible = item => item?.id && typeof item.title === 'string' && item.title.trim() &&
    Number.isFinite(item.at) && !item.conflict && !list(item.tags).includes('quake');
  function related(record, items) {
    if (!eligible(record)) return [];
    const seen = new Set(urls(record));
    if (!seen.size) return [];
    const primary = describe(record.title), translation = describe(record.en);
    if (!primary.terms && !translation.terms) return [];
    const countries = list(record.countries);
    const matches = [];
    for (const item of list(items)) {
      if (!eligible(item) || record.id === item.id || Math.abs(item.at-record.at) > WINDOW) continue;
      const other = list(item.countries);
      if (countries.length && other.length && !other.some(code => countries.includes(code))) continue;
      const title = describe(item.title);
      // Prefer the originals when they use the same language. A translated
      // headline must not override a substantive difference between originals.
      let similarity;
      if (primary.arabic === title.arabic) {
        similarity = match(primary, title);
      } else {
        const alternate = describe(item.en);
        similarity = Math.max(match(primary, alternate), match(translation, title), match(translation, alternate));
      }
      if (similarity) matches.push({ item, similarity });
    }
    matches.sort((a,b) => b.similarity-a.similarity || b.item.at-a.item.at || String(a.item.id).localeCompare(String(b.item.id)));
    const ids = new Set();
    return matches.filter(({item}) => {
      const evidence = urls(item);
      if (!evidence.length || ids.has(item.id) || evidence.some(u => seen.has(u))) return false;
      for (const url of evidence) seen.add(url);
      ids.add(item.id);
      return true;
    });
  }
  return { related };
});
