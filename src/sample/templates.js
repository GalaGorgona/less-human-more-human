// Page types from URL patterns and language prefixes (CLAUDE.md, section 5.1).
import { urlKey } from './urls.js';

const LANG_SEGMENT = /^[a-z]{2}([-_][a-z]{2})?$/i;

const segmentsOf = (pathname) => pathname.split('/').filter(Boolean);

// Language prefixes in use ('' is the default, unprefixed language). Needs two different
// prefixes, or one prefix plus hreflang links, so a folder like /go/ is not taken for a language.
export function detectLanguages(entries) {
  const prefixes = new Set();
  let hasAlternates = false;
  for (const e of entries) {
    const first = segmentsOf(new URL(e.url).pathname)[0];
    if (first && LANG_SEGMENT.test(first)) prefixes.add(first.toLowerCase());
    if (e.alternates?.length) hasAlternates = true;
  }
  return prefixes.size >= 2 || (prefixes.size === 1 && hasAlternates) ? prefixes : new Set();
}

export function splitLanguage(pathname, languages) {
  const segs = segmentsOf(pathname);
  if (segs.length && languages.has(segs[0].toLowerCase())) {
    return { lang: segs[0].toLowerCase(), rest: segs.slice(1) };
  }
  return { lang: '', rest: segs };
}

// 'home', 'single' (one level: /contacto) or 'blog/*' (two or more levels).
export function templateType(restSegments) {
  if (restSegments.length === 0) return 'home';
  if (restSegments.length === 1) return 'single';
  return `${restSegments[0].toLowerCase()}/*`;
}

// Describes every candidate and links translations of the same page.
// entries: [{ url, alternates?: [url] }]
export function describePages(entries) {
  const languages = detectLanguages(entries);
  const pages = entries.map((e) => {
    const { lang, rest } = splitLanguage(new URL(e.url).pathname, languages);
    return { url: e.url, key: urlKey(e.url), lang, rest, type: templateType(rest), alternates: e.alternates ?? [] };
  });

  // Union-find: hreflang alternates and equal paths without the prefix are the same page.
  const parent = new Map(pages.map((p) => [p.key, p.key]));
  const find = (k) => (parent.get(k) === k ? k : (parent.set(k, find(parent.get(k))), parent.get(k)));
  const union = (a, b) => parent.has(a) && parent.has(b) && parent.set(find(a), find(b));
  const byRest = new Map();
  for (const p of pages) {
    for (const alt of p.alternates) {
      try { union(p.key, urlKey(alt)); } catch { /* ignore a broken alternate */ }
    }
    if (languages.size) {
      const restKey = p.rest.join('/').toLowerCase();
      if (byRest.has(restKey)) union(p.key, byRest.get(restKey));
      else byRest.set(restKey, p.key);
    }
  }
  for (const p of pages) p.cluster = find(p.key);
  return { pages, languages };
}

// Archive listings (tags, categories, authors...) rather than content pages.
const ARCHIVE_SEGMENT = /^(tags?|etiquetas?|categor(y|ies|ia|ias)|author|autor|archives?|archivo|.*[-_](category|tag|categoria|etiqueta))$/i;
export const isArchiveType = (type) => type.endsWith('/*') && ARCHIVE_SEGMENT.test(type.slice(0, -2).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));

// True when pages with one path level (/contacto, /mi-articulo) are the biggest group:
// then the sample cannot tell page types apart (CLAUDE.md, section 5.1).
export function isFlatSite(described, minPages = 5) {
  const counts = new Map();
  for (const p of described) if (p.type !== 'home') counts.set(p.type, (counts.get(p.type) ?? 0) + 1);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total < minPages) return false;
  const single = counts.get('single') ?? 0;
  return [...counts.entries()].every(([type, n]) => type === 'single' || n < single);
}

// Type of one URL, given the language prefixes already detected for the site.
export function typeOfUrl(url, languages = new Set()) {
  return templateType(splitLanguage(new URL(url).pathname, languages).rest);
}
