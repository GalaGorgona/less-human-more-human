// What was detected but not audited (CLAUDE.md, 7.10): third-party content, linked documents and the accessibility statement.
import { classifyUrl, isThirdParty, registrableDomain, VISIBLE_KINDS } from '../scan/thirdParties.js';
import { urlKey } from '../sample/urls.js';

const analysedPages = (data) => data.pages.filter((p) => !p.skipped && p.results.some((r) => !r.error));
const MAX_PAGES_LISTED = 10;

// Third parties found as iframes or scripts on other domains. One entry per provider (or per domain if not recognised).
export function thirdPartyContent(data) {
  const found = new Map();
  for (const page of analysedPages(data)) {
    const siteHost = new URL(page.url).hostname;
    for (const r of page.results) {
      const ext = r.external;
      if (!ext) continue;
      const add = (url, via, title = '') => {
        if (!isThirdParty(url, siteHost)) return;
        const provider = classifyUrl(url);
        const domain = registrableDomain(new URL(url).hostname);
        const key = provider?.name ?? domain;
        const entry = found.get(key) ?? { name: provider?.name ?? null, kind: provider?.kind ?? 'unclassified', domains: new Set(), iframes: 0, scripts: 0, pages: new Set(), titles: new Set() };
        entry.domains.add(domain);
        entry[via === 'iframe' ? 'iframes' : 'scripts']++;
        entry.pages.add(page.url);
        if (title) entry.titles.add(title);
        found.set(key, entry);
      };
      for (const f of ext.frames) add(f.src, 'iframe', f.title);
      for (const s of ext.scripts) add(s, 'script');
    }
  }
  return [...found.entries()]
    .map(([key, e]) => ({
      name: e.name ?? key, recognised: !!e.name, kind: e.kind, visible: VISIBLE_KINDS.includes(e.kind) || (e.kind === 'unclassified' && e.iframes > 0),
      domains: [...e.domains].sort(), iframes: e.iframes, scripts: e.scripts,
      pages: [...e.pages].sort().slice(0, MAX_PAGES_LISTED), pageCount: e.pages.size,
      // An iframe is the sign of embedded content a person uses; a script alone may be background code.
      embedded: e.iframes > 0, iframeTitles: [...e.titles].slice(0, 3),
    }))
    .sort((a, b) => Number(b.visible) - Number(a.visible) || Number(b.recognised) - Number(a.recognised) || b.pageCount - a.pageCount || a.name.localeCompare(b.name));
}

// Linked documents (PDF, Word...) with the pages that link to them: from the sitemap or links used to build the sample, and from the pages.
export function linkedDocuments(data) {
  const docs = new Map();
  const add = (url, foundOn, text = '') => {
    const key = urlKey(url);
    const d = docs.get(key) ?? { url, text: '', foundOn: new Set() };
    if (!d.text && text) d.text = text;
    if (foundOn) d.foundOn.add(foundOn);
    docs.set(key, d);
  };
  for (const d of data.sample?.documents ?? []) add(d.url, d.foundOn);
  for (const page of analysedPages(data)) {
    for (const r of page.results) for (const d of r.external?.documents ?? []) add(d.url, page.url, d.text);
  }
  return [...docs.values()].map((d) => ({ url: d.url, text: d.text, foundOn: [...d.foundOn].sort().slice(0, MAX_PAGES_LISTED) })).sort((a, b) => a.url.localeCompare(b.url));
}

export function externalSummary(data) {
  return {
    thirdParty: thirdPartyContent(data),
    documents: linkedDocuments(data),
    statement: data.statement ?? { found: false, url: null, contact: null, inSample: false, missingFromSample: false, foundOn: [] },
  };
}
